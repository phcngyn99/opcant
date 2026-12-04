import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const scope = {};
vm.createContext(scope);
vm.runInContext(fs.readFileSync(new URL("../background/message-listener.js", import.meta.url), "utf8"), scope);
scope.createTestError = vm.runInContext("message => new Error(message)", scope);

const events = [];
const plain = (value) => JSON.parse(JSON.stringify(value));
const senderTab = { id: 12, url: "https://page.test" };
const chromeApi = {
  runtime: { getURL: () => "chrome-extension://test/" },
  tabs: { get: async (id) => id === 22 ? { id, url: "https://explicit.test" } : null }
};
const handler = scope.createRuntimeMessageHandler({
  chromeApi,
  getActiveTab: async () => ({ id: 33, url: "https://active.test" }),
  dispatch: async (message, tab, sender) => {
    events.push(["dispatch", message.type, tab.id, sender]);
    if (message.fail) throw scope.createTestError("expected failure");
    return { ok: true };
  },
  showAnnotationError: async (...args) => events.push(["show-error", ...args]),
  warn: (...args) => events.push(["warn", ...args])
});

assert.deepEqual(plain(await handler({ type: "panel_submit_annotation", tabId: 22 }, { tab: senderTab })), { ok: true });
assert.equal(events.at(-1)[2], 12, "page submit uses its sender tab before message tabId");
assert.deepEqual(plain(await handler({ type: "other", tabId: 22 }, {})), { ok: true });
assert.equal(events.at(-1)[2], 22, "explicit tab ID resolves through tabs API");
assert.deepEqual(plain(await handler({ type: "other" }, {})), { ok: true });
assert.equal(events.at(-1)[2], 33, "missing sender and tab ID use the active tab");
assert.deepEqual(plain(await handler({ type: "other", fail: true }, { tab: senderTab })), { ok: false, error: "expected failure" });
assert.deepEqual(events.at(-1), ["show-error", 12, "expected failure"]);
const beforePageFailure = events.length;
assert.deepEqual(plain(await handler({ type: "panel_submit_annotation", fail: true }, { tab: senderTab })), { ok: false, error: "expected failure" });
assert.equal(events.length, beforePageFailure + 1, "page submit errors do not trigger page UI feedback");
assert.deepEqual(plain(await handler({ type: "connect_tab_to_session", session: { id: "session" }, fail: true }, { tab: senderTab })), { ok: false, error: "expected failure" });
assert.equal(events.at(-2)[0], "warn");
assert.equal(events.at(-1)[0], "show-error");

const replies = [];
const listener = scope.createRuntimeMessageListener({
  isSupportedMessage: (message) => message?.type === "known",
  handleMessage: async () => ({ ok: true }),
  broadcastTypes: new Set(["known"]),
  broadcast: () => events.push(["broadcast"])
});
assert.equal(listener({ type: "unknown" }, {}, () => {}), false);
assert.equal(listener({ type: "known" }, {}, (value) => replies.push(value)), true);
await new Promise((resolve) => setImmediate(resolve));
assert.deepEqual(replies, [{ ok: true }]);
assert.equal(events.at(-1)[0], "broadcast");

process.stdout.write("Runtime message listener contracts passed\n");
