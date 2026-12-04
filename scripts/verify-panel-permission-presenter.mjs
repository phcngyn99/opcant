import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const sandbox = {};
vm.createContext(sandbox);
vm.runInContext(fs.readFileSync(new URL("../panel/permission-presenter.js", import.meta.url), "utf8"), sandbox);

const calls = [];
const messages = [];
let hidden = false;
let response = { ok: true, requests: [{ id: "p1", action: "read", resources: ["file"], message: "Need access" }] };
const state = { tab: { id: 7 }, claim: { sessionId: "main" } };
const presenter = sandbox.createPanelPermissionPresenter({
  state,
  isHidden: () => hidden,
  sendToBackground: async (message) => {
    messages.push(message);
    return typeof response === "function" ? response(message) : response;
  },
  render: () => calls.push("render"),
  toast: (...args) => calls.push(["toast", ...args])
});

assert.equal(presenter.snapshot().request, null);
assert.equal(presenter.scopeChanged(), true);
await presenter.refreshPermissions();
assert.deepEqual(presenter.snapshot().request, response.requests[0]);
assert.equal(presenter.scopeChanged(), false);
assert.equal(JSON.stringify(messages[0]), JSON.stringify({ type: "panel_permissions", tabId: 7, sessionId: "main" }));
assert.deepEqual(calls, ["render"]);
await presenter.refreshPermissions();
assert.equal(calls.length, 1);

hidden = true;
await presenter.refreshPermissions();
assert.equal(messages.length, 2);
hidden = false;
state.claim.sessionId = "sub";
assert.equal(presenter.snapshot().request, null);
assert.equal(presenter.scopeChanged(), true);
response = { ok: true, requests: [{ id: "p2", action: "write" }] };
await presenter.refreshPermissions();
assert.equal(presenter.snapshot().request.id, "p2");
assert.equal(JSON.stringify(messages.at(-1)), JSON.stringify({ type: "panel_permissions", tabId: 7, sessionId: "sub" }));

response = { ok: true };
await presenter.replyToPermission("p2", "once");
assert.equal(presenter.snapshot().busy, false);
assert.equal(presenter.snapshot().request, null);
assert.ok(messages.some((message) => message.type === "panel_permission_reply" && message.requestId === "p2"));

process.stdout.write("Panel permission presenter contracts passed\n");
