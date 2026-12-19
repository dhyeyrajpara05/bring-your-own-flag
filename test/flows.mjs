import { test, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { service } from "../api/byof.js";
import { object } from "../lib/storage.js";
const db = new PGlite();
await db.exec(readFileSync("schema.sql", "utf8"));
after(() => db.close());
let now = Date.parse("2026-12-26T18:29:59Z"),
  sid = "",
  mail;
const run = service(
  db,
  async (to, secret) => {
    mail = { to, secret };
  },
  undefined,
  () => now,
);
const call = (action, b = {}) => run(action, b, sid, "local", (s) => (sid = s));
const alice = {
  deakin: "Ada@deakin.edu.au",
  personal: "Ada@example.org",
  realname: "Ada Smith",
  alias: "BlueBird",
  password: "local-example",
};
const bob = {
  ...alice,
  deakin: "bob@deakin.edu.au",
  personal: "bob@example.org",
  alias: "RedBird",
};
test("Both emails and public handles are individually unique ignoring case", async () => {
  await call("register", alice);
  for (const [k, v] of Object.entries({
    deakin: " ada@deakin.edu.au ",
    personal: "ADA@example.org",
    alias: "bluebird",
  }))
    await assert.rejects(call("register", { ...bob, [k]: v }), {
      code: "23505",
    });
});
test("Server-side IST gate, creator privacy and review", async () => {
  const { id } = await call("new");
  await call("save", {
    id,
    revision: 1,
    submit: true,
    data: {
      title: "Hidden",
      flag: "BYOF{hi}",
      description: "prompt",
      solution: "answer",
      category: "Web",
      level: "Easy",
      tested: "on",
    },
  });
  await assert.rejects(call("leaders"), { status: 403 });
  const old = sid;
  await call("register", bob);
  await assert.rejects(call("get", { id }), { status: 403 });
  await assert.rejects(call("admin"), { status: 403 });
  process.env.ADMIN_IDS = (await call("me")).user.id;
  await call("review", {
    id,
    revision: 2,
    status: "Approved",
    feedback: "Great",
  });
  now += 1000;
  const { list } = await call("leaders");
  assert.deepEqual(list, [
    {
      name: "BlueBird",
      total: 1,
      approved: 1,
      variety: 1,
      mine: false,
      avatar: null,
    },
  ]);
  sid = old;
});
test("Personal-only recovery, one use, revokes existing sessions", async () => {
  await call("forgot", alice);
  assert.equal(mail.to, "ada@example.org");
  const reset = { secret: mail.secret, password: "new-password-here" };
  await call("reset", reset);
  await assert.rejects(call("me"), { status: 401 });
  await assert.rejects(call("reset", reset), { status: 400 });
  await call("login", { ...alice, password: reset.password });
});
test("Profile identity, password change, duplicate and history", async () => {
  await call("identity", { alias: "GreenBird" });
  assert.equal((await call("me")).user.alias, "GreenBird");
  await assert.rejects(call("identity", { alias: "x" }), { status: 400 });
  await call("identity", { alias: "" });
  assert.equal((await call("me")).user.alias, null);
  await assert.rejects(
    call("password", { current: "wrong-password!", password: "another-one-1" }),
    { status: 401 },
  );
  await call("password", {
    current: "new-password-here",
    password: "another-one-1",
  });
  await call("login", { ...alice, password: "another-one-1" });
  const [first] = (await call("me")).list;
  const { id } = await call("duplicate", { id: first.id });
  const copy = await call("get", { id });
  assert.equal(copy.status, "draft");
  assert.equal(copy.data.title, "Hidden (copy)");
  assert.equal(copy.data.tested, "");
  const { list } = await call("history", { id: first.id });
  assert.deepEqual(
    list.map((h) => h.action),
    ["Approved", "Submitted"],
  );
});
test("Upload signatures require checksums, sizes and write-once headers", async () => {
  Object.assign(process.env, {
    S3_BUCKET: "example",
    S3_ACCESS_KEY: "test",
    S3_SECRET_KEY: "example",
    S3_REGION: "ap-south-1",
  });
  const f = {
    id: "sample",
    filename: "example.html",
    size: 7,
    checksum: "test",
  };
  const signed = new URL((await object(f, "PUT")).url).searchParams;
  assert.match(
    signed.get("X-Amz-SignedHeaders"),
    /content-length;.*if-none-match;x-amz-checksum-sha256/,
  );
  const dl = new URL((await object(f, "GET")).url);
  assert.match(
    dl.searchParams.get("response-content-disposition"),
    /^attachment/,
  );
});
test("Blob object paths are scoped per file and sanitised", async () => {
  const { blobPath } = await import("../lib/storage.js");
  assert.equal(
    blobPath({ id: "abc", filename: "../evil name?.txt" }),
    "byof/abc/.._evil_name_.txt",
  );
});
test("Organiser control room: board, submissions, roles, force edit, purge", async () => {
  await call("login", bob);
  const bobId = (await call("me")).user.id;
  process.env.ADMIN_IDS = bobId;
  now = Date.parse("2026-12-01T00:00:00Z");
  assert.equal((await call("info")).open, false);
  await call("setting", { key: "board", value: "live" });
  assert.equal((await call("info")).open, true);
  await call("setting", { key: "submissions", value: false });
  await call("setting", { key: "announcement", value: { on: true, text: "Hello <b>", tone: "hype" } });
  assert.equal((await call("info")).announcement.text, "Hello <b>");
  const { people, list } = await call("control");
  const ada = people.find((p) => p.alias !== "RedBird");
  // a non-admin cannot start a challenge while submissions are closed
  await call("login", { ...alice, password: "another-one-1" });
  await assert.rejects(call("new"), { status: 403 });
  await assert.rejects(call("control"), { status: 403 });
  await call("login", bob);
  await call("role", { user: ada.id, admin: true });
  await call("login", { ...alice, password: "another-one-1" });
  assert.equal((await call("me")).admin, true);
  await call("login", bob);
  await call("role", { user: ada.id, admin: false });
  await assert.rejects(call("role", { user: bobId, admin: false }), { status: 400 });
  await call("hide", { user: ada.id, hidden: true });
  assert.equal((await call("leaders")).list.length, 0);
  const target = list.find((c) => c.status !== "draft");
  const before = await call("get", { id: target.id });
  await call("force", { id: target.id, revision: before.revision, status: "Selected", data: { title: "Renamed by organiser" } });
  const after = await call("get", { id: target.id });
  assert.equal(after.status, "Selected");
  assert.equal(after.data.title, "Renamed by organiser");
  assert.equal(after.data.flag, before.data.flag);
  await assert.rejects(call("purge", { id: target.id }), { status: 400 });
  await call("purge", { id: target.id, confirm: target.id });
  await assert.rejects(call("get", { id: target.id }), { status: 403 });
  await call("setting", { key: "submissions", value: true });
  await call("setting", { key: "board", value: "auto" });
});
test("Creators can reopen and delete their own posted challenges", async () => {
  await call("login", { ...alice, password: "another-one-1" });
  const { id } = await call("new");
  const data = { title: "Mine", flag: "BYOF{mine}", description: "p", solution: "s", category: "Web", level: "Easy", tested: "on" };
  await call("save", { id, revision: 1, submit: true, data });
  await call("login", bob);
  await call("review", { id, revision: 2, status: "Approved", feedback: "" });
  await call("login", { ...alice, password: "another-one-1" });
  await assert.rejects(call("save", { id, revision: 3, data }), { status: 403 });
  await call("reopen", { id, revision: 3 });
  assert.equal((await call("get", { id })).status, "draft");
  await call("save", { id, revision: 4, submit: true, data: { ...data, title: "Mine v2" } });
  const posted = await call("get", { id });
  assert.equal(posted.status, "Submitted");
  assert.equal(posted.data.title, "Mine v2");
  // someone else can't delete it, and selected entries are locked
  await call("login", bob);
  await assert.rejects(call("delete", { id, confirm: id }), { status: 403 });
  await call("review", { id, revision: posted.revision, status: "Selected", feedback: "" });
  await call("login", { ...alice, password: "another-one-1" });
  await assert.rejects(call("delete", { id, confirm: id }), { status: 403 });
  await assert.rejects(call("reopen", { id, revision: posted.revision + 1 }), { status: 403 });
  await call("login", bob);
  const sel = await call("get", { id });
  await call("force", { id, revision: sel.revision, status: "Approved" });
  await call("login", { ...alice, password: "another-one-1" });
  await assert.rejects(call("delete", { id }), { status: 400 });
  await call("delete", { id, confirm: id });
  await assert.rejects(call("get", { id }), { status: 403 });
});
