import { categories, levels, scopes, reviews, opens } from "./config.js";
const allStatuses = ["draft", "Submitted", ...reviews, "Withdrawn"];
import { confetti, sparkle, countUp, stagger, reveal, loading, ask, stamp, tilt } from "./fx.js";
import "./robot.js";
const $ = (s, root = document) => root.querySelector(s),
  $$ = (s, root = document) => [...root.querySelectorAll(s)],
  main = $("main"),
  nav = $("nav");
let me,
  info = { prefix: "BYOF", opens },
  toast,
  clock,
  pending = Promise.resolve();

/* ---------- tiny helpers ---------- */
const esc = (v) =>
  String(v ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
const link = (path, label, cls = "") =>
  '<a class="' + cls + '" href="#' + path + '">' + label + "</a>";
const btn = (path, label, cls = "") => link(path, label, "btn " + cls);
const action = (id, label, cls = "alt") =>
  '<button type="button" class="' + cls + '" id="' + id + '">' + label + "</button>";
const panel = (title, body, cls = "") =>
  '<div class="panel ' + cls + '"><h3>' + title + "</h3>" + body + "</div>";
const field = (name, label, type = "text", attrs = "", value = "") =>
  "<label>" + label + '<input type="' + type + '" name="' + name + '" value="' +
  esc(value) + '" ' + attrs + "></label>";
const area = (name, label, d = {}, hint = "", max = 20000) =>
  '<label>' + label + '<textarea name="' + name + '" maxlength="' + max + '">' +
  esc(d[name]) + '</textarea></label><small class="hint" data-count="' + name +
  '">' + hint + "</small>";
const select = (name, label, options, val) =>
  "<label>" + label + '<select name="' + name + '">' +
  options
    .map((x) => "<option " + (x === val ? "selected" : "") + ">" + esc(x) + "</option>")
    .join("") +
  "</select></label>";
const formData = (f) => Object.fromEntries(new FormData(f));
const slug = (s) => String(s || "").toLowerCase().replace(/[^a-z]+/g, "-");
const statusTag = (s) =>
  '<span class="tag s-' + slug(s) + '">' + esc(s === "draft" ? "Draft" : s) + "</span>";
const bytes = (n) => {
  n = Number(n);
  const u = ["B", "KB", "MB", "GB"];
  let i = 0;
  while (n >= 1024 && i < u.length - 1) (n /= 1024), i++;
  return (i ? n.toFixed(1) : n) + " " + u[i];
};
const ago = (t) => {
  const s = Math.round((Date.now() - Date.parse(t)) / 1000);
  if (!t || isNaN(s)) return "";
  if (s < 60) return "just now";
  for (const [n, u] of [[86400 * 30, "mo"], [86400, "d"], [3600, "h"], [60, "m"]])
    if (s >= n) return Math.floor(s / n) + u + " ago";
};
const counted = ["Submitted", "Under review", "Approved", "Selected"];

function notify(s, kind = "error") {
  clearTimeout(toast);
  const el = $("aside");
  el.hidden = false;
  el.className = "";
  void el.offsetWidth;
  el.className = kind + " show";
  el.innerHTML = '<span class="ico"></span><span class="msg"></span><i class="timer"></i>';
  $(".ico", el).textContent = kind === "ok" ? "✓" : "!";
  $(".msg", el).textContent = s;
  el.onclick = () => hide();
  const hide = () => {
    el.classList.add("leave");
    toast = setTimeout(() => (el.hidden = true), 260);
  };
  toast = setTimeout(hide, 5200);
}
async function api(action, data = {}) {
  const r = await fetch("/api/byof", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ...data, action }),
  });
  const result = await r.json().catch(() => ({ error: "Unexpected server response." }));
  if (!r.ok) throw Object.assign(Error(result.error), { status: r.status });
  return result;
}
const handle = (fn) => async (e) => {
  e.preventDefault();
  const b = e.submitter || e.currentTarget;
  b.disabled = true;
  b.classList.add("busy");
  try {
    await fn(e);
  } catch (err) {
    notify(err.message);
  } finally {
    b.disabled = false;
    b.classList.remove("busy");
  }
};
const click = (id, fn) => ($("#" + id).onclick = handle(fn));
const pic = (u, cls = "") =>
  u.avatar
    ? '<img class="pic ' + cls + '" alt="" src="' + esc(u.avatar) + '">'
    : '<span class="pic ' + cls + '">' +
      esc((u.alias || u.realname || u.name || "?")[0].toUpperCase()) + "</span>";
const identity = (u) => esc(u?.alias || u?.realname || "Unknown");
const cards = (items) =>
  '<div class="metrics">' +
  items
    .map(([v, k]) => '<div><b class="num">' + esc(v ?? "—") + "</b><small>" + k + "</small></div>")
    .join("") +
  "</div>";
function countdown(el) {
  const parts = (s) => [Math.floor(s / 86400), Math.floor(s / 3600) % 24, Math.floor(s / 60) % 60, s % 60];
  let shown;
  const tick = () => {
    const s = Math.max(0, Math.ceil((Date.parse(info.opens) - Date.now()) / 1000)),
      v = parts(s);
    if (!shown) {
      el.innerHTML = cards(v.map((n, i) => [i ? String(n).padStart(2, "0") : n, ["days", "hours", "mins", "secs"][i]]));
      el.classList.add("clock");
    } else
      $$(".num", el).forEach((b, i) => {
        if (shown[i] === v[i]) return;
        b.textContent = String(v[i]).padStart(2, "0");
        b.classList.remove("flip");
        void b.offsetWidth;
        b.classList.add("flip");
      });
    shown = v;
    return s;
  };
  tick();
  clock = setInterval(() => {
    if (!tick() && info.board === "auto") route();
  }, 1000);
}
function counters(root) {
  const update = (t) => {
    const out = $('[data-count="' + t.name + '"]', root);
    if (out && t.value.length > t.maxLength * 0.8)
      out.textContent = t.value.length + " / " + t.maxLength;
  };
  $$("textarea", root).forEach((t) => {
    t.addEventListener("input", () => update(t));
    update(t);
  });
}

/* ---------- avatars ---------- */
const avatarFields =
  '<div class="avatar-row"><div id="preview"></div><div><label>Upload your avatar (optional)<input type="file" id="photo" accept="image/png,image/jpeg,image/webp"></label><small>JPG, PNG or WebP up to 5 MB. Your avatar is public — pick something non-identifying to stay incognito.</small><p>' +
  action("clear", "Use initials") + "</p></div></div>";
function photoPicker(user) {
  let image = user.avatar || null,
    reading = false;
  const show = () => ($("#preview").innerHTML = pic({ ...user, avatar: image }, "big"));
  show();
  click("clear", () => {
    image = null;
    $("#photo").value = "";
    show();
  });
  $("#photo").onchange = handle(async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    if (!["image/png", "image/jpeg", "image/webp"].includes(file.type) || file.size > 5242880)
      throw Error("Choose a JPG, PNG or WebP under 5 MB.");
    reading = true;
    try {
      const bitmap = await createImageBitmap(file),
        canvas = document.createElement("canvas"),
        n = Math.min(bitmap.width, bitmap.height);
      canvas.width = canvas.height = 128;
      canvas.getContext("2d").drawImage(bitmap, (bitmap.width - n) / 2, (bitmap.height - n) / 2, n, n, 0, 0, 128, 128);
      image = canvas.toDataURL();
      bitmap.close();
      show();
    } finally {
      reading = false;
    }
  });
  return () => {
    if (reading) throw Error("Your picture is loading.");
    return image;
  };
}
const randomAlias = () =>
  ["ChaiOverflow", "NullPointer", "PacketPakoda", "CacheMeOutside", "ByteMe", "SegFault", "RootBeer", "Sudoku", "BitFlip", "HexAndTheCity"][
    Math.floor(Math.random() * 10)
  ] + Math.floor(Math.random() * 999);

/* ---------- pages ---------- */
function home() {
  main.innerHTML =
    '<div class="hero"><div><span class="stamp">CTF challenge development competition</span><h1><span>Bring your</span><span>own flag</span></h1><h3>Build a challenge.<br><em>Solve someone else’s.</em></h3><div class="actions">' +
    (me ? btn("dashboard", "Dashboard →") : btn("register", "I’m in →")) +
    link("guide", "How does this work?", "link") +
    '</div></div><div class="flagwrap"><img src="/flag.svg" alt="A cartoon glove waving the red BYOF flag"><i class="orbit o1">✦</i><i class="orbit o2">✸</i><i class="orbit o3">✦</i></div></div>' +
    cards([
      [info.creators, "🧑‍💻 Troublemakers"],
      [info.total, "🚩 Flags planted"],
      [info.categories, "🗺️ Categories explored"],
    ]) +
    '<h2>How it works</h2><div class="steps">' +
    [
      ["01", "Sign up ✍️", "Register with your Deakin email and pick a public identity — real name or hacker alias."],
      ["02", "Cook it up 🍳", "Write a prompt, attach player files, and lock the flag and walkthrough in the private step."],
      ["03", "Ship it 🚀", "Organisers review, send feedback and pick the best challenges for the on-campus event."],
    ]
      .map(([n, t, d]) => '<div class="step"><b class="num">' + n + "</b><h3>" + t + "</h3><p>" + d + "</p></div>")
      .join("") +
    "</div>" +
    (info.open
      ? '<div class="actions">' + btn(me ? "leaders" : "login", "See the leaderboard →") + "</div>"
      : info.board === "locked"
        ? '<h2>Leaderboard locked 🔒</h2><p>Organisers will open it soon.</p>'
        : '<h2>Leaderboard unlocks in ⏳</h2><div id="timer"></div>') +
    '<div class="marquee"><div>' +
    (categories.join(" ✦ ") + " ✦ ").repeat(2) +
    "</div></div>";
  if (!info.open && $("#timer")) countdown($("#timer"));
}

function auth(page, secret) {
  const register = page === "register",
    reset = page === "reset",
    forgot = page === "forgot";
  const d = field("deakin", "Deakin email", "email", 'required maxlength=254 autocomplete=username placeholder="you@deakin.edu.au"');
  const pass =
    field("password", reset ? "New password" : "Password", "password",
      'required minlength=10 maxlength=128 placeholder="At least 10 characters" autocomplete=' + (register || reset ? "new-password" : "current-password")) +
    (register || reset ? '<div class="meter"><i></i></div><small id="strength"></small>' : "");
  main.innerHTML = panel(
    register ? "01 / Establish an alibi" : forgot ? "Forgot your password?" : reset ? "Choose a new password" : "Welcome back, troublemaker 😈",
    (register ? '<ol class="dots"><li class="on">Account</li><li>Identity</li></ol>' : "") +
      "<form><section>" +
      (register ? field("realname", "Full name", "text", "required maxlength=80 autocomplete=name") : "") +
      (reset ? "" : d) +
      (register
        ? "<small>For login and official club communication.</small>" +
          field("personal", "Personal email", "email", "required maxlength=254") +
          "<small>Only for account recovery. Double-check both addresses — there is no email verification.</small>"
        : "") +
      (forgot ? "<p>We’ll send a reset link to the personal email on your account.</p>" : pass) +
      (register || reset ? field("confirm", "Confirm password", "password", "required autocomplete=new-password") : "") +
      "</section>" +
      (register
        ? '<section hidden><div class="choice"><label><input type="radio" name="mode" value="real" checked><b>Take the credit</b><small>Use my real name</small></label><label><input type="radio" name="mode" value="alias"><b>Go incognito</b><small>Use a hacker name</small></label></div><div id="handle" hidden>' +
          field("alias", "Hacker name", "text", 'pattern="[A-Za-z0-9_\\-]{3,24}" maxlength=24') +
          action("random", "🎲 Surprise me") +
          "</div><p>Organisers can see your registered name. Other creators see only your chosen name and avatar.</p>" +
          avatarFields +
          action("back", "← Back") +
          "</section>"
        : "") +
      '<div class="actions"><button>' +
      (register ? "Next: pick a disguise 🥸" : forgot ? "Send reset link" : reset ? "Save password" : "Sign in 🔓") +
      "</button></div></form>" +
      (register || forgot
        ? link("login", "Back to sign in", "link")
        : reset
          ? ""
          : link("forgot", "Forgot password?", "link") + " · " + link("register", "Create account", "link")),
    "narrow",
  );
  const f = $("form");
  let step = 0,
    photo,
    toggle;
  if (register || reset) {
    const input = f.elements.password;
    input.addEventListener("input", () => {
      const v = input.value,
        score = [v.length >= 10, v.length >= 14, /[A-Z]/.test(v) && /[a-z]/.test(v), /\d/.test(v), /[^A-Za-z0-9]/.test(v)].filter(Boolean).length;
      $(".meter").dataset.score = v ? score : "";
      $("#strength").textContent = v ? ["Too short", "Weak", "Okay", "Good", "Strong", "Excellent"][score] : "";
    });
  }
  if (register) {
    photo = photoPicker({});
    toggle = (n) => {
      step = n;
      f.elements.alias.disabled = !n || f.elements.mode.value !== "alias";
      f.children[0].hidden = !!n;
      f.children[1].hidden = !n;
      stagger([f.children[n ? 1 : 0]], 0);
      $$(".dots li").forEach((li, i) => li.classList.toggle("on", i <= n));
      $("h3").textContent = n ? "02 / Pick your public identity" : "01 / Establish an alibi";
      $("form .actions button").textContent = n ? "Let me in 🚪" : "Next: pick a disguise 🥸";
      scrollTo(0, 0);
    };
    click("back", () => toggle(0));
    f.onchange = () => {
      if (!step) return;
      const on = f.elements.mode.value === "alias";
      $("#handle").hidden = !on;
      f.elements.alias.required = on;
      f.elements.alias.disabled = !on;
    };
    click("random", () => {
      f.elements.alias.value = randomAlias();
      sparkle(f.elements.alias, 14);
    });
  }
  f.onsubmit = handle(async () => {
    const b = formData(f);
    if ((register || reset) && b.password !== b.confirm) throw Error("Your passwords don’t match.");
    if (register && !step) {
      toggle(1);
      return;
    }
    if (register) {
      b.avatar = photo();
      if (b.mode === "real") delete b.alias;
    }
    await api(page, { ...b, secret });
    if (forgot || reset) {
      notify(forgot ? "If registered, check your personal inbox." : "Password updated. Sign in again.", "ok");
      location.replace("#login");
    } else location.hash = register ? "welcome" : "dashboard";
  });
}

function guide() {
  main.innerHTML =
    '<span class="stamp">Field guide 📖</span><h2>Creator’s field guide</h2>' +
    panel(
      "Build something solvable.",
      "<p>Start with one idea. What should a player notice, figure out and submit?</p><details open><summary>What can I make?</summary><p>Hide a clue in an original illustration, make a fictional OSINT trail, or give players synthetic logs to reconstruct a timeline.</p><div class=\"chips\">" +
        categories.map((c) => '<span class="chip">' + esc(c) + "</span>").join("") +
        "</div></details><details><summary>How do I submit?</summary><p>Choose a title, category and difficulty. Write the prompt as a player would see it. Add player files if needed, then put the answer and walkthrough in the private step. Test your challenge from scratch before submitting.</p></details><details><summary>Where does the flag go?</summary><p>Use <code>" +
        esc(info.prefix) +
        "{found_the_clue}</code> in the private flag field. Keep answers out of public filenames and descriptions. Use invented data and materials you have permission to share.</p></details><details><summary>Which files go where?</summary><p><b>Player</b> files are for the future event. <b>Organiser</b> files contain setup materials. <b>Solution</b> files explain the answer. Uploads stay private during collection. Never include live credentials or real personal data.</p></details><details><summary>How is the leaderboard ranked?</summary><p>By eligible submissions, then approvals (including selections), then the number of unique categories you’ve covered. Drafts, rejected, withdrawn and duplicate entries don’t count.</p></details><details><summary>What do the statuses mean?</summary><p>" +
        ["draft", "Submitted", "Under review", "Changes requested", "Approved", "Selected", "Rejected", "Duplicate", "Withdrawn"].map(statusTag).join(" ") +
        "</p><p>When an organiser requests changes you can edit and resubmit — including replacing attachments.</p></details><div class=\"actions\">" +
        btn(me ? "new" : "register", "Get started →") +
        "</div>",
    );
}

function dashboard() {
  const l = me.list;
  let filter = "All";
  const groups = {
    All: () => true,
    "📝 Drafts": (c) => c.status === "draft",
    "🚀 In play": (c) => counted.includes(c.status),
    "🛠️ Needs changes": (c) => c.status === "Changes requested",
    "🪦 Closed": (c) => ["Rejected", "Duplicate", "Withdrawn"].includes(c.status),
  };
  const needs = l.filter(groups["🛠️ Needs changes"]).length;
  main.innerHTML =
    '<div class="row"><div><span class="stamp">Creator HQ 🏴‍☠️</span><h2>Hey, ' +
    identity(me.user) +
    ".</h2></div>" +
    pic(me.user, "big") +
    "</div>" +
    (needs ? '<div class="callout">⚑ ' + needs + " challenge" + (needs > 1 ? "s need" : " needs") + " changes from an organiser.</div>" : "") +
    '<div class="actions">' +
    btn("new", "🚩 Plant a new flag") +
    link("guide", "Read the creator guide →", "link") +
    "</div>" +
    cards([
      [l.filter(groups["🚀 In play"]).length, "🚀 In play"],
      [l.filter(groups["📝 Drafts"]).length, "📝 Half-baked"],
      [l.filter((c) => ["Approved", "Selected"].includes(c.status)).length, "🏆 Approved"],
      [new Set(l.filter(groups["🚀 In play"]).map((c) => c.category)).size, "🗺️ Categories"],
    ]) +
    '<div class="row"><h3>My challenges</h3><input id="q" type="search" placeholder="🔍 Find a flag…" class="search"></div><div class="chips" id="tabs">' +
    Object.keys(groups)
      .map((k) => '<button type="button" class="chip' + (k === "All" ? " on" : "") + '" data-k="' + k + '">' + k + " <i>" + l.filter(groups[k]).length + "</i></button>")
      .join("") +
    '</div><div id="list" class="cards"></div>';
  function render() {
    const q = $("#q").value.toLowerCase();
    const rows = l.filter(groups[filter]).filter((c) => [c.title, c.category, c.status, c.level].join(" ").toLowerCase().includes(q));
    $("#list").innerHTML = rows.length
      ? rows
          .map(
            (c) =>
              '<article class="card">' +
              statusTag(c.status) +
              "<h4>" +
              link("edit/" + c.id, esc(c.title || "Untitled draft")) +
              "</h4><small>" +
              esc(c.category || "No category") +
              (c.level ? " · " + esc(c.level) : "") +
              " · " +
              ago(c.updated) +
              "</small>" +
              (c.feedback ? '<p class="feedback">“' + esc(c.feedback) + "”</p>" : "") +
              '<div class="row">' +
              link("edit/" + c.id, ["draft", "Changes requested"].includes(c.status) ? "Keep cooking →" : "Peek inside →", "link") +
              '<span class="acts"><button type="button" class="ghost" data-dup="' + c.id + '">👯 Clone</button>' +
              (c.status === "Selected" ? "" : '<button type="button" class="ghost danger" data-del="' + c.id + '" data-t="' + esc(c.title || "Untitled draft") + '" aria-label="Delete">🗑️</button>') +
              "</span></div></article>",
          )
          .join("")
      : l.length
        ? "<p>Nothing matches that filter.</p>"
        : '<div class="empty"><div class="empty-flag">🏳️</div><p>No flags? That’s a suspicious amount of peace and quiet.</p>' + btn("new", "Make your first challenge →") + "</div>";
    stagger($$("#list > *"));
    tilt($("#list"));
    $$("#list [data-del]").forEach((b) => (b.onclick = handle(() => removeChallenge(b.dataset.del, b.dataset.t, false))));
    $$("[data-dup]").forEach(
      (b) =>
        (b.onclick = handle(async () => {
          const { id } = await api("duplicate", { id: b.dataset.dup });
          notify("Duplicated as a new draft.", "ok");
          location.hash = "edit/" + id;
        })),
    );
  }
  $("#tabs").onclick = (e) => {
    const b = e.target.closest("[data-k]");
    if (!b) return;
    filter = b.dataset.k;
    $$("#tabs .chip").forEach((x) => x.classList.toggle("on", x === b));
    render();
  };
  $("#q").oninput = render;
  render();
}

async function leaders() {
  if (!info.open) {
    main.innerHTML =
      '<span class="stamp">Under wraps 🤫</span><h2>Leaderboard locked. <span class="lock" aria-hidden="true">🔒</span></h2><p>Keep building. Every eligible submission counts from day one.</p><h3 id="when"></h3><div id="timer"></div>';
    if (info.board === "locked") {
      $("#when").textContent = "Organisers will open it soon. Stay tuned.";
      $("#timer").remove();
    } else {
      $("#when").textContent = when(info.opens);
      countdown($("#timer"));
    }
    return;
  }
  const { list } = await api("leaders");
  const mine = list.findIndex((u) => u.mine);
  main.innerHTML =
    '<span class="stamp">Live 🔴</span><h2>Flag makers</h2><p>Ranked by submissions, then approvals, then category count.' +
    (mine >= 0 ? " You’re <b>#" + (mine + 1) + "</b> of " + list.length + "." : "") +
    "</p>" +
    (list.length >= 3
      ? '<div class="podium">' +
        [1, 0, 2]
          .map((i) => {
            const u = list[i];
            return '<div class="p' + (i + 1) + (u.mine ? " mine" : "") + '">' + (i === 0 ? '<span class="crown">👑</span>' : "") + pic(u, "big") + "<b>" + esc(u.name) + '</b><small>' + u.total + " sent · " + u.approved + ' ok’d</small><div class="block">' + (i + 1) + "</div></div>";
          })
          .join("") +
        "</div>"
      : "") +
    '<div class="rank head"><small>#</small><small>Creator</small><small>Sent</small><small>OK’d</small><small>Cats.</small></div>' +
    (list.length
      ? list
          .map(
            (u, i) =>
              '<div class="rank item ' + (u.mine ? "mine" : "") + '"><b>' + (i + 1) + "</b><div>" + pic(u) + " " + esc(u.name) + (u.mine ? ' <span class="tag">You</span>' : "") + "</div><b>" + u.total + "</b><b>" + u.approved + "</b><b>" + u.variety + "</b></div>",
          )
          .join("")
      : "<p>No eligible submissions yet. Be the first.</p>");
  if (list.length >= 3) setTimeout(() => sparkle($(".podium .p1 .pic"), 30), 900);
}

async function history(id) {
  try {
    const { list } = await api("history", { id });
    const seen = [];
    for (const h of list) if (!seen.length || seen.at(-1).action !== h.action) seen.push(h);
    return seen.length
      ? '<details><summary>Activity (' + seen.length + ')</summary><ol class="timeline">' +
          seen.map((h) => "<li>" + statusTag(h.action) + " <small>" + esc(h.actor) + " · " + new Date(h.created).toLocaleString() + "</small></li>").join("") +
          "</ol></details>"
      : "";
  } catch {
    return "";
  }
}

async function editor(id, review) {
  const c = await api("get", { id }),
    d = c.data;
  const canRemove = c.editable && !review && c.status !== "Submitted";
  const attachments = () =>
    c.files.length
      ? c.files
          .map(
            (x, i) =>
              '<div class="file"><span class="tag s-' + slug(x.scope) + '">' + esc(x.scope) + "</span><span>" + esc(x.filename) + " <small>" + bytes(x.size) + "</small></span>" +
              action("file" + i, "Download", "ghost") +
              (canRemove ? action("drop" + i, "Remove", "ghost") : "") +
              "</div>",
          )
          .join("")
      : '<small class="muted">No attachments yet.</small>';
  function bindFiles() {
    c.files.forEach((x, i) => {
      click("file" + i, async () => {
        if (await ask("This is an untrusted attachment. Save it only, and don’t open it on your main computer.", { yes: "Download", icon: "🧪" })) location.href = (await api("download", { id, file: x.id })).url;
      });
      if ($("#drop" + i))
        click("drop" + i, async () => {
          if (!(await ask("Remove " + x.filename + "?", { yes: "Remove", danger: true, icon: "🗑️" }))) return;
          await api("remove", { id, file: x.id });
          await refresh();
        });
    });
  }
  async function refresh() {
    c.files = (await api("get", { id })).files;
    $("#files").innerHTML = attachments();
    bindFiles();
  }
  if (review || !c.editable) {
    const labels = { title: "Title", category: "Category", level: "Difficulty", description: "Player description", link: "External URL", setup: "Setup notes", flag: "Flag", solution: "Walkthrough", hints: "Hints", notes: "Notes" };
    main.innerHTML =
      '<div class="crumbs">' + link(review ? "admin" : "dashboard", "← Back to " + (review ? "review desk" : "dashboard"), "link") + "</div>" +
      panel(
        esc(d.title || "Untitled"),
        '<div class="row">' + statusTag(c.status) + "<small>" + esc(d.category) + " · " + esc(d.level) + " · revision " + c.revision + "</small></div>" +
          (c.feedback ? '<div class="callout">Organiser feedback: ' + esc(c.feedback) + "</div>" : "") +
          '<dl class="facts">' +
          Object.entries(labels)
            .filter(([k]) => d[k] && !["title", "category", "level"].includes(k))
            .map(([k, l]) => "<dt>" + l + "</dt><dd>" + (k === "flag" ? "<code>" + esc(d[k]) + "</code>" : "<pre>" + esc(d[k]) + "</pre>") + "</dd>")
            .join("") +
          '</dl><h4>Attachments</h4><div id="files">' + attachments() + '</div><div id="history"></div>' +
          (review && me.admin
            ? '<div class="actions orgbar"><small>Organiser tools</small>' + link("control/edit/" + id, "✏️ Edit any field", "btn alt") + action("purge", "🗑️ Delete challenge", "ghost danger") + "</div>"
            : "") +
          (review && c.status !== "Withdrawn"
            ? '<form class="review"><h4>Your decision</h4><div class="chips" id="quick">' +
              reviews.map((r) => '<button type="button" class="chip' + (r === c.status ? " on" : "") + '" data-r="' + esc(r) + '">' + esc(r) + "</button>").join("") +
              '</div><input type="hidden" name="status" value="' + esc(reviews.includes(c.status) ? c.status : reviews[0]) + '">' +
              area("feedback", "Feedback for creator", c, "", 4000) +
              '<div class="actions"><button>Save review</button></div></form>'
            : !review && c.owner === me.user.id
              ? '<div class="actions">' +
                (c.status === "Selected"
                  ? '<p class="callout">🏆 Selected for the event, so it’s locked. Ask an organiser if something needs changing.</p>'
                  : action("reopen", "✏️ Edit challenge", "") + action("del", "🗑️ Delete", "ghost danger")) +
                action("dup", "Duplicate as new draft") +
                "</div>"
              : ""),
      );
    bindFiles();
    history(id).then((h) => $("#history") && ($("#history").innerHTML = h));
    if ($("#dup"))
      click("dup", async () => {
        location.hash = "edit/" + (await api("duplicate", { id })).id;
      });
    if ($("#reopen"))
      click("reopen", async () => {
        const msg =
          c.status === "Withdrawn"
            ? "Bring this challenge back as a draft so you can edit and submit it again?"
            : "Editing moves this challenge back to draft. It stops counting on the leaderboard until you resubmit, and organisers will review it again" +
              (["Approved"].includes(c.status) ? ", including the approval" : "") +
              ".";
        if (!(await ask(msg, { yes: "Edit it", icon: "✏️" }))) return;
        await api("reopen", { id, revision: c.revision });
        notify("Back in your kitchen. Make your changes, then resubmit.", "ok");
        route();
      });
    if ($("#del")) click("del", () => removeChallenge(id, d.title, false));
    if ($("#purge")) click("purge", () => removeChallenge(id, d.title, true));
    if ($("form")) {
      const f = $("form");
      $$("#quick .chip").forEach((x) => x.classList.toggle("on", x.dataset.r === f.elements.status.value));
      $("#quick").onclick = (e) => {
        const b = e.target.closest("[data-r]");
        if (!b) return;
        f.elements.status.value = b.dataset.r;
        $$("#quick .chip").forEach((x) => x.classList.toggle("on", x === b));
      };
      counters(f);
      f.onsubmit = handle(async (e) => {
        const verdict = formData(e.target).status;
        await api("review", { id, revision: c.revision, ...formData(e.target) });
        if (["Approved", "Selected"].includes(verdict)) stamp(verdict + "!", "Nice find. The creator will see it on their dashboard.");
        else notify("Review saved: " + verdict + ".", "ok");
        location.hash = "admin";
      });
    }
    return;
  }
  const editing = c.status === "Submitted";
  const titles = ["What have you cooked up?", "Drop the goods", "The secret stuff", "Final check"];
  main.innerHTML =
    '<div class="crumbs">' + link("dashboard", "← Dashboard", "link") + ' <span id="saved" class="saved"></span></div>' +
    panel(
      "01 / " + titles[0],
      '<ol class="stepper">' + titles.map((t, i) => '<li><button type="button" data-step="' + i + '"><b>' + (i + 1) + "</b>" + t + "</button></li>").join("") + "</ol>" +
        (c.feedback ? '<div class="callout">Organiser feedback: ' + esc(c.feedback) + "</div>" : "") +
        "<form><section>" +
        field("title", "Title", "text", 'maxlength=120 placeholder="e.g. Lost in the Logs"', d.title) +
        '<div class="grid">' + select("category", "Category", categories, d.category) + select("level", "Difficulty", levels, d.level) + "</div>" +
        area("description", "Player description", d, "What players see. Don’t give away the answer.") +
        "</section><section hidden>" +
        field("link", "External URL (optional)", "url", 'placeholder="https://"', d.link) +
        area("setup", "Private setup notes (optional)", d, "Anything organisers need to host or deploy this.") +
        (editing
          ? "<p>Submitted attachments are locked. Ask an organiser to request changes to replace them.</p>"
          : select("scope", "File visibility", scopes) +
            '<label class="drop" id="drop">Drop files here or click to browse<input multiple type="file" id="upload"></label><small id="uploadStatus">Any extension. Up to ' +
            Math.floor(info.maxFileBytes / 1048576) +
            ' MiB per file. Files are stored as supplied.</small><progress id="uploadBar" max="1" value="0" hidden></progress>') +
        '<div id="files">' + attachments() + "</div></section><section hidden><p>Only you and authorised organisers can see these answers.</p>" +
        '<div class="flagrow">' + field("flag", "Flag · " + esc(info.prefix) + "{your_flag}", "password", 'autocomplete=off placeholder="' + esc(info.prefix) + '{...}"', d.flag) + action("reveal", "👁 Show") + '</div><small id="flagHint"></small>' +
        area("solution", "Walkthrough or attach a solution file", d, "Step-by-step so a reviewer can reproduce the solve.") +
        area("hints", "Hints (one per line)", d) +
        area("notes", "References and organiser notes", d) +
        '</section><section hidden><div id="summary"></div><ul id="checks" class="checks"></ul><label class="tick"><input type="checkbox" name="tested"> I tested this challenge from scratch and have permission to submit it.</label></section><div class="actions">' +
        action("prev", "← Back") +
        '<button id="next">Next →</button></div></form><div class="row foot">' +
        (editing ? "<span></span>" : action("draft", "Save & exit", "ghost")) +
        '<span class="acts">' + action("withdraw", "Withdraw", "ghost danger") + action("del", "🗑️ Delete", "ghost danger") + "</span>" +
        "</div>",
    );
  bindFiles();
  const f = $("form"),
    sections = $$("section", f);
  let step = 0,
    dirty = false,
    busy = false;
  const data = () => {
    const b = formData(f);
    delete b.scope;
    return b;
  };
  const flagOk = (v) => new RegExp("^" + info.prefix + "\\{[^\\s{}]+\\}$").test(v);
  function checks() {
    const b = data();
    return [
      [b.title.trim(), "Title"],
      [b.description.trim(), "Player description"],
      [flagOk(b.flag), "Flag in " + info.prefix + "{…} format"],
      [b.solution.trim() || c.files.some((x) => x.scope === "Solution"), "Walkthrough or solution file"],
      [!b.link || /^https?:\/\/\S+$/i.test(b.link), "Valid external URL"],
    ];
  }
  function show(n) {
    const back = n < step;
    step = n;
    sections.forEach((s, i) => (s.hidden = i !== n));
    sections[n].classList.remove("from-left", "from-right");
    void sections[n].offsetWidth;
    sections[n].classList.add(back ? "from-left" : "from-right");
    $(".stepper").style.setProperty("--p", n / 3);
    $("h3").textContent = "0" + (n + 1) + " / " + titles[n];
    $$(".stepper li").forEach((li, i) => (li.className = i < n ? "done" : i === n ? "on" : ""));
    $("#prev").hidden = !n;
    $("#next").textContent = n === 3 ? (editing ? "Resubmit →" : "Release the chaos →") : "Next →";
    if (n === 3) {
      setTimeout(() => stagger($$("#checks li"), 90), 50);
      const b = data();
      const player = c.files.filter((x) => x.scope === "Player");
      $("#summary").innerHTML =
        '<div class="preview"><small>Future player preview</small><h3>' + esc(b.title || "Untitled") + "</h3>" +
        '<span class="chip">' + esc(b.category) + '</span> <span class="chip">' + esc(b.level) + "</span><pre>" + esc(b.description) + "</pre>" +
        (b.link ? '<p><small>' + esc(b.link) + "</small></p>" : "") +
        (player.length ? "<p>📎 " + player.map((x) => esc(x.filename)).join(", ") + "</p>" : "") + "</div>";
      $("#checks").innerHTML = checks().map(([ok, l]) => '<li class="' + (ok ? "ok" : "no") + '">' + (ok ? "✓ " : "✗ ") + l + "</li>").join("");
    }
    scrollTo(0, 0);
  }
  show(0);
  counters(f);
  function save(submit = false) {
    if (!submit && (!dirty || editing)) return pending;
    dirty = false;
    const snapshot = data();
    $("#saved").textContent = "Saving…";
    const request = pending.then(async () => {
      const r = await api("save", { id, data: snapshot, revision: c.revision, submit });
      c.revision = r.revision;
      if ($("#saved")) $("#saved").textContent = "✓ Draft saved " + new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    });
    pending = request.catch((e) => {
      dirty = true;
      if ($("#saved")) $("#saved").textContent = "Not saved";
      notify(e.message);
    });
    return request;
  }
  f.oninput = (e) => {
    dirty = true;
    $("#saved").textContent = editing ? "Resubmit to save" : "Unsaved changes";
    if (e.target.name === "flag") {
      const v = e.target.value;
      $("#flagHint").textContent = !v ? "" : flagOk(v) ? "✓ Looks good" : "Format: " + info.prefix + "{letters_digits_or_symbols} — no spaces or braces inside.";
      const good = v && flagOk(v);
      if (good && $("#flagHint").className !== "ok") sparkle(e.target, 20);
      $("#flagHint").className = good ? "ok" : "warn";
    }
  };
  f.onchange = () => {
    save().catch(() => {});
  };
  $(".stepper").onclick = handle(async (e) => {
    const b = e.target.closest("[data-step]");
    if (!b) return;
    const n = Number(b.dataset.step);
    if (n === step) return;
    if (n > step) {
      dirty = true;
      await save();
    }
    show(n);
  });
  click("prev", () => show(step - 1));
  click("reveal", () => {
    const input = f.elements.flag;
    input.type = input.type === "text" ? "password" : "text";
    $("#reveal").textContent = input.type === "text" ? "🙈 Hide" : "👁 Show";
  });
  if (!editing) {
    click("draft", async () => {
      if (busy) return;
      dirty = true;
      await save();
      notify("Draft saved.", "ok");
      location.hash = "dashboard";
    });
    const upload = async (files) => {
      if (busy) throw Error("An upload is already running.");
      busy = true;
      const bar = $("#uploadBar");
      bar.hidden = false;
      try {
        let i = 0;
        for (const file of files) {
          bar.value = i++ / files.length;
          $("#uploadStatus").textContent = "Uploading " + file.name + " (" + i + "/" + files.length + ")…";
          if (file.size > info.maxFileBytes) throw Error(file.name + " is over the " + bytes(info.maxFileBytes) + " limit.");
          const checksum = btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.digest("SHA-256", await file.arrayBuffer()))));
          const ticket = await api("upload", { id, filename: file.name, size: file.size, scope: f.elements.scope.value, checksum });
          const put = await fetch(ticket.url, { method: "PUT", body: file.slice(), headers: ticket.headers });
          if (!put.ok) throw Error("Upload failed. Retry " + file.name + ".");
          await api("finish", { id, file: ticket.file });
          await refresh();
        }
        bar.value = 1;
        $("#uploadStatus").textContent = "✓ " + files.length + " file" + (files.length > 1 ? "s" : "") + " saved.";
      } catch (err) {
        $("#uploadStatus").textContent = err.message;
        throw err;
      } finally {
        busy = false;
        setTimeout(() => (bar.hidden = true), 800);
        $("#upload").value = "";
      }
    };
    $("#upload").onchange = handle(async (e) => upload([...e.target.files]));
    const dz = $("#drop");
    dz.ondragover = (e) => {
      e.preventDefault();
      dz.classList.add("over");
    };
    dz.ondragleave = () => dz.classList.remove("over");
    dz.ondrop = async (e) => {
      e.preventDefault();
      dz.classList.remove("over");
      try {
        await upload([...e.dataTransfer.files]);
      } catch (err) {
        notify(err.message);
      }
    };
  }
  click("del", () => removeChallenge(id, f.elements.title.value, false));
  click("withdraw", async () => {
    if (!busy && (await ask("Withdraw this challenge for good? This can’t be undone.", { yes: "Withdraw", danger: true, icon: "🪦" }))) {
      await pending;
      await api("withdraw", { id, revision: c.revision });
      notify("Challenge withdrawn.", "ok");
      location.hash = "dashboard";
    }
  });
  f.onsubmit = handle(async () => {
    if (busy) throw Error("Wait for the uploads to finish.");
    const b = data();
    if (!step && (!b.title.trim() || !b.description.trim())) throw Error("Add a title and player description.");
    if (step === 2 && (!b.flag || (!b.solution.trim() && !c.files.some((x) => x.scope === "Solution"))))
      throw Error("Include a flag and a walkthrough or solution file.");
    if (step === 2 && !flagOk(b.flag)) throw Error("Use " + info.prefix + "{your_flag} for the flag.");
    if (step < 3) {
      dirty = true;
      await save();
      show(step + 1);
      return;
    }
    const missing = checks().filter(([ok]) => !ok);
    if (missing.length) throw Error("Missing: " + missing.map(([, l]) => l).join(", ") + ".");
    if (!b.tested) throw Error("Confirm testing and permission first.");
    await save(true);
    location.replace("#delivered/" + id);
  });
}

async function admin() {
  const { people, list } = await api("admin");
  const byId = Object.fromEntries(people.map((u) => [u.id, u]));
  let status = "All",
    sort = "updated";
  const statuses = ["All", ...new Set(list.map((c) => c.status))];
  main.innerHTML =
    '<span class="stamp">Organisers only 🕵️</span><h2>Review desk</h2>' +
    cards([
      [people.length, "🧑‍💻 Creators"],
      [list.filter((c) => counted.includes(c.status)).length, "✅ Eligible"],
      [list.filter((c) => c.status === "Submitted").length, "👀 Awaiting review"],
      [list.filter((c) => ["Approved", "Selected"].includes(c.status)).length, "🏆 Approved"],
    ]) +
    '<div class="row"><h3>Submissions</h3><div class="actions">' + action("csv", "⇩ Export CSV", "ghost") + "</div></div>" +
    '<div class="toolbar"><input id="filter" type="search" placeholder="Search title, creator, category…" class="search"><select id="cat"><option value="">All categories</option>' +
    categories.map((x) => "<option>" + esc(x) + "</option>").join("") +
    '</select><select id="sort"><option value="updated">Recently updated</option><option value="title">Title A–Z</option><option value="creator">Creator</option><option value="status">Status</option></select></div><div class="chips" id="st">' +
    statuses.map((s) => '<button type="button" class="chip' + (s === "All" ? " on" : "") + '" data-s="' + esc(s) + '">' + esc(s === "draft" ? "Draft" : s) + " <i>" + (s === "All" ? list.length : list.filter((c) => c.status === s).length) + "</i></button>").join("") +
    '</div><div class="table" id="rows"></div>' +
    '<details><summary>Registered creators (' + people.length + ')</summary><input id="pf" type="search" placeholder="Search creators" class="search"><div id="people"></div></details>';
  const rows = () => {
    const q = $("#filter").value.toLowerCase(),
      cat = $("#cat").value;
    return list
      .map((c) => ({ ...c, name: byId[c.owner] ? byId[c.owner].alias || byId[c.owner].realname : "?" }))
      .filter((c) => (status === "All" || c.status === status) && (!cat || c.category === cat))
      .filter((c) => [c.title, c.name, c.category, c.status, c.level].join(" ").toLowerCase().includes(q))
      .sort((a, b) =>
        sort === "updated" ? Date.parse(b.updated) - Date.parse(a.updated) : String(a[sort === "creator" ? "name" : sort] || "").localeCompare(String(b[sort === "creator" ? "name" : sort] || "")),
      );
  };
  function render() {
    const r = rows();
    $("#rows").innerHTML = r.length
      ? '<div class="tr th"><small>Challenge</small><small>Creator</small><small>Category</small><small>Status</small><small>Updated</small></div>' +
        r
          .map(
            (c) =>
              '<a class="tr" href="#review/' + c.id + '"><b>' + esc(c.title || "Untitled") + "</b><span>" + esc(c.name) + "</span><span>" + esc(c.category) + (c.level ? " · " + esc(c.level) : "") + "</span>" + statusTag(c.status) + "<small>" + ago(c.updated) + "</small></a>",
          )
          .join("")
      : "<p>No submissions match.</p>";
  }
  function renderPeople() {
    const q = $("#pf").value.toLowerCase();
    $("#people").innerHTML = people
      .filter((u) => [u.realname, u.alias, u.deakin, u.personal].join(" ").toLowerCase().includes(q))
      .map((u) => '<div class="item"><b>' + esc(u.realname) + "</b>" + (u.alias ? " / " + esc(u.alias) : "") + "<br><small>" + esc(u.deakin) + " · " + esc(u.personal) + " · " + list.filter((c) => c.owner === u.id).length + " entries</small></div>")
      .join("");
  }
  $("#st").onclick = (e) => {
    const b = e.target.closest("[data-s]");
    if (!b) return;
    status = b.dataset.s;
    $$("#st .chip").forEach((x) => x.classList.toggle("on", x === b));
    render();
  };
  $("#filter").oninput = $("#cat").onchange = render;
  $("#sort").onchange = (e) => {
    sort = e.target.value;
    render();
  };
  $("#pf").oninput = renderPeople;
  click("csv", () => {
    const cell = (v) => '"' + String(v ?? "").replaceAll('"', '""') + '"';
    const csv = [["id", "title", "creator", "real name", "deakin email", "category", "level", "status", "updated"], ...rows().map((c) => [c.id, c.title, c.name, byId[c.owner]?.realname, byId[c.owner]?.deakin, c.category, c.level, c.status, c.updated])]
      .map((r) => r.map(cell).join(","))
      .join("\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    a.download = "byof-submissions-" + new Date().toISOString().slice(0, 10) + ".csv";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  });
  render();
  renderPeople();
}

function profile(welcome) {
  const u = me.user;
  if (welcome) {
    main.innerHTML = panel(
      "You’re in, " + identity(u) + ".",
      '<div class="center">' + pic(u, "huge") + '<p><span class="tag">Flag intern</span></p><p>Congratulations. You’re officially someone else’s problem.</p>' + btn("new", "Build your first challenge →") + "<p>" + link("guide", "Read the guide first", "link") + "</p></div>",
      "narrow celebrate",
    );
    setTimeout(() => confetti(140), 250);
    return;
  }
  main.innerHTML =
    '<span class="stamp">That’s you 👋</span><h2>' + identity(u) + "</h2>" +
    '<div class="two">' +
    panel(
      "Account",
      "<dl class=\"facts\"><dt>Registered name</dt><dd>" + esc(u.realname) + "</dd><dt>Formal communication</dt><dd>" + esc(u.deakin) + "</dd><dt>Recovery</dt><dd>" + esc(u.personal) + '</dd><dt>Account ID</dt><dd><code id="uid">' + esc(u.id) + "</code> " + action("copy", "Copy", "ghost") + "</dd></dl><small>Share the account ID with an organiser only if you need review access.</small>",
    ) +
    panel(
      "Public identity",
      '<form id="idform"><div class="choice"><label><input type="radio" name="mode" value="real"' + (u.alias ? "" : " checked") + "><b>Real name</b><small>" + esc(u.realname) + '</small></label><label><input type="radio" name="mode" value="alias"' + (u.alias ? " checked" : "") + '><b>Hacker name</b><small>Stay incognito</small></label></div><div id="handle"' + (u.alias ? "" : " hidden") + ">" +
        field("alias", "Hacker name", "text", 'pattern="[A-Za-z0-9_\\-]{3,24}" maxlength=24', u.alias || "") + action("random", "🎲 Surprise me") +
        '</div><div class="actions"><button>Save identity</button></div></form>',
    ) +
    panel("Avatar", avatarFields + '<div class="actions">' + action("saveAvatar", "Save avatar", "") + "</div>") +
    panel(
      "Change password",
      '<form id="pwform">' + field("current", "Current password", "password", "required autocomplete=current-password") + field("password", "New password", "password", "required minlength=10 maxlength=128 autocomplete=new-password") + field("confirm", "Confirm new password", "password", "required autocomplete=new-password") + '<small>Other devices will be signed out.</small><div class="actions"><button>Update password</button></div></form>',
    ) +
    "</div>";
  const photo = photoPicker(u);
  click("saveAvatar", async () => {
    await api("avatar", { avatar: photo() });
    notify("Avatar saved.", "ok");
    route();
  });
  click("copy", async () => {
    await navigator.clipboard.writeText(u.id);
    notify("Account ID copied.", "ok");
  });
  const idf = $("#idform");
  idf.onchange = () => {
    const on = idf.elements.mode.value === "alias";
    $("#handle").hidden = !on;
    idf.elements.alias.required = on;
  };
  idf.onchange();
  click("random", () => {
    idf.elements.alias.value = randomAlias();
    sparkle(idf.elements.alias, 14);
  });
  idf.onsubmit = handle(async () => {
    const b = formData(idf);
    await api("identity", { alias: b.mode === "alias" ? b.alias : "" });
    notify("Public identity updated.", "ok");
    route();
  });
  const pwf = $("#pwform");
  pwf.onsubmit = handle(async () => {
    const b = formData(pwf);
    if (b.password !== b.confirm) throw Error("Your new passwords don’t match.");
    await api("password", b);
    pwf.reset();
    notify("Password updated.", "ok");
  });
}

/* ---------- router ---------- */
async function route() {
  loading(true);
  try {
    await render();
  } finally {
    loading(false);
  }
  if (booted) polish();
}
function polish() {
  countUp(main);
  reveal(main);
  tilt(main);
  stagger($$(":scope > .metrics > div, :scope > .hero, :scope > .row, :scope > .actions, :scope > .panel", main), 60);
}
async function render() {
  clearInterval(clock);
  if ($("aside").classList.contains("error")) $("aside").hidden = true;
  let [page, id] = location.hash.slice(1).split("/");
  await pending;
  // fetch both at once instead of one after the other
  const [i, m] = await Promise.allSettled([api("info"), api("me")]);
  if (i.status === "fulfilled") info = i.value;
  me = i.status === "fulfilled" && m.status === "fulfilled" ? m.value : null;
  const navLink = (p, label, cls = "") => link(p, label, (p === (page || "home") ? "active " : "") + cls);
  nav.innerHTML = me
    ? navLink("dashboard", "Dashboard") + navLink("guide", "Guide") + navLink("leaders", "Leaderboard") + (me.admin ? navLink("admin", "Review") + navLink("control", "Control") : "") + navLink("profile", pic(me.user, "tiny") + " " + identity(me.user), "who") + link("logout", "Sign out")
    : navLink("guide", "Guide") + navLink("login", "Sign in") + btn("register", "Join BYOF");
  if (!info.open) {
    const s = Math.max(0, (Date.parse(info.opens) - Date.now()) / 1000);
    nav.insertAdjacentHTML("afterbegin", '<a class="soon" href="#leaders"><i></i>' + (info.board === "locked" ? "Board locked" : "Board opens in " + (s > 86400 ? Math.ceil(s / 86400) + "d" : Math.max(1, Math.ceil(s / 3600)) + "h")) + "</a>");
  } else nav.insertAdjacentHTML("afterbegin", '<a class="soon live" href="#leaders"><i></i>Board is live</a>');
  navBlob();
  banner();
  document.body.classList.remove("menu");
  $("#menu").setAttribute("aria-expanded", "false");
  scrollTo(0, 0);
  main.classList.remove("in");
  void main.offsetWidth;
  main.classList.add("in");
  if (!page || page === "home") return home();
  if (page === "guide") return guide();
  if (["login", "register", "forgot", "reset"].includes(page)) {
    if (me && page !== "reset") return void location.replace("#dashboard");
    return auth(page, id);
  }
  if (!me) return auth("login");
  if (page === "logout") {
    await api("logout");
    notify("Signed out. See you soon.", "ok");
    location.hash = "home";
    return;
  }
  if (page === "new") {
    const c = await api("new");
    location.replace("#edit/" + c.id);
    return;
  }
  if (page === "delivered") {
    main.innerHTML = panel(
      "Flag delivered! 🚩",
      '<div class="sent-stamp" aria-hidden="true">Submitted</div><p>Somewhere, a future participant just felt a disturbance in the force. Organisers will review it soon — you can track its status on your dashboard.</p><small>' + esc(id) + '</small><div class="actions">' + btn("new", "Submit another") + link("dashboard", "My challenges", "link") + "</div>",
      "narrow celebrate",
    );
    setTimeout(() => confetti(180), 350);
    return;
  }
  if (page === "edit" || page === "review") return editor(id, page === "review");
  if (page === "leaders") return leaders();
  if (page === "admin") return admin();
  if (page === "control") return me.admin ? control(id, location.hash.split("/")[2]) : void location.replace("#dashboard");
  if (page === "welcome" || page === "profile") return profile(page === "welcome");
  dashboard();
}
const bootStart = performance.now();
let booted = false;
function unboot() {
  if (booted) return;
  booted = true;
  // keep the intro on screen for a beat so it never just flashes
  setTimeout(() => {
    $("#boot")?.classList.add("done");
    document.body.classList.remove("booting");
    setTimeout(() => $("#boot")?.remove(), 700);
    polish();
  }, Math.max(0, 650 - (performance.now() - bootStart)));
}
function start() {
  route()
    .catch((e) => {
      main.innerHTML = panel("Something went sideways", "<p>" + esc(e.message) + "</p><p>" + link("dashboard", "Back to dashboard", "link") + "</p>", "narrow");
    })
    .finally(unboot);
}
$("#menu").onclick = () => $("#menu").setAttribute("aria-expanded", document.body.classList.toggle("menu"));
/* a lime blob slides under the nav link you point at, then back to the active one */
function navBlob() {
  const blob = document.createElement("i");
  blob.className = "nav-blob";
  nav.prepend(blob);
  const links = $$("a:not(.btn):not(.soon)", nav);
  const go = (a) => {
    links.forEach((l) => l.classList.toggle("lit", l === a));
    if (!a) return blob.classList.remove("on");
    blob.style.setProperty("--x", a.offsetLeft + "px");
    blob.style.setProperty("--w", a.offsetWidth + "px");
    blob.classList.add("on");
  };
  const home = () => go($("a.active", nav));
  links.forEach((a) => (a.onpointerenter = () => go(a)));
  nav.onpointerleave = home;
  requestAnimationFrame(home);
}
/* header tucks away when you scroll down and comes back when you scroll up */
let lastY = 0;
addEventListener(
  "scroll",
  () => {
    const y = scrollY,
      h = $("header");
    h.classList.toggle("scrolled", y > 20);
    h.classList.toggle("tuck", y > 220 && y > lastY && !document.body.classList.contains("menu"));
    lastY = y;
  },
  { passive: true },
);
addEventListener("resize", () => requestAnimationFrame(() => $(".nav-blob") && nav.onpointerleave?.()));
window.onhashchange = start;
start();


/* ---------- announcement banner (set from the control room) ---------- */
const when = (iso) =>
  new Date(iso).toLocaleString([], { weekday: "short", day: "numeric", month: "long", year: "numeric", hour: "numeric", minute: "2-digit" });
function banner() {
  let el = $("#announce");
  const a = info.announcement;
  if (!a?.text) return el?.remove();
  if (!el) {
    el = document.createElement("div");
    el.id = "announce";
    el.setAttribute("role", "status");
    el.innerHTML = '<span class="ico"></span><p></p><button type="button" class="ghost" aria-label="Hide announcement">✕</button>';
    main.before(el);
  }
  const seen = "byof-hide-" + a.text.length + a.text.slice(0, 20);
  try {
    if (sessionStorage.getItem(seen)) return el.remove();
  } catch {}
  el.className = "tone-" + a.tone;
  $(".ico", el).textContent = { info: "📣", hype: "🎉", warn: "⚠️" }[a.tone] || "📣";
  $("p", el).textContent = a.text;
  $("button", el).onclick = () => {
    try {
      sessionStorage.setItem(seen, 1);
    } catch {}
    el.classList.add("bye");
    setTimeout(() => el.remove(), 300);
  };
}

/* ---------- organiser control room ---------- */
const toLocalInput = (iso) => {
  const d = new Date(iso);
  return new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
};
async function control(tab = "site", arg) {
  if (tab === "edit") return controlEdit(arg);
  const d = await api("control");
  const tabs = { site: "🎛️ Site", board: "📡 Live scoreboard", challenges: "🚩 Challenges", people: "🧑‍💻 Creators" };
  const boardState = d.open ? "live" : d.cfg.board === "locked" ? "locked" : "scheduled";
  main.innerHTML =
    '<div class="row"><div><span class="stamp">Mission control 🎛️</span><h2>Control room</h2></div><span class="state s-' + boardState + '"><i></i>Board ' + boardState + "</span></div>" +
    cards([
      [d.people.length, "🧑‍💻 Creators"],
      [d.list.filter((c) => counted.includes(c.status)).length, "🚀 In play"],
      [d.list.filter((c) => c.status === "Submitted").length, "👀 Awaiting review"],
      [d.list.filter((c) => ["Approved", "Selected"].includes(c.status)).length, "🏆 Approved"],
      [d.list.filter((c) => c.status === "draft").length, "📝 Drafts"],
    ]) +
    '<div class="chips tabs">' +
    Object.entries(tabs).map(([k, v]) => '<a class="chip' + (k === tab ? " on" : "") + '" href="#control/' + k + '">' + v + "</a>").join("") +
    '</div><div id="pane"></div>';
  const pane = $("#pane");
  const set = async (key, value, msg) => {
    await api("setting", { key, value });
    notify(msg, "ok");
    route();
  };
  if (tab === "site") {
    const a = d.cfg.announcement;
    pane.innerHTML =
      '<div class="two">' +
      panel(
        "Leaderboard",
        '<p>Choose when creators can see the scoreboard.</p><div class="seg" id="mode">' +
          [["auto", "⏰ Scheduled"], ["live", "🔴 Live now"], ["locked", "🔒 Locked"]]
            .map(([k, l]) => '<button type="button" data-v="' + k + '" class="' + (d.cfg.board === k ? "on" : "") + '">' + l + "</button>")
            .join("") +
          '</div><form id="opensForm"><label>Scheduled opening (your local time)<input type="datetime-local" name="opens" required value="' + toLocalInput(d.cfg.opens) + '"></label><small>Currently ' + esc(when(d.cfg.opens)) + ". Used when the mode is Scheduled.</small>" +
          '<div class="actions"><button>Save opening time</button></div></form>',
      ) +
      panel(
        "Submissions",
        '<p>When closed, creators can still edit drafts but can’t start or submit new challenges. Organisers are never blocked.</p><label class="switch"><input type="checkbox" id="subs"' + (d.cfg.submissions ? " checked" : "") + '><span></span><b>' + (d.cfg.submissions ? "Open for submissions" : "Closed") + "</b></label>",
      ) +
      panel(
        "Announcement banner",
        '<form id="annForm"><label>Message (shown at the top of every page)<textarea name="text" maxlength="280" placeholder="e.g. Submissions close Friday 6 PM. Get cooking! 🍳">' + esc(a.text) + '</textarea></label><div class="chips" id="tone">' +
          [["info", "📣 Info"], ["hype", "🎉 Hype"], ["warn", "⚠️ Warning"]].map(([k, l]) => '<button type="button" class="chip' + (a.tone === k ? " on" : "") + '" data-t="' + k + '">' + l + "</button>").join("") +
          '</div><label class="switch"><input type="checkbox" name="on"' + (a.on ? " checked" : "") + '><span></span><b>Show the banner</b></label><div class="actions"><button>Save announcement</button></div></form>',
      ) +
      panel(
        "Shortcuts",
        "<p>" + btn("admin", "📋 Review desk") + "</p><p>" + link("control/board", "Watch the live scoreboard →", "link") + "</p><p>" + link("control/challenges", "Edit any challenge →", "link") + "</p><p>" + link("control/people", "Manage organisers →", "link") + "</p>",
      ) +
      "</div>";
    $("#mode").onclick = handle(async (e) => {
      const b = e.target.closest("[data-v]");
      if (!b || b.classList.contains("on")) return;
      if (b.dataset.v === "live" && !(await ask("Open the leaderboard for everyone right now?", { yes: "Go live 🔴", icon: "📡" }))) return;
      await set("board", b.dataset.v, { auto: "Leaderboard follows the schedule.", live: "Leaderboard is LIVE.", locked: "Leaderboard locked." }[b.dataset.v]);
      if (b.dataset.v === "live") confetti(160);
    });
    $("#opensForm").onsubmit = handle(async () => set("opens", new Date($("#opensForm").elements.opens.value).toISOString(), "Opening time saved."));
    $("#subs").onchange = handle(async (e) => set("submissions", e.target.checked, e.target.checked ? "Submissions are open." : "Submissions closed."));
    let tone = a.tone;
    $("#tone").onclick = (e) => {
      const b = e.target.closest("[data-t]");
      if (!b) return;
      tone = b.dataset.t;
      $$("#tone .chip").forEach((x) => x.classList.toggle("on", x === b));
    };
    $("#annForm").onsubmit = handle(async () => {
      const f = $("#annForm");
      await set("announcement", { text: f.elements.text.value, on: f.elements.on.checked, tone }, "Announcement saved.");
    });
  }
  if (tab === "board") {
    let last = {};
    const draw = (rows) => {
      $("#live").innerHTML =
        '<div class="rank head"><small>#</small><small>Creator</small><small>Sent</small><small>OK’d</small><small>Cats.</small><small></small></div>' +
        (rows.length
          ? rows
              .map((u, i) => {
                const moved = last[u.id] && last[u.id] !== JSON.stringify([i, u.total, u.approved, u.variety]) ? " moved" : "";
                return '<div class="rank item ctl' + (u.hidden ? " ghosted" : "") + moved + '"><b>' + (i + 1) + "</b><div>" + pic(u) + " " + esc(u.name) + (u.hidden ? ' <span class="tag">Hidden</span>' : "") + "</div><b>" + u.total + "</b><b>" + u.approved + "</b><b>" + u.variety + '</b><button type="button" class="ghost" data-hide="' + u.id + '" data-h="' + (u.hidden ? "" : "1") + '">' + (u.hidden ? "👁 Show" : "🙈 Hide") + "</button></div>";
              })
              .join("")
          : "<p>No eligible submissions yet.</p>");
      last = Object.fromEntries(rows.map((u, i) => [u.id, JSON.stringify([i, u.total, u.approved, u.variety])]));
      $("#stamp").textContent = "Updated " + new Date().toLocaleTimeString();
    };
    pane.innerHTML =
      '<div class="row"><h3>Live scoreboard</h3><span class="state s-live"><i></i><span id="stamp"></span></span></div><p>Updates every 8 seconds. This is what creators see' + (d.open ? "" : " once it opens (it’s not public yet)") + ". Hidden creators don’t appear publicly.</p>" +
      '<div class="actions">' + (d.open ? action("lock", "🔒 Lock it", "alt") : action("golive", "🔴 Go live now")) + "</div><div id=\"live\"></div>";
    draw(d.board);
    clock = setInterval(async () => {
      try {
        draw((await api("control")).board);
      } catch {}
    }, 8000);
    $("#live").onclick = handle(async (e) => {
      const b = e.target.closest("[data-hide]");
      if (!b) return;
      await api("hide", { user: b.dataset.hide, hidden: !!b.dataset.h });
      draw((await api("control")).board);
    });
    if ($("#golive"))
      click("golive", async () => {
        if (!(await ask("Open the leaderboard for everyone right now?", { yes: "Go live 🔴", icon: "📡" }))) return;
        await set("board", "live", "Leaderboard is LIVE.");
        confetti(160);
      });
    if ($("#lock")) click("lock", async () => set("board", "locked", "Leaderboard locked."));
  }
  if (tab === "challenges") {
    let status = "All";
    const groups = ["All", ...allStatuses.filter((x) => d.list.some((c) => c.status === x))];
    pane.innerHTML =
      '<div class="toolbar"><input id="cq" type="search" class="search" placeholder="Search title, creator, category…"></div><div class="chips" id="cst">' +
      groups.map((g) => '<button type="button" class="chip' + (g === "All" ? " on" : "") + '" data-s="' + esc(g) + '">' + esc(g === "draft" ? "Draft" : g) + " <i>" + (g === "All" ? d.list.length : d.list.filter((c) => c.status === g).length) + "</i></button>").join("") +
      '</div><div id="clist" class="table"></div>';
    const render = () => {
      const q = $("#cq").value.toLowerCase();
      const rows = d.list.filter((c) => (status === "All" || c.status === status) && [c.title, c.creator, c.category, c.status].join(" ").toLowerCase().includes(q));
      $("#clist").innerHTML = rows.length
        ? rows
            .map(
              (c) =>
                '<div class="tr ctl"><b>' + esc(c.title || "Untitled") + "</b><span>" + esc(c.creator || "?") + "</span><span>" + esc(c.category || "—") + (c.level ? " · " + esc(c.level) : "") +
                '</span><select data-st="' + c.id + '" data-rev="' + c.revision + '" aria-label="Status">' + allStatuses.map((x) => "<option" + (x === c.status ? " selected" : "") + ' value="' + esc(x) + '">' + esc(x === "draft" ? "Draft" : x) + "</option>").join("") +
                '</select><span class="acts">' + link("control/edit/" + c.id, "✏️ Edit", "ghost btnlike") + '<button type="button" class="ghost danger" data-del="' + c.id + '" data-t="' + esc(c.title || "Untitled") + '">🗑️</button></span></div>',
            )
            .join("")
        : "<p>No challenges match.</p>";
      stagger($$("#clist .tr"), 25);
    };
    $("#cst").onclick = (e) => {
      const b = e.target.closest("[data-s]");
      if (!b) return;
      status = b.dataset.s;
      $$("#cst .chip").forEach((x) => x.classList.toggle("on", x === b));
      render();
    };
    $("#cq").oninput = render;
    $("#clist").onchange = handle(async (e) => {
      const sel = e.target.closest("[data-st]");
      if (!sel) return;
      const { revision } = await api("force", { id: sel.dataset.st, revision: Number(sel.dataset.rev), status: sel.value });
      sel.dataset.rev = revision;
      d.list.find((c) => c.id === sel.dataset.st).status = sel.value;
      if (["Approved", "Selected"].includes(sel.value)) stamp(sel.value + "!", "Status changed by an organiser.");
      else notify("Status set to " + sel.value + ".", "ok");
    });
    $("#clist").onclick = handle(async (e) => {
      const b = e.target.closest("[data-del]");
      if (!b) return;
      if (!(await ask("Delete “" + b.dataset.t + "” for good? Its history and attachment records go too. This can’t be undone.", { yes: "Delete forever", danger: true, icon: "🗑️" }))) return;
      await api("purge", { id: b.dataset.del, confirm: b.dataset.del });
      d.list = d.list.filter((c) => c.id !== b.dataset.del);
      notify("Challenge deleted.", "ok");
      render();
    });
    render();
  }
  if (tab === "people") {
    const roots = new Set(d.root);
    pane.innerHTML =
      '<p>Organisers can review, edit and control everything here. Root organisers come from the <code>ADMIN_IDS</code> setting in Vercel and can’t be removed from this page.</p><input id="pq" type="search" class="search" placeholder="Search creators"><div id="plist"></div>';
    const render = () => {
      const q = $("#pq").value.toLowerCase();
      $("#plist").innerHTML = d.people
        .filter((u) => [u.realname, u.alias, u.deakin, u.personal].join(" ").toLowerCase().includes(q))
        .map((u) => {
          const isRoot = roots.has(u.id),
            isAdmin = isRoot || d.cfg.admins.includes(u.id),
            hidden = d.cfg.hidden.includes(u.id);
          return (
            '<div class="person">' + pic(u) + '<div><b>' + esc(u.realname) + "</b>" + (u.alias ? " / " + esc(u.alias) : "") +
            (isRoot ? ' <span class="tag s-selected">Root organiser</span>' : isAdmin ? ' <span class="tag s-approved">Organiser</span>' : "") +
            (hidden ? ' <span class="tag">Hidden from board</span>' : "") +
            "<br><small>" + esc(u.deakin) + " · " + esc(u.personal) + " · " + u.entries + " entries · " + u.sessions + " active session" + (u.sessions === 1 ? "" : "s") + '</small></div><div class="acts">' +
            (isRoot ? "" : '<button type="button" class="ghost" data-role="' + u.id + '" data-v="' + (isAdmin ? "" : "1") + '">' + (isAdmin ? "Remove organiser" : "⭐ Make organiser") + "</button>") +
            '<button type="button" class="ghost" data-hide="' + u.id + '" data-v="' + (hidden ? "" : "1") + '">' + (hidden ? "Show on board" : "Hide from board") + "</button>" +
            (u.id === me.user.id ? "" : '<button type="button" class="ghost danger" data-kick="' + u.id + '">Sign out</button>') +
            "</div></div>"
          );
        })
        .join("");
    };
    $("#pq").oninput = render;
    $("#plist").onclick = handle(async (e) => {
      const b = e.target.closest("[data-role],[data-hide],[data-kick]");
      if (!b) return;
      if (b.dataset.role) {
        const on = !!b.dataset.v;
        if (!(await ask(on ? "Give this creator full organiser access?" : "Remove organiser access?", { yes: on ? "Make organiser" : "Remove", danger: !on, icon: on ? "⭐" : "🔻" }))) return;
        await api("role", { user: b.dataset.role, admin: on });
        d.cfg.admins = d.cfg.admins.filter((x) => x !== b.dataset.role).concat(on ? [b.dataset.role] : []);
        notify(on ? "Organiser added." : "Organiser removed.", "ok");
      } else if (b.dataset.hide) {
        await api("hide", { user: b.dataset.hide, hidden: !!b.dataset.v });
        d.cfg.hidden = d.cfg.hidden.filter((x) => x !== b.dataset.hide).concat(b.dataset.v ? [b.dataset.hide] : []);
        notify(b.dataset.v ? "Hidden from the public scoreboard." : "Shown on the scoreboard.", "ok");
      } else {
        if (!(await ask("Sign this creator out on every device?", { yes: "Sign out", danger: true, icon: "🚪" }))) return;
        await api("kick", { user: b.dataset.kick });
        d.people.find((u) => u.id === b.dataset.kick).sessions = 0;
        notify("Signed out everywhere.", "ok");
      }
      render();
    });
    render();
  }
}
async function controlEdit(id) {
  const c = await api("get", { id }),
    d = c.data || {};
  main.innerHTML =
    '<div class="crumbs">' + link("control/challenges", "← Back to challenges", "link") + "</div>" +
    panel(
      "Organiser edit ✏️",
      '<p class="muted">Changes save straight away and are logged in the challenge’s activity. Creators see the new version on their dashboard.</p><form id="fe">' +
        field("title", "Title", "text", "maxlength=120", d.title) +
        '<div class="grid">' + select("category", "Category", ["", ...categories], d.category || "") + select("level", "Difficulty", ["", ...levels], d.level || "") + "</div>" +
        '<div class="grid">' + select("status", "Status", allStatuses, c.status) + field("link", "External URL", "url", 'placeholder="https://"', d.link) + "</div>" +
        area("description", "Player description", d) +
        field("flag", "Flag", "text", "autocomplete=off spellcheck=false", d.flag) +
        area("solution", "Walkthrough", d) +
        area("hints", "Hints (one per line)", d) +
        area("setup", "Private setup notes", d) +
        area("notes", "References and organiser notes", d) +
        area("feedback", "Feedback for the creator", c, "", 4000) +
        '<div class="actions"><button>💾 Save changes</button>' + link("review/" + id, "Open in review desk →", "link") + "</div></form>",
    );
  const f = $("#fe");
  counters(f);
  f.onsubmit = handle(async () => {
    const b = formData(f);
    const { status, feedback, ...data } = b;
    const r = await api("force", { id, revision: c.revision, status, feedback, data });
    c.revision = r.revision;
    notify("Saved. Revision " + r.revision + ".", "ok");
    sparkle(f.querySelector("button"), 18);
  });
}


/* delete a challenge for good: creators delete their own, organisers any */
async function removeChallenge(id, title, organiser) {
  const ok = await ask(
    "Delete “" + (title || "Untitled") + "” for good? Its answers, history and attachments go with it. This can’t be undone.",
    { yes: "Delete forever", danger: true, icon: "🗑️" },
  );
  if (!ok) return;
  await pending;
  await api(organiser ? "purge" : "delete", { id, confirm: id });
  notify("Challenge deleted.", "ok");
  if (organiser) location.hash = "control/challenges";
  else if (location.hash === "#dashboard") route();
  else location.hash = "dashboard";
}
