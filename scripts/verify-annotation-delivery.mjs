import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const scope = {};
vm.createContext(scope);
vm.runInContext(fs.readFileSync(new URL("../background/annotation-delivery.js", import.meta.url), "utf8"), scope);

const sent = [];
const tracked = [];
const removed = [];
const service = scope.createAnnotationDeliveryService({
  postJson: async (url, path, body) => sent.push({ url, path, body }),
  buildClaimBody: (tabId, sessionId) => ({ tabId, sessionId }),
  rememberSession: (tabId, sessionId) => tracked.push([tabId, sessionId]),
  removeQueued: async (queue, id) => removed.push([queue, id])
});

const entries = [
  { id: "a", comment: "one", page: { url: "x" }, element: { tag: "button" }, viewport: {}, screenshot: "data", attachment: "image" },
  { id: "b", comment: "two" }
];
const result = await service.deliver({ id: 7 }, { baseUrl: "http://local", sessionId: "main" }, "scope", "sub", entries);
assert.equal(result.sent, 2);
assert.equal(result.failure, null);
assert.deepEqual(sent.map((item) => item.body.sessionId), ["sub", "sub"]);
assert.equal(sent[0].body.annotation.screenshot, "data");
assert.equal(sent[0].body.annotation.attachment, "image");
assert.deepEqual(removed, [["scope", "a"], ["scope", "b"]]);
assert.deepEqual(tracked, [[7, "sub"], [7, "sub"]]);

let calls = 0;
const failing = scope.createAnnotationDeliveryService({
  postJson: async () => { calls += 1; throw new Error("offline"); },
  buildClaimBody: () => ({}),
  rememberSession() {},
  removeQueued: async () => assert.fail("failed delivery must stay queued")
});
const failed = await failing.deliver({ id: 8 }, { baseUrl: "http://local", sessionId: "s" }, "q", "s", entries);
assert.equal(calls, 1);
assert.equal(failed.sent, 0);
assert.match(failed.failure.message, /offline/);

process.stdout.write("Annotation delivery contracts passed\n");
