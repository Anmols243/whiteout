"use strict";
// Ledger storage: a local file for development, one S3 object in AWS.

const fs = require("node:fs");
const path = require("node:path");

const serialize = ledger => JSON.stringify(ledger, null, 1) + "\n";

function fileStore(file) {
  return {
    async read() {
      try {
        return JSON.parse(fs.readFileSync(file, "utf8"));
      } catch (error) {
        if (error.code === "ENOENT") return null;
        throw error;
      }
    },
    async write(ledger) {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      const temp = file + ".tmp";
      fs.writeFileSync(temp, serialize(ledger));
      fs.renameSync(temp, file);
    },
  };
}

// The default AWS SDK v3 comes from the Lambda Node.js runtime.
function s3Store(bucket, key, sdk = require("@aws-sdk/client-s3")) {
  const { S3Client, GetObjectCommand, PutObjectCommand } = sdk;
  const client = new S3Client({});
  let writeCondition;
  return {
    async read() {
      writeCondition = undefined;
      try {
        const out = await client.send(new GetObjectCommand({ Bucket: bucket, Key: key }));
        if (!out.ETag) throw new Error("S3 ledger response has no ETag");
        const ledger = JSON.parse(await out.Body.transformToString());
        writeCondition = { IfMatch: out.ETag };
        return ledger;
      } catch (error) {
        if (error.name === "NoSuchKey") {
          writeCondition = { IfNoneMatch: "*" };
          return null;
        }
        throw error;
      }
    },
    async write(ledger) {
      if (!writeCondition) throw new Error("Must read the ledger before writing");
      const condition = writeCondition;
      writeCondition = undefined;
      await client.send(new PutObjectCommand({
        Bucket: bucket, Key: key, Body: serialize(ledger), ...condition,
        ContentType: "application/json", CacheControl: "no-cache, max-age=0",
      }));
    },
  };
}

module.exports = { fileStore, s3Store, serialize };
