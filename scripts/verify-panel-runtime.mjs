import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const scope = {};
vm.createContext(scope);
vm.runInContext(fs.readFileSync(new URL("../panel/runtime.js", import.meta.url), "utf8"), scope);
const calls = [];
const listeners = [];
const chromeApi = {
  windows: { getCurrent: async () => ({ id: 3 }) },
  tabs: {
    query: async (query) => { calls.push(["query", query]); return [{ id: 9 }]; },
    reload: async (...args) => calls.push(["reload", ...args]),
    onActivated: { addListener: (listener) => listeners.push(listener) }
  },
  runtime: {
    sendMessage: async (payload) => { calls.push(["message", payload]); return { ok: true }; },
    getManifest: () => ({ version: "1.2.3" }),
    onMessage: { addListener: (listener) => listeners.push(listener) }
  },
  permissions: { request: async (request) => { calls.push(["permission", request]); return true; } },
  storage: { local: {
    get: async (key) => ({ sectionsOpen: { queue: false }, key }),
    set: async (value) => calls.push(["storage", value])
  } }
};
const runtime = scope.createPanelRuntime({ chromeApi, fetchImpl: async () => ({ ok: true, json: async () => ({ version: "fallback" }) }) });

assert.equal((await runtime.currentTab()).id, 9);
await runtime.sendForCurrentTab({ type: "panel_get_state" });
assert.deepEqual(JSON.parse(JSON.stringify(calls.find(([kind]) => kind === "message")[1])), { type: "panel_get_state", tabId: 9 });
assert.equal(await runtime.requestAllSiteAccess(), true);
await runtime.reloadTab(9);
assert.equal((await runtime.getSectionPreferences()).sectionsOpen.queue, false);
await runtime.setSectionPreferences({ queue: true });
assert.equal(await runtime.getVersion(), "1.2.3");
runtime.onMessage(() => {});
runtime.onTabActivated(() => {});
assert.equal(listeners.length, 2);

process.stdout.write("Panel runtime contracts passed\n");
