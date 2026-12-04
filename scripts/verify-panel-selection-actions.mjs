import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const scope = {};
vm.createContext(scope);
vm.runInContext(fs.readFileSync(new URL("../panel/selection-actions.js", import.meta.url), "utf8"), scope);

const state = { pending: false, selection: { phase: "locked" } };
const sent = [];
const notices = [];
let renders = 0;
let accessChecks = 0;
let currentTabId = 42;
let reply = { ok: true };
const actions = scope.createPanelSelectionActions({
  state,
  sendMessage: async (payload) => { sent.push(payload); return reply; },
  sendToBackground: async (payload) => { sent.push(payload); return reply; },
  ensureOriginAccess: async () => { accessChecks++; },
  currentTab: async () => ({ id: currentTabId }),
  render: () => { renders++; },
  toast: (...args) => notices.push(args)
});

await actions.startAnnotation();
assert.equal(accessChecks, 1);
assert.deepEqual(JSON.parse(JSON.stringify(sent.pop())), { type: "panel_start_annotation", tabId: 42 });
assert.equal(renders, 1);

reply = { ok: false, error: "blocked" };
await actions.cancelSelection();
assert.deepEqual(JSON.parse(JSON.stringify(notices.pop())), ["error", "blocked"]);
assert.equal(state.selection.phase, "locked");

reply = { ok: true };
await actions.cancelSelection();
assert.equal(state.selection, null);

state.selection = { phase: "locked" };
await actions.reselectElement();
assert.deepEqual(JSON.parse(JSON.stringify(state.selection)), { phase: "hover", element: null, viewport: null });

state.pending = true;
const beforeReselect = sent.length;
await actions.reselectElement();
assert.equal(sent.length, beforeReselect);

process.stdout.write("Panel selection action contracts passed\n");
