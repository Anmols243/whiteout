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

function s3Store(bucket, key) {
  // The AWS SDK v3 ships with the Lambda Node.js runtime; it is not bundled.
  const { S3Client, GetObjectCommand, PutObjectCommand } = require("@aws-sdk/client-s3");
  const client = new S3Client({});
  return {
    async read() {
      try {
        const out = await client.send(new GetObjectCommand({ Bucket: bucket, Key: key }));
        return JSON.parse(await out.Body.transformToString());
      } catch (error) {
        if (error.name === "NoSuchKey") return null;
        throw error;
      }
    },
    async write(ledger) {
      await client.send(new PutObjectCommand({
        Bucket: bucket, Key: key, Body: serialize(ledger),
        ContentType: "application/json", CacheControl: "no-cache, max-age=0",
      }));
    },
  };
}

module.exports = { fileStore, s3Store, serialize };
