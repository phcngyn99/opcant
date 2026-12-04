import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const context = {};
vm.createContext(context);
const source = fs.readFileSync(new URL("../background/claims-store.js", import.meta.url), "utf8");
vm.runInContext(source, context, { filename: "background/claims-store.js" });
assert.equal(typeof context.createClaimsStore, "function");

const data = {};
const writes = [];
context.chrome = {
  storage: {
    local: {
      async get(key) { return { [key]: data[key] }; },
      async set(value) { writes.push(value); Object.assign(data, value); }
    }
  }
};
const store = context.createClaimsStore();
await store.restore();
store.set(14, { sessionId: "session-a", baseUrl: "http://127.0.0.1:39240" });
await Promise.resolve();
assert.equal(store.get(14).sessionId, "session-a");
assert.equal(writes.at(-1).opencodeChromeAnnotationClaims[0][0], 14);

data.opencodeChromeAnnotationClaims = [
  [15, { sessionId: "session-b", baseUrl: "http://127.0.0.1:39241" }],
  ["bad", { sessionId: "session-c", baseUrl: "http://127.0.0.1:39242" }],
  [16, { sessionId: "", baseUrl: "http://127.0.0.1:39243" }]
];
await store.restore();
assert.equal(store.size(), 1);
assert.equal(store.get(15).sessionId, "session-b");
assert.equal(store.get("bad"), undefined);
assert.equal(store.delete(15), true);
await Promise.resolve();
assert.equal(store.size(), 0);
assert.equal(writes.at(-1).opencodeChromeAnnotationClaims.length, 0);

const worker = fs.readFileSync(new URL("../background.js", import.meta.url), "utf8");
assert.ok(worker.indexOf("background/claims-store.js") < worker.indexOf("background/persistence.js"));
console.log("Claims store contracts passed");
