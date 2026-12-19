import {execFile} from "node:child_process";
import "./build.mjs";
import { service } from "./api/byof.js";
import { PGlite } from "@electric-sql/pglite";
import { createServer } from "node:http";
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { createHash } from "node:crypto";
import { token } from "./lib/auth.js";
const root = process.env.BYOF_LOCAL_DIR || ".local-db";
const port = Number(process.env.PORT || 3000),
  origin = "http://localhost:" + port;
mkdirSync(root + "/files", { recursive: true });
const db = new PGlite(root + "/postgres");
await db.exec(readFileSync("schema.sql", "utf8"));
const links = new Map();
const run = service(
  db,
  async (to, key) =>
    console.log("Local recovery for", to, origin + "/#reset/" + key),
  async (f, method) => {
    const path = root + "/files/" + f.id;
    if (method === "HEAD")
      return (
        existsSync(path) &&
        createHash("sha256").update(readFileSync(path)).digest("base64") ===
          f.checksum
      );
    const key = token();
    links.set(key, {
      path,
      method,
      expires: Date.now() + 600000,
      size: Number(f.size),
    });
    return { url: "/object/" + key, headers: {} };
  },
);
createServer(async (req, res) => {
  const { url, method, headers } = req;
  const json = (status, data) => {
    res.writeHead(status, {
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
    });
    res.end(JSON.stringify(data));
  };
  try {
    if (!["localhost:" + port, "127.0.0.1:" + port].includes(headers.host))
      return json(403, {});
    if (method !== "GET" && headers.origin !== "http://" + headers.host)
      return json(403, {});
    if (url === "/api/byof" && method === "POST") {
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      const b = JSON.parse(Buffer.concat(chunks));
      const sid = headers.cookie?.match(/byof=([a-f0-9]+)/)?.[1] || "";
      return json(
        200,
        await run(b.action, b, sid, "local", (s) =>
          res.setHeader(
            "Set-Cookie",
            "byof=" + s + "; HttpOnly; Path=/; SameSite=Lax",
          ),
        ),
      );
    }
    if (url.startsWith("/object/")) {
      const key = url.slice(8),
        l = links.get(key);
      if (!l || l.method !== method || Date.now() > l.expires)
        return json(403, {});
      links.delete(key);
      if (method === "PUT") {
        if (Number(headers["content-length"]) !== l.size) return json(400, {});
        const chunks = [];
        for await (const c of req) chunks.push(c);
        writeFileSync(l.path, Buffer.concat(chunks), { flag: "wx" });
        return json(200, {});
      }
      res.writeHead(200, {
        "Content-Disposition": "attachment",
        "Content-Type": "application/octet-stream",
        "X-Content-Type-Options": "nosniff",
      });
      return res.end(readFileSync(l.path));
    }
    const path = url === "/" ? "/index.html" : url;
    if (!/^\/[a-z.-]+[0-9]*$/.test(path) || !existsSync("public" + path))
      return json(404, {});
    res.setHeader(
      "Content-Type",
      {
        html: "text/html",
        svg: "image/svg+xml",
        js: "text/javascript",
        css: "text/css",
        woff2: "font/woff2",
      }[path.split(".").pop()] + "; charset=utf-8",
    );
    res.end(readFileSync("public" + path));
  } catch (e) {
    json(e.code === "23505" ? 409 : e.status || 500, {
      error:
        e.code === "23505" ? "Email or handle already registered." : e.message,
    });
  }
}).listen(port, "127.0.0.1", () => {console.log("BYOF ready at " + origin);if(process.platform==="win32" && process.env.BYOF_OPEN==="1")execFile("explorer.exe",[origin],()=>{});});
