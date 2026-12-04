import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const moduleUrl = new URL("../background/connection-monitor.js", import.meta.url);
const source = fs.existsSync(moduleUrl) ? fs.readFileSync(moduleUrl, "utf8") : "";
const context = {};
vm.createContext(context);
vm.runInContext(source, context, { filename: "background/connection-monitor.js" });
assert.equal(typeof context.createConnectionMonitor, "function");

function fixture(serverAvailable = true) {
  const records = {
    claims: new Map([
      [5, { baseUrl: "http://127.0.0.1:39240", sessionId: "main-5", trackedSessionIds: ["sub-5"] }],
      [6, { baseUrl: "http://127.0.0.1:39240", sessionId: "main-6", trackedSessionIds: [] }]
    ]),
    timers: new Map(),
    cleared: [],
    posts: [],
    polls: 0,
    overlays: [],
    broadcasts: 0,
    warnings: []
  };
  const claimedTabs = {
    size: () => records.claims.size,
    values: () => records.claims.values(),
    entries: () => records.claims.entries(),
    delete: (id) => records.claims.delete(id)
  };
  let timerId = 0;
  const monitor = context.createConnectionMonitor({
    claimedTabs,
    extensionVersion: "1.17.36",
    postJson: async (...args) => { records.posts.push(args); },
    checkServerStatus: async () => serverAvailable,
    pollAgentActivity: async () => { records.polls += 1; },
    removeConnectionOverlay: async (tabId) => { records.overlays.push(tabId); },
    broadcastPanelChanged: () => { records.broadcasts += 1; },
    warn: (...args) => { records.warnings.push(args); },
    setIntervalFn: (callback, delay) => {
      const id = ++timerId;
      records.timers.set(id, { callback, delay });
      return id;
    },
    clearIntervalFn: (id) => { records.cleared.push(id); records.timers.delete(id); }
  });
  return { monitor, records };
}

{
  const { monitor, records } = fixture();
  monitor.ensure();
  monitor.ensure();
  assert.equal(records.timers.size, 2);
  assert.deepEqual([...records.timers.values()].map((timer) => timer.delay), [10000, 2500]);
  await monitor.check();
  assert.equal(records.posts.length, 2);
  assert.deepEqual(records.posts[0][2].trackedSessionIds, ["sub-5"]);
  assert.equal(records.polls, 1);
  monitor.stop();
  monitor.stop();
  assert.equal(records.timers.size, 0);
  assert.equal(records.cleared.length, 2);
}

{
  const { monitor, records } = fixture(false);
  monitor.ensure();
  await monitor.check();
  assert.equal(records.posts.length, 0);
  assert.deepEqual(records.overlays, [5, 6]);
  assert.equal(records.claims.size, 0);
  assert.equal(records.broadcasts, 1);
  assert.equal(records.warnings.length, 1);
  assert.equal(records.timers.size, 0);
  assert.equal(records.cleared.length, 2);
}

{
  const { monitor, records } = fixture();
  monitor.ensure();
  records.claims.clear();
  await monitor.check();
  assert.equal(records.timers.size, 0);
  assert.equal(records.cleared.length, 2);
}

const background = fs.readFileSync(new URL("../background.js", import.meta.url), "utf8");
assert.match(background, /importScripts\([^)]*background\/connection-monitor\.js/);
assert.match(background, /var monitor = createConnectionMonitor\(/);

console.log("Connection monitor contracts passed");
