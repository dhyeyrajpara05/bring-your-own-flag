import { AwsClient } from "aws4fetch";
import { issueSignedToken, presignUrl, head, get } from "@vercel/blob";
import { createHash } from "node:crypto";
const env = process.env;
// Private Vercel Blob store. Objects live at byof/<file id>/<safe filename>.
export const blobPath = (file) =>
  "byof/" + file.id + "/" + (file.filename.replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 120) || "file");
async function blob(file, method) {
  const token = env.BLOB_READ_WRITE_TOKEN,
    pathname = blobPath(file);
  if (method === "HEAD") {
    // Verify the uploaded size and SHA-256 by streaming the private object once.
    const meta = await head(pathname, { token }).catch(() => null);
    if (!meta || meta.size !== Number(file.size)) return false;
    const r = await get(pathname, { access: "private", token, useCache: false });
    if (!r || r.statusCode !== 200) return false;
    const h = createHash("sha256");
    for await (const chunk of r.stream) h.update(chunk);
    return h.digest("base64") === file.checksum;
  }
  const put = method === "PUT",
    validUntil = Date.now() + (put ? 600000 : 60000);
  const signed = await issueSignedToken({
    token,
    pathname,
    operations: [put ? "put" : "get"],
    validUntil,
    ...(put && { maximumSizeInBytes: Math.max(1, Number(file.size)) }),
  });
  const { presignedUrl } = await presignUrl(
    signed,
    put
      ? {
          operation: "put",
          access: "private",
          pathname,
          validUntil,
          maximumSizeInBytes: Math.max(1, Number(file.size)),
          allowOverwrite: false,
          addRandomSuffix: false,
          allowedContentTypes: ["application/octet-stream"],
        }
      : { operation: "get", access: "private", pathname, validUntil },
  );
  if (!put) {
    const url = new URL(presignedUrl);
    url.searchParams.set("download", "1");
    return { url: url.href, headers: {} };
  }
  return {
    url: presignedUrl,
    headers: {
      "x-api-version": "13",
      "x-vercel-blob-access": "private",
      "x-content-type": "application/octet-stream",
      "x-add-random-suffix": "0",
      "x-allow-overwrite": "0",
    },
  };
}
export async function object(file, method) {
  if (env.BLOB_READ_WRITE_TOKEN) return blob(file, method);
  const {
    S3_BUCKET,
    S3_REGION: region,
    S3_ACCESS_KEY: accessKeyId,
    S3_SECRET_KEY: secretAccessKey,
  } = env;
  if (!S3_BUCKET || !region || !accessKeyId || !secretAccessKey)
    throw Error("Storage not configured");
  const aws = new AwsClient({
    service: "s3",
    region,
    accessKeyId,
    secretAccessKey,
  });
  const url = new URL(
    "https://" + S3_BUCKET + ".s3." + region + ".amazonaws.com/byof/" + file.id,
  );
  if (method === "HEAD") {
    const r = await aws.fetch(url, {
      method,
      headers: { "x-amz-checksum-mode": "ENABLED" },
    });
    return (
      r.ok &&
      r.headers.get("content-length") === String(file.size) &&
      r.headers.get("x-amz-checksum-sha256") === file.checksum
    );
  }
  url.searchParams.set("X-Amz-Expires", method === "GET" ? "60" : "600");
  const headers = {};
  if (method === "GET") {
    url.searchParams.set(
      "response-content-disposition",
      'attachment; filename="' +
        file.filename.replace(/[^a-zA-Z0-9._ -]/g, "_") +
        '"',
    );
    url.searchParams.set("response-content-type", "application/octet-stream");
  } else
    Object.assign(headers, {
      "Content-Type": "application/octet-stream",
      "Content-Disposition": "attachment",
      "Content-Length": String(file.size),
      "If-None-Match": "*",
      "x-amz-checksum-sha256": file.checksum,
    });
  const signed = await aws.sign(url, {
    method,
    headers,
    aws: { signQuery: true, allHeaders: true },
  });
  delete headers["Content-Length"];
  return { url: signed.url, headers };
}
