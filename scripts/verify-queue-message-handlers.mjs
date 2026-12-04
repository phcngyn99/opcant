import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const scope = {};
vm.createContext(scope);
vm.runInContext(fs.readFileSync(new URL("../background/queue-message-handlers.js", import.meta.url), "utf8"), scope);
const calls = [];
const queues = {
  update: async (...args) => calls.push(["update", ...args]),
  list: () => [{ id: "a", hasScreenshot: true }],
  withScreenshots: async (_scope, entries) => entries,
  listHistory: () => [],
  removeHistoryAttempt: async () => true,
  clearHistory: async (_scope, options) => options.doneOnly,
  remove: async (...args) => calls.push(["remove", ...args]),
  clear: async (_scope, options) => options.todoOnly
};
const handlers = scope.createQueueMessageHandlers({
  queues,
  replay: { load: async () => "data:image/png;base64,x" },
  scopeForTab: (tabId) => `scope-${tabId}`,
  summarize: (entry) => entry,
  recrop: async () => ({ ok: true, recropped: true }),
  resend: async (...args) => args,
  send: async (_tab, options) => options,
  showOverlay: async (...args) => calls.push(["overlay", ...args])
});

assert.deepEqual(JSON.parse(JSON.stringify(await handlers.update_queue({ id: "a", comment: "edit" }, { id: 3 }))), { ok: true, updated: 1 });
assert.deepEqual(JSON.parse(JSON.stringify(calls[0])), ["update", "scope-3", "a", { comment: "edit" }]);
assert.deepEqual(JSON.parse(JSON.stringify(await handlers.send_queued_annotations({}, { id: 3 }, { tab: {} }))), { pageToast: true });
assert.equal((await handlers.get_queue_for_copy({}, { id: 3 })).screenshotsRetained, 1);
await assert.rejects(handlers.update_queue({ id: "" }, { id: 3 }), /id is required/);
await assert.rejects(handlers.update_queue({ id: "a" }, {}), /No active tab found/);

process.stdout.write("Queue message handler contracts passed\n");
