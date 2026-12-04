import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const context = {};
vm.createContext(context);
const lifecycleModule = new URL("../background/tab-lifecycle.js", import.meta.url);
vm.runInContext(fs.existsSync(lifecycleModule) ? fs.readFileSync(lifecycleModule, "utf8") : "", context);
assert.equal(typeof context.createTabLifecycle, "function");

const events = Object.fromEntries(["onRemoved", "onUpdated", "onActivated"].map((name) => [name, { listeners: [], addListener(listener) { this.listeners.push(listener); } }]));
const calls = [];
const claims = new Map([[1, { origin: "https://a.test/*" }]]);
const selectionSessions = new Map([[1, { active: true }]]);
const monitor = { stop() { calls.push("stop"); } };
const tab = { id: 1, url: "https://b.test/page" };
const lifecycle = context.createTabLifecycle({
  chromeApi: { tabs: { ...events, async get() { return tab; } } },
  claims: {
    async restore() {},
    get(id) { return claims.get(id); },
    set(id, value) { claims.set(id, value); },
    delete(id) { calls.push(["delete", id]); return claims.delete(id); },
    entries() { return claims.entries(); },
    size() { return claims.size; }
  },
  selectionSessions,
  monitor,
  sidePanelSupported: false,
  toOriginPattern: (url) => new URL(url).origin + "/*",
  disconnectTab: async ({ id }) => calls.push(["disconnect", id]),
  removeConnectionOverlay: (id) => calls.push(["remove-overlay", id]),
  injectConnectionOverlay: (id) => calls.push(["inject-overlay", id]),
  broadcastPanelChanged: () => calls.push("broadcast"),
  queues: { restore: async () => calls.push("restore-queues") },
  sweepOrphanQueuedScreenshots: async () => calls.push("sweep")
});

lifecycle.register();
assert.equal(events.onRemoved.listeners.length, 1);
events.onRemoved.listeners[0](1);
assert.equal(selectionSessions.has(1), false);
assert.equal(claims.has(1), false);
assert.ok(calls.includes("stop"));

claims.set(2, { origin: "https://a.test/*" });
events.onUpdated.listeners[0](2, { status: "complete" }, { id: 2, url: "https://b.test/page" });
assert.ok(calls.some((call) => Array.isArray(call) && call[0] === "disconnect" && call[1] === 2));

events.onActivated.listeners[0]({ tabId: 2 });
assert.ok(calls.some((call) => Array.isArray(call) && call[0] === "inject-overlay" && call[1] === 2));
await lifecycle.restore();
assert.ok(calls.includes("restore-queues"));
assert.equal(claims.has(2), false);
console.log("Tab lifecycle contracts passed");
