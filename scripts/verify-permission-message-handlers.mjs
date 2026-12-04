import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const scope = {};
vm.createContext(scope);
vm.runInContext(fs.readFileSync(new URL("../background/permission-message-handlers.js", import.meta.url), "utf8"), scope);
const calls = [];
const claims = new Map([[7, { sessionId: "s7", baseUrl: "http://local" }]]);
const handlers = scope.createPermissionMessageHandlers({
  getExtensionUrl: (path) => `chrome-extension://test/${path}`,
  claims,
  postJson: async (...args) => { calls.push(args); return { ok: true }; },
  fetchJson: async (...args) => { calls.push(args); return { payload: { requests: [{ id: "r1" }] } }; }
});
const sender = { url: "chrome-extension://test/sidepanel.html" };

assert.deepEqual(JSON.parse(JSON.stringify(await handlers.panel_permissions({ sessionId: "s7" }, { id: 7 }, sender))), {
  ok: true, requests: [{ id: "r1" }]
});
assert.deepEqual(JSON.parse(JSON.stringify(await handlers.panel_permission_reply({ sessionId: "s7", requestId: "r1", decision: "allow" }, { id: 7 }, sender))), { ok: true });
assert.deepEqual(JSON.parse(JSON.stringify(calls[1])), ["http://local", "/permissions/reply", { tabId: 7, sessionId: "s7", requestId: "r1", decision: "allow" }]);
await assert.rejects(handlers.panel_permissions({ sessionId: "s7" }, { id: 7 }, { url: "https://site.test" }), /Open the side panel/);
await assert.rejects(handlers.panel_permission_reply({ sessionId: "other" }, { id: 7 }, sender), /Chat is no longer connected/);

process.stdout.write("Permission message handler contracts passed\n");
