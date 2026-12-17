import "./cedar.js";
import * as cedar from "./cedar_wasm.js";

async function read(path, expected) {
  const response = await fetch(path, { cache: "no-store" });
  if (!response.ok) throw new Error("Missing gate asset");
  const bytes = await response.arrayBuffer();
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  const hex = Array.from(new Uint8Array(digest), n => n.toString(16).padStart(2, "0")).join("");
  if (hex !== expected) throw new Error("Gate asset mismatch");
  return bytes;
}

async function load(manifest) {
  const decode = bytes => JSON.parse(new TextDecoder().decode(bytes));
  const config = decode(await read("policy.json", manifest.policyHash));
  const model = decode(await read("model.json", manifest.modelHash));
  cedar.initSync({ module: await read("cedar_wasm_bg.wasm", config.wasmHash) });
  return WhiteoutCedar.compile(cedar, manifest, config, model);
}

let runtime;
self.onmessage = async ({ data, ports: [reply] }) => {
  try {
    runtime ??= load(data.manifest);
    const evaluate = await runtime;
    reply.postMessage(evaluate(data.contexts, data.minimum));
  } catch {
    reply.postMessage(null);
  } finally {
    reply.close();
  }
};
