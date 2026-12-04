import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const scope = {};
vm.createContext(scope);
vm.runInContext(fs.readFileSync(new URL("../background/injected-ui-client.js", import.meta.url), "utf8"), scope);

const calls = [];
const warnings = [];
const logs = [];
const replies = [];
const scripting = {
  executeScript: async (details) => {
    calls.push(details);
    return details.func ? replies.shift() || [] : [];
  }
};
const client = scope.createInjectedUiClient({
  scripting,
  sidePanelSupported: false,
  listQueue: () => [{ id: "q1", comment: "note", element: { tag: "button", selector: "#save" } }],
  getSessionLabel: () => "Chat",
  log: (...args) => logs.push(args),
  warn: (...args) => warnings.push(args)
});

await client.injectConnectionOverlay(7, true);
assert.equal(calls[0].files.join(","), "injected/dom.js,injected/legacy-overlay.js");
assert.deepEqual(JSON.parse(JSON.stringify(calls[1].args)), [[{ id: "q1", comment: "note", tag: "button", selector: "#save" }], true, "Chat"]);
await client.removeConnectionOverlay(7);
assert.equal(calls.length, 4);
await client.showAnnotationError(7, "failed");
await client.showSendToast(7, "sent");
const isolatedCalls = [];
const isolatedWorld = { __opc_legacyOverlay: {
  showError: (value) => isolatedCalls.push(["error", value]),
  showSent: (value) => isolatedCalls.push(["sent", value])
} };
vm.createContext(isolatedWorld);
isolatedWorld.globalThis = isolatedWorld;
for (const call of calls.filter((item) => item.func).slice(-2))
  vm.runInContext(`(${call.func.toString()})(...${JSON.stringify(call.args || [])})`, isolatedWorld);
assert.deepEqual(JSON.parse(JSON.stringify(isolatedCalls)), [["error", "failed"], ["sent", "sent"]]);
await client.showSessionPicker(7, Array.from({ length: 30 }, (_, id) => ({ id })), { instanceCount: 2 }, "selected");
assert.equal(calls[8].files[1], "injected/legacy-picker.js");
assert.equal(calls[9].args[0].length, 24);
assert.equal(calls[9].args[2], "selected");

const picked = { element: { tag: "button" }, comment: "review" };
replies.push([{ result: picked }]);
assert.deepEqual(JSON.parse(JSON.stringify(await client.runAnnotationPicker(7))), picked);
assert.equal(logs.at(-1)[0], "Annotation picker selected element");

const quietClient = scope.createInjectedUiClient({ scripting, sidePanelSupported: true, listQueue: () => [], getSessionLabel: () => "", log: () => {}, warn: () => {} });
const callCount = calls.length;
await quietClient.injectConnectionOverlay(7);
await quietClient.showSessionPicker(7, [], {});
assert.equal(calls.length, callCount, "native side panel skips fallback overlays");

const failing = scope.createInjectedUiClient({
  scripting: { executeScript: async () => { throw new Error("injection failed"); } },
  sidePanelSupported: false,
  listQueue: () => [],
  getSessionLabel: () => "",
  log: () => {},
  warn: (...args) => warnings.push(args)
});
await failing.injectConnectionOverlay(7);
await failing.removeConnectionOverlay(7);
assert.equal(warnings.at(-1)[0], "Failed to inject connection overlay");

process.stdout.write("Injected UI client contracts passed\n");
