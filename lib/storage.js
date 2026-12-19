import { AwsClient } from "aws4fetch";
const env = process.env;
export async function object(file, method) {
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
