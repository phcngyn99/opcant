import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const scope = {};
vm.createContext(scope);
vm.runInContext(fs.readFileSync(new URL("../background/session-message-handlers.js", import.meta.url), "utf8"), scope);
const claims = new Map([[1, { sessionId: "s1" }], [2, { sessionId: "s1" }]]);
const events = [];
const handlers = scope.createSessionMessageHandlers({
  requestSessions: async () => ({ sessions: [{ id: "s1" }], context: { instanceCount: 1 } }),
  sidePanelSupported: true,
  claims,
  showPicker: async (...args) => events.push(["picker", ...args]),
  connect: async (...args) => events.push(["connect", ...args]),
  disconnect: async (tab) => { events.push(["disconnect", tab.id]); return true; },
  postJson: async (...args) => events.push(["post", ...args]),
  log: (...args) => events.push(["log", ...args])
});

assert.deepEqual(JSON.parse(JSON.stringify(await handlers.refresh_sessions({}, { id: 1 }))), {
  ok: true, sessions: [{ id: "s1" }], context: { instanceCount: 1 }
});
assert.deepEqual(JSON.parse(JSON.stringify(await handlers.disconnect_tab({}, { id: 1 }))), { ok: true, disconnected: true });
assert.deepEqual(JSON.parse(JSON.stringify(await handlers.close_session({ sessionId: "s1", baseUrl: "http://local" }, {}))), { ok: true });
assert.deepEqual(events.filter(([name]) => name === "disconnect").map(([, id]) => id), [1, 1, 2]);
await assert.rejects(handlers.close_session({}, {}), /sessionId and baseUrl are required/);

process.stdout.write("Session message handler contracts passed\n");
