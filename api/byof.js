import pg from "pg";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import {
  categories,
  levels,
  scopes,
  reviews,
  opens,
} from "../public/config.js";
import {
  token,
  hash,
  password,
  matches,
  avatar,
  sendReset,
  check,
} from "../lib/auth.js";
import { object } from "../lib/storage.js";
const env = process.env;
let pool, ready;
// Create the byof schema on first use, so a fresh database needs no manual step.
// Every statement in schema.sql is idempotent; it only runs when tables are missing.
// Cheap check first: only run schema.sql when the tables are missing.
const setup = async () => {
  const { rows } = await pool.query("select to_regclass('byof.settings') as t");
  if (!rows[0].t) await pool.query(readFileSync(new URL("../schema.sql", import.meta.url), "utf8"));
};
const clean = (s, max = 200) => {
  check(
    typeof s === "string" && s.length <= max,
    "Invalid or oversized field.",
  );
  return s.trim();
};
const email = (x) => {
  const v = clean(x, 254).toLowerCase();
  check(
    /^[^\s@]+@[a-z0-9.-]+\.[a-z]{2,}$/.test(v),
    "Check your email address.",
  );
  return v;
};
const editable = ["draft", "Changes requested", "Submitted"];
export const unlocked = (now) => now >= Date.parse(opens);
const statuses = ["draft", "Submitted", ...reviews, "Withdrawn"];
// Effective site settings: database overrides on top of config defaults.
const defaults = { board: "auto", opens, submissions: true, announcement: { on: false, text: "", tone: "info" }, admins: [], hidden: [] };
const boardOpen = (cfg, now) => cfg.board === "live" || (cfg.board === "auto" && now >= Date.parse(cfg.opens));
export function service(
  db,
  mail = sendReset,
  storage = object,
  clock = Date.now,
) {
  const rows = async (sql, args = []) => (await db.query(sql, args)).rows;
  const one = async (...args) => (await rows(...args))[0];
  async function limit(key, max) {
    const { hits } = await one(
      "insert into limits values($1,1,now()+interval '15 min') on conflict(key) do update set hits=limits.hits+1 returning hits",
      [hash(key + ":" + Math.floor(clock() / 900000))],
    );
    check(hits <= max, "Too many requests. Try again later.", 429);
  }
  async function issue(id, purpose) {
    const secret = token();
    await rows(
      "insert into tokens values($1,$2,$3,now()+case when $3='reset' then interval '15 minutes' else interval '7 days' end)",
      [hash(secret), id, purpose],
    );
    return secret;
  }
  // Remove a challenge with its history and attachment records. Uploaded objects
  // stay in storage but are no longer reachable from the app.
  async function purge(cid) {
    await rows("delete from history where challenge=$1", [cid]);
    await rows("delete from files where challenge=$1", [cid]);
    await rows("delete from challenges where id=$1", [cid]);
  }
  async function settings() {
    const cfg = structuredClone(defaults);
    for (const r of await rows("select key,value from settings")) cfg[r.key] = r.value;
    return cfg;
  }
  return async function run(a, b, session, ip, setCookie) {
    const prefix = env.FLAG_PREFIX || "BYOF";
    const cfg = await settings();
    if (a === "info")
      return {
        ...(await one(
          "select count(*) as total,count(distinct data->>'category') as categories,(select count(*) from creators) as creators from challenges where status in ('Submitted','Under review','Approved','Selected')",
        )),
        prefix,
        opens: cfg.opens,
        board: cfg.board,
        submissions: cfg.submissions,
        announcement: cfg.announcement.on ? cfg.announcement : null,
        maxFileBytes: Number(env.MAX_FILE_BYTES || 104857600),
        open: boardOpen(cfg, clock()),
      };
    if (["register", "login", "forgot", "reset"].includes(a)) {
      await limit(ip, 80);
      await rows("delete from tokens where expires<now()");
      await rows("delete from limits where expires<now()");
      if (a === "reset") {
        const pass = await password(b.password);
        const ok = await one(
          "with used as (delete from tokens where digest=$1 and purpose='reset' and expires>now() returning owner), changed as (update creators set password=$2 where id in(select owner from used) returning id), revoked as (delete from tokens where owner in(select id from changed)) select id from changed",
          [hash(clean(b.secret)), pass],
        );
        check(ok, "This link has expired or was already used.");
        return {};
      }
      const d = email(b.deakin);
      await limit(a + d, a === "forgot" ? 3 : 12);
      if (a === "forgot") {
        const person = await one(
          "select id,personal from creators where deakin=$1",
          [d],
        );
        if (person)
          try {
            await mail(person.personal, await issue(person.id, "reset"));
          } catch {
            console.error("Reset email delivery failed");
          }
        return {};
      }
      let id;
      if (a === "register") {
        const personal = email(b.personal),
          name = clean(b.realname, 80),
          alias = b.alias ? clean(b.alias, 24) : null;
        check(
          !d.includes("+"),
          "Use your primary Deakin address without a plus tag.",
        );
        check(
          name.length > 1 && (!b.alias || /^[a-zA-Z0-9_-]{3,24}$/.test(alias)),
          "Check your name or handle.",
        );
        const university = (s) =>
          (env.DEAKIN_DOMAINS || "deakin.edu.au")
            .split(",")
            .map((x) => x.trim())
            .includes(s.split("@")[1]);
        check(
          university(d) && !university(personal),
          "Use a Deakin address and a separate personal address.",
        );
        id = randomUUID();
        await rows(
          "insert into creators(id,realname,deakin,personal,alias,avatar,password) values($1,$2,$3,$4,$5,$6,$7)",
          [
            id,
            name,
            d,
            personal,
            alias,
            avatar(b.avatar),
            await password(b.password),
          ],
        );
      } else {
        const person = await one(
          "select id,password from creators where deakin=$1",
          [d],
        );
        check(
          await matches(b.password, person?.password),
          "Incorrect email or password.",
          401,
        );
        id = person.id;
      }
      setCookie(await issue(id, "session"));
      return {};
    }
    const user = await one(
      "select id,realname,alias,avatar,deakin,personal from creators join tokens on owner=id where digest=$1 and purpose='session' and expires>now()",
      [hash(session)],
    );
    if (!user && a === "me" && !session) return null;
    check(user, "Please sign in.", 401);
    const id = user.id,
      root = (env.ADMIN_IDS || "").split(",").includes(id),
      admin = root || cfg.admins.includes(id);
    if (a === "logout") {
      await rows("delete from tokens where digest=$1", [hash(session)]);
      setCookie("");
      return {};
    }
    if (a === "me")
      return {
        user,
        admin,
        list: await rows(
          "select id,status,data->>'title' as title,data->>'category' as category,data->>'level' as level,feedback,updated from challenges where owner=$1 order by updated desc",
          [id],
        ),
      };
    if (a === "avatar") {
      await rows("update creators set avatar=$1 where id=$2", [
        avatar(b.avatar),
        id,
      ]);
      return {};
    }
    if (a === "identity") {
      const alias = b.alias ? clean(b.alias, 24) : null;
      check(
        !alias || /^[a-zA-Z0-9_-]{3,24}$/.test(alias),
        "Hacker names use 3–24 letters, digits, _ or -.",
      );
      await rows("update creators set alias=$1 where id=$2", [alias, id]);
      return {};
    }
    if (a === "password") {
      await limit("password" + id, 10);
      const current = await one("select password from creators where id=$1", [
        id,
      ]);
      check(
        await matches(String(b.current ?? ""), current.password),
        "Your current password is incorrect.",
        401,
      );
      await rows("update creators set password=$1 where id=$2", [
        await password(b.password),
        id,
      ]);
      await rows(
        "delete from tokens where owner=$1 and purpose='session' and digest<>$2",
        [id, hash(session)],
      );
      return {};
    }
    const board = (viewer) =>
      rows(
        "select owner as id,coalesce(alias,realname) as name,avatar,count(*)::int as total,count(*) filter(where status in ('Approved','Selected'))::int as approved,count(distinct data->>'category')::int as variety,owner=$1 as mine from challenges join creators on creators.id=owner where status in ('Submitted','Under review','Approved','Selected') group by owner,creators.id order by total desc,approved desc,variety desc,name",
        [viewer],
      );
    if (a === "leaders") {
      check(boardOpen(cfg, clock()) || admin, "The leaderboard isn’t open yet.", 403);
      return {
        list: (await board(id))
          .filter((u) => !cfg.hidden.includes(u.id))
          .map(({ id: _, ...u }) => u),
      };
    }
    if (a === "admin") {
      check(admin, "Organisers only", 403);
      return {
        people: await rows(
          "select id,realname,alias,deakin,personal,created from creators order by created desc",
        ),
        list: await rows(
          "select id,owner,status,data->>'title' as title,data->>'category' as category,data->>'level' as level,revision,updated from challenges where status<>'draft' order by updated desc",
        ),
      };
    }
    /* ---------- organiser control room ---------- */
    if (["control", "setting", "role", "hide", "kick", "purge", "force"].includes(a)) {
      check(admin, "Organisers only", 403);
      const audit = (what, target = null) =>
        rows("insert into history(challenge,actor,action) values($1,$2,$3)", [target, id, "control: " + what]);
      if (a === "control")
        return {
          cfg,
          root: (env.ADMIN_IDS || "").split(",").filter(Boolean),
          people: await rows(
            "select c.id,c.realname,c.alias,c.deakin,c.personal,c.avatar,c.created,(select count(*)::int from challenges where owner=c.id) as entries,(select count(*)::int from tokens where owner=c.id and purpose='session' and expires>now()) as sessions from creators c order by created desc",
          ),
          list: await rows(
            "select c.id,c.owner,c.status,c.data->>'title' as title,c.data->>'category' as category,c.data->>'level' as level,c.revision,c.updated,c.feedback,coalesce(p.alias,p.realname) as creator from challenges c left join creators p on p.id=c.owner order by c.updated desc",
          ),
          board: (await board(id)).map((u) => ({ ...u, hidden: cfg.hidden.includes(u.id) })),
          open: boardOpen(cfg, clock()),
        };
      if (a === "setting") {
        const key = b.key;
        let value = b.value;
        if (key === "board") check(["auto", "live", "locked"].includes(value), "Pick auto, live or locked.");
        else if (key === "opens") {
          check(typeof value === "string" && !isNaN(Date.parse(value)), "Pick a valid date and time.");
          value = new Date(Date.parse(value)).toISOString();
        } else if (key === "submissions") check(typeof value === "boolean");
        else if (key === "announcement")
          value = {
            on: !!value?.on,
            text: clean(String(value?.text ?? ""), 280),
            tone: ["info", "hype", "warn"].includes(value?.tone) ? value.tone : "info",
          };
        else check(false, "Unknown setting.");
        await rows(
          "insert into settings(key,value) values($1,$2) on conflict(key) do update set value=excluded.value,updated=now()",
          [key, JSON.stringify(value)],
        );
        await audit(key + " = " + JSON.stringify(value).slice(0, 200));
        return { cfg: { ...cfg, [key]: value } };
      }
      const who = a === "purge" || a === "force" ? null : await one("select id,realname from creators where id=$1", [clean(b.user)]);
      if (a === "role") {
        check(who, "Unknown creator.");
        check(!(env.ADMIN_IDS || "").split(",").includes(who.id), "Root organisers are set in Vercel (ADMIN_IDS) and can’t be changed here.");
        const list = cfg.admins.filter((x) => x !== who.id).concat(b.admin ? [who.id] : []);
        await rows("insert into settings(key,value) values('admins',$1) on conflict(key) do update set value=excluded.value,updated=now()", [JSON.stringify(list)]);
        await audit((b.admin ? "promote " : "demote ") + who.id);
        return {};
      }
      if (a === "hide") {
        check(who, "Unknown creator.");
        const list = cfg.hidden.filter((x) => x !== who.id).concat(b.hidden ? [who.id] : []);
        await rows("insert into settings(key,value) values('hidden',$1) on conflict(key) do update set value=excluded.value,updated=now()", [JSON.stringify(list)]);
        await audit((b.hidden ? "hide " : "show ") + who.id);
        return {};
      }
      if (a === "kick") {
        check(who, "Unknown creator.");
        await rows("delete from tokens where owner=$1 and purpose='session' and digest<>$2", [who.id, hash(session)]);
        await audit("sign out " + who.id);
        return {};
      }
      const c = await one("select * from challenges where id=$1", [clean(b.id)]);
      check(c, "Challenge not found.");
      if (a === "purge") {
        check(b.confirm === c.id, "Confirm the deletion.");
        await purge(c.id);
        await audit("delete challenge " + c.id + " " + JSON.stringify(c.data?.title ?? ""));
        return {};
      }
      // force: organiser edits any field and sets any status, bypassing creator locks
      check(statuses.includes(b.status), "Unknown status.");
      const data = {};
      for (const key of ["title", "category", "level", "description", "link", "setup", "flag", "solution", "hints", "notes", "tested"])
        data[key] = clean(b.data?.[key] ?? c.data?.[key] ?? "", key === "title" ? 120 : 20000);
      if (data.category) check(categories.includes(data.category), "Unknown category.");
      if (data.level) check(levels.includes(data.level), "Unknown difficulty.");
      if (data.link) check(/^https?:\/\/[^\s]+$/i.test(data.link), "Check the URL.");
      const changed = await one(
        "with changed as (update challenges set data=$1,status=$2,feedback=$3,revision=revision+1,updated=now() where id=$4 and revision=$5 returning revision), audit as (insert into history(challenge,actor,action,previous) select $4,$6,$7,$8 from changed) select revision from changed",
        [JSON.stringify(data), b.status, clean(b.feedback ?? c.feedback ?? "", 4000), c.id, b.revision, id, b.status === c.status ? "Edited by organiser" : b.status, JSON.stringify(c)],
      );
      check(changed, "This entry changed. Reopen it to continue.", 409);
      return changed;
    }
    if (a === "new") {
      check(cfg.submissions || admin, "Submissions are closed right now.", 403);
      await limit("new" + id, 100);
      const cid = randomUUID();
      await rows("insert into challenges(id,owner,data) values($1,$2,'{}')", [
        cid,
        id,
      ]);
      return { id: cid };
    }
    const c = await one("select * from challenges where id=$1", [clean(b.id)]);
    check(
      c && (c.owner === id || admin),
      "Challenge unavailable.",
      403,
    );
    const files = await rows(
      "select * from files where challenge=$1 and ready and not removed",
      [c.id],
    );
    if (a === "get")
      return {
        ...c,
        files,
        editable: c.owner === id && editable.includes(c.status),
      };
    if (a === "history")
      return {
        list: await rows(
          "select action,history.created,coalesce(alias,realname) as actor from history left join creators on creators.id=actor where challenge=$1 and action not like 'download %' order by history.created desc limit 50",
          [c.id],
        ),
      };
    if (a === "duplicate") {
      check(c.owner === id, "Only the creator can duplicate this.", 403);
      await limit("new" + id, 100);
      const copy = { ...c.data, tested: "" };
      copy.title = ((copy.title || "Untitled") + " (copy)").slice(0, 120);
      const cid = randomUUID();
      await rows("insert into challenges(id,owner,data) values($1,$2,$3)", [
        cid,
        id,
        JSON.stringify(copy),
      ]);
      return { id: cid };
    }
    if (a === "delete") {
      check(c.owner === id, "Only the creator can delete this.", 403);
      check(c.status !== "Selected", "This challenge was selected for the event. Ask an organiser to remove it.", 403);
      check(b.confirm === c.id, "Confirm the deletion.");
      await purge(c.id);
      await rows("insert into history(challenge,actor,action) values(null,$1,$2)", [id, "creator deleted " + c.id + " " + JSON.stringify(c.data?.title ?? "")]);
      return {};
    }
    if (a === "reopen") {
      check(c.owner === id, "Only the creator can edit this.", 403);
      check(c.status !== "Selected", "This challenge was selected for the event. Ask an organiser for changes.", 403);
      check(!["draft", "Changes requested"].includes(c.status), "This challenge is already editable.");
      const changed = await one(
        "with changed as (update challenges set status='draft',revision=revision+1,updated=now() where id=$1 and revision=$2 returning revision), audit as (insert into history(challenge,actor,action,previous) select $1,$3,'Reopened by creator',$4 from changed) select revision from changed",
        [c.id, b.revision, id, JSON.stringify(c)],
      );
      check(changed, "This entry changed. Reopen it to continue.", 409);
      return changed;
    }
    if (a === "download") {
      const f = files.find((x) => x.id === b.file);
      check(f);
      await rows(
        "insert into history(challenge,actor,action) values($1,$2,$3)",
        [c.id, id, "download " + f.id],
      );
      return storage(f, "GET");
    }
    if (a === "review" || a === "save" || a === "withdraw") {
      let data = c.data,
        status = c.status,
        feedback = c.feedback;
      if (a === "review") {
        check(
          admin &&
            c.status !== "draft" &&
            c.status !== "Withdrawn" &&
            reviews.includes(b.status),
          "Not available for review.",
          403,
        );
        status = b.status;
        feedback = clean(b.feedback, 4000);
      } else {
        check(
          c.owner === id && editable.includes(status),
          "Challenge locked for review.",
          403,
        );
        if (a === "withdraw") status = "Withdrawn";
        else {
          data = {};
          for (const key of [
            "title",
            "category",
            "level",
            "description",
            "link",
            "setup",
            "flag",
            "solution",
            "hints",
            "notes",
            "tested",
          ])
            data[key] = clean(
              b.data?.[key] ?? "",
              key === "title" ? 120 : 20000,
            );
          if (b.submit) {
            check(cfg.submissions || admin, "Submissions are closed right now.", 403);
            check(
              data.tested === "on" &&
                data.title &&
                categories.includes(data.category) &&
                levels.includes(data.level) &&
                data.description &&
                data.tested &&
                (data.solution || files.some((f) => f.scope === "Solution")),
              "Complete all required fields.",
            );
            check(
              data.flag.startsWith(prefix + "{") &&
                /^[A-Za-z0-9_]+\{[^\s{}]+\}$/.test(data.flag),
              "Use " + prefix + "{your_flag}.",
            );
            if (data.link)
              check(/^https?:\/\/[^\s]+$/i.test(data.link), "Check your URL.");
            status = "Submitted";
          } else
            check(status !== "Submitted", "Resubmit to save these changes.");
        }
      }
      const changed = await one(
        "with changed as (update challenges set data=$1,status=$2,feedback=$3,revision=revision+1,updated=now() where id=$4 and revision=$5 returning revision), audit as (insert into history(challenge,actor,action,previous) select $4,$6,$2,$7 from changed) select revision from changed",
        [
          JSON.stringify(data),
          status,
          feedback,
          c.id,
          b.revision,
          id,
          JSON.stringify(c),
        ],
      );
      check(changed, "This entry changed. Reopen it to continue.", 409);
      return changed;
    }
    check(
      c.owner === id && editable.includes(c.status) && c.status !== "Submitted",
      "Only editable drafts accept attachments.",
      403,
    );
    if (a === "upload") {
      await limit("upload" + id, 150);
      check(
        scopes.includes(b.scope) &&
          Number.isSafeInteger(b.size) &&
          b.size >= 0 &&
          b.size <= Number(env.MAX_FILE_BYTES || 104857600) &&
          /^[a-zA-Z0-9+/]{43}=$/.test(b.checksum),
        "Check file size or checksum.",
      );
      const f = await one(
        "insert into files(id,challenge,filename,scope,size,checksum) values($1,$2,$3,$4,$5,$6) returning *",
        [
          randomUUID(),
          c.id,
          clean(b.filename, 255),
          b.scope,
          b.size,
          b.checksum,
        ],
      );
      return { ...(await storage(f, "PUT")), file: f.id };
    }
    if (a === "finish" || a === "remove") {
      const f = await one(
        "select * from files where id=$1 and challenge=$2 and not removed",
        [b.file, c.id],
      );
      check(f);
      if (a === "finish")
        check(await storage(f, "HEAD"), "The file could not be verified.");
      const updated = await one(
        "update files set ready=true,removed=$1 where id=$2 and exists(select 1 from challenges where id=$3 and status in ('draft','Changes requested')) returning id",
        [a === "remove", f.id, c.id],
      );
      check(updated);
      return {};
    }
    check(false);
  };
}
export default async function handler(req, res) {
  res.setHeader("Cache-Control", "private, no-store");
  try {
    check(
      req.method === "POST" &&
        req.headers["content-type"]?.startsWith("application/json") &&
        env.APP_ORIGIN &&
        req.headers.origin === env.APP_ORIGIN,
      "Invalid origin or method.",
      403,
    );
    if (!env.DATABASE_URL) throw Error("Missing database");
    // Prefer Neon's direct connection with search_path set at startup, so
    // queries never land on a pooled session that predates the role default.
    pool ??= new pg.Pool({
      connectionString: env.DATABASE_URL_UNPOOLED || env.DATABASE_URL,
      ...(env.DATABASE_URL_UNPOOLED && { options: "-c search_path=byof,public" }),
      max: 3,
      idleTimeoutMillis: 30000,
    });
    ready ??= setup().catch((e) => {
      ready = null;
      throw e;
    });
    await ready;
    const b = req.body;
    const session =
      req.headers.cookie?.match(/(?:^|; )byof=([a-f0-9]{64})/)?.[1] || "";
    const data = await service(pool)(
      b.action,
      b,
      session,
      req.headers["x-real-ip"] || req.socket.remoteAddress,
      (secret) =>
        res.setHeader(
          "Set-Cookie",
          "byof=" +
            secret +
            "; HttpOnly; SameSite=Lax; Path=/; Max-Age=" +
            (secret ? 604800 : 0) +
            (env.APP_ORIGIN.startsWith("https:") ? "; Secure" : ""),
        ),
    );
    res.status(200).json(data);
  } catch (e) {
    const duplicate = e.code === "23505";
    if (!duplicate && !e.status)
      console.error("BYOF request failed", e.code || e.name);
    res
      .status(duplicate ? 409 : e.status || 500)
      .json({
        error: duplicate
          ? "Email or handle already registered. Try signing in or changing your handle."
          : e.status
            ? e.message
            : "Service unavailable. Check server configuration.",
      });
  }
}
