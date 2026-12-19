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
