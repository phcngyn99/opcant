import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const scope = {};
vm.createContext(scope);
vm.runInContext(fs.readFileSync(new URL("../background/selection-message-handlers.js", import.meta.url), "utf8"), scope);
const sessions = new Map([[4, { phase: "hover" }]]);
const events = [];
const handlers = scope.createSelectionMessageHandlers({
  sessions,
  scopeForTab: (tabId) => tabId === 4 ? "session-4" : null,
  isAreaTag: (tag) => tag === "region",
  start: async (id) => events.push(["start", id]),
  exit: async (id) => events.push(["exit", id]),
  enter: async (id) => events.push(["enter", id]),
  send: async (id, command) => ({ ok: true, id, command }),
  submit: async (id, message) => events.push(["submit", id, message.comment]),
  capture: async (id) => `preview-${id}`,
  broadcast: () => events.push(["broadcast"]),
  warn: (...args) => events.push(["warn", ...args])
});

assert.deepEqual(JSON.parse(JSON.stringify(await handlers.panel_start_annotation({}, { id: 4 }))), { ok: true });
assert.deepEqual(JSON.parse(JSON.stringify(await handlers.selection_navigate({ direction: "grow" }, { id: 4 }))), { ok: true, moved: true });
assert.deepEqual(JSON.parse(JSON.stringify(await handlers.selection_pick({
  element: { tag: "button", rect: { x: 1 } }, viewport: { width: 100 }
}, { id: 4 }, { tab: { id: 4, url: "https://example.test", title: "Example" } }))), { ok: true, preview: true });
assert.equal(sessions.get(4).phase, "locked");
assert.equal(sessions.get(4).page.url, "https://example.test");
assert.equal(sessions.get(4).previewUrl, "preview-4");
assert.deepEqual(JSON.parse(JSON.stringify(await handlers.selection_cancel({}, {}, { tab: { id: 4 } }))), { ok: true });
assert.equal(sessions.has(4), false);
await assert.rejects(handlers.panel_start_annotation({}, {}), /No active tab found/);

process.stdout.write("Selection message handler contracts passed\n");
