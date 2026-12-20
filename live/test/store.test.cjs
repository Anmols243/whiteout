"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { s3Store } = require("../store.cjs");

function fakeS3(initial) {
  let object = initial;
  let version = 1;
  class GetObjectCommand { constructor(input) { this.input = input; } }
  class PutObjectCommand { constructor(input) { this.input = input; } }
  class S3Client {
    async send(command) {
      if (command instanceof GetObjectCommand) {
        if (object === undefined) throw Object.assign(new Error("missing"), { name: "NoSuchKey" });
        return { ETag: `"${version}"`, Body: { transformToString: async () => JSON.stringify(object) } };
      }
      const { IfMatch, IfNoneMatch, Body } = command.input;
      if ((IfMatch && IfMatch !== `"${version}"`) || (IfNoneMatch === "*" && object !== undefined)) {
        throw Object.assign(new Error("object changed"), { name: "PreconditionFailed" });
      }
      object = JSON.parse(Body);
      version++;
    }
  }
  return { S3Client, GetObjectCommand, PutObjectCommand };
}

test("an overlapping ledger writer cannot overwrite a newer S3 version", async () => {
  const sdk = fakeS3({ records: [] });
  const first = s3Store("bucket", "live/ledger.json", sdk);
  const second = s3Store("bucket", "live/ledger.json", sdk);
  assert.deepEqual(await first.read(), await second.read());
  await first.write({ records: ["one"] });
  await assert.rejects(second.write({ records: ["two"] }), { name: "PreconditionFailed" });
  assert.deepEqual(await second.read(), { records: ["one"] });
  await second.write({ records: ["one", "two"] });
  assert.deepEqual(await first.read(), { records: ["one", "two"] });
});

test("first creation and writes without a fresh read fail closed", async () => {
  const sdk = fakeS3();
  const first = s3Store("bucket", "live/ledger.json", sdk);
  const second = s3Store("bucket", "live/ledger.json", sdk);
  await assert.rejects(first.write({ records: [] }), /read the ledger before writing/);
  assert.equal(await first.read(), null);
  assert.equal(await second.read(), null);
  await first.write({ records: ["first"] });
  await assert.rejects(second.write({ records: ["second"] }), { name: "PreconditionFailed" });
  assert.deepEqual(await second.read(), { records: ["first"] });
});
