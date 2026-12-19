import { scrypt, randomBytes, timingSafeEqual, createHash } from "node:crypto";
import { promisify } from "node:util";
import { PNG } from "pngjs";
export const token = () => randomBytes(32).toString("hex");
export const hash = (s) => createHash("sha256").update(s).digest("hex");
export function check(ok, message = "Invalid request", code = 400) {
  if (!ok) throw Object.assign(new Error(message), { status: code });
}
export async function password(p, salt = token()) {
  check(
    typeof p === "string" && p.length >= 10 && p.length <= 128,
    "Use 10–128 characters for your password.",
  );
  return (
    salt +
    ":" +
    (
      await promisify(scrypt)(p, salt, 64, {
        N: 131072,
        r: 8,
        p: 1,
        maxmem: 200 * 1024 * 1024,
      })
    ).toString("hex")
  );
}
export async function matches(p, value) {
  const result = await password(p, value?.split(":")[0]);
  return value && timingSafeEqual(Buffer.from(result), Buffer.from(value));
}
export function avatar(uri) {
  if (!uri) return null;
  try {
    const bytes = Buffer.from(uri.split(",")[1], "base64");
    if (
      bytes.length < 120000 &&
      bytes.readUInt32BE(16) === 128 &&
      bytes.readUInt32BE(20) === 128 &&
      bytes[28] === 0
    ) {
      const img = PNG.sync.read(bytes);
      return "data:image/png;base64," + PNG.sync.write(img).toString("base64");
    }
  } catch {}
  check(false, "Choose a different avatar image.");
}
export async function sendReset(to, secret) {
  const r = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: "Bearer " + process.env.RESEND_API_KEY,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from: process.env.MAIL_FROM,
      to: [to],
      subject: "Reset your BYOF password",
      text:
        "Use this private link within 15 minutes to reset your password. Ignore this email if you did not request it.\n" +
        process.env.APP_ORIGIN +
        "/#reset/" +
        secret,
    }),
  });
  if (!r.ok) throw Error("Mail delivery failed");
}
