import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const moduleUrl = new URL("../panel/activity-monitor.js", import.meta.url);
const source = fs.existsSync(moduleUrl) ? fs.readFileSync(moduleUrl, "utf8") : "";
const context = {};
vm.createContext(context);
vm.runInContext(source, context, { filename: "panel/activity-monitor.js" });
assert.equal(typeof context.createPanelActivityMonitor, "function");

class EventSourceMock {
  static CONNECTING = 0;
  static OPEN = 1;
  static CLOSED = 2;
  static instances = [];
  constructor(url) {
    this.url = url;
    this.readyState = EventSourceMock.OPEN;
    this.closed = false;
    EventSourceMock.instances.push(this);
  }
  close() {
    this.closed = true;
    this.readyState = EventSourceMock.CLOSED;
  }
}

const listeners = new Map();
const windowListeners = new Map();
const documentApi = {
  hidden: false,
  activeElement: null,
  addEventListener(type, listener) {
    if (!listeners.has(type)) listeners.set(type, new Set());
    listeners.get(type).add(listener);
  },
  removeEventListener(type, listener) {
    listeners.get(type)?.delete(listener);
  }
};
const windowApi = {
  addEventListener(type, listener) {
    if (!windowListeners.has(type)) windowListeners.set(type, new Set());
    windowListeners.get(type).add(listener);
  },
  removeEventListener(type, listener) {
    windowListeners.get(type)?.delete(listener);
  }
};
const timers = new Map();
let nextTimer = 0;
const cleared = [];
const counts = { refresh: 0, permissions: 0, visibility: 0, clock: 0, sessions: 0 };
let now = 1000;
const state = {
  tab: { id: 12 },
  claim: { baseUrl: "http://127.0.0.1:39240", sessionId: "sess /one" },
  loading: false,
  pending: false,
  activity: { state: "working" },
  queue: [],
  history: []
};
const monitor = context.createPanelActivityMonitor({
  documentApi,
  windowApi,
  locationApi: { protocol: "chrome-extension:" },
  EventSourceConstructor: EventSourceMock,
  getState: () => state,
  refreshState: async () => { counts.refresh += 1; },
  refreshPermissions: () => { counts.permissions += 1; },
  reportVisibility: () => { counts.visibility += 1; },
  updateActivityClock: () => { counts.clock += 1; },
  refreshSessions: () => { counts.sessions += 1; },
  now: () => now,
  setIntervalFn: (callback, delay) => {
    const id = ++nextTimer;
    timers.set(id, { callback, delay });
    return id;
  },
  clearIntervalFn: (id) => { cleared.push(id); timers.delete(id); }
});

monitor.start();
monitor.start();
assert.equal(listeners.get("visibilitychange").size, 1);
assert.equal(windowListeners.get("pagehide").size, 1);
assert.equal(timers.size, 4);
assert.equal(counts.visibility, 1);
assert.equal(EventSourceMock.instances.length, 1);
assert.equal(EventSourceMock.instances[0].url, "http://127.0.0.1:39240/activity/events?tabId=12&sessionId=sess%20%2Fone");

monitor.syncActivityStream();
assert.equal(EventSourceMock.instances.length, 1);
EventSourceMock.instances[0].onmessage();
await Promise.resolve();
assert.equal(counts.refresh, 1);

const pollTimer = [...timers.values()].find((timer) => timer.delay === 250);
await pollTimer.callback();
assert.equal(counts.refresh, 1);
documentApi.activeElement = { tagName: "TEXTAREA" };
monitor.pollActivity(true);
await Promise.resolve();
assert.equal(counts.refresh, 1);
documentApi.activeElement = null;

const previous = EventSourceMock.instances[0];
previous.close();
monitor.syncActivityStream();
assert.equal(EventSourceMock.instances.length, 1);
now += 10000;
monitor.syncActivityStream();
assert.equal(EventSourceMock.instances.length, 2);

const visibility = listeners.get("visibilitychange").values().next().value;
documentApi.hidden = true;
visibility();
assert.equal(counts.visibility, 2);
assert.equal(EventSourceMock.instances[1].closed, true);
documentApi.hidden = false;
visibility();
assert.equal(counts.visibility, 3);
assert.equal(counts.refresh, 2);

monitor.stop();
assert.equal(listeners.get("visibilitychange").size, 0);
assert.equal(windowListeners.get("pagehide").size, 0);
assert.equal(timers.size, 0);
assert.equal(cleared.length, 4);
assert.equal(EventSourceMock.instances[1].closed, true);
monitor.stop();
assert.equal(cleared.length, 4);

monitor.start();
windowListeners.get("pagehide").values().next().value();
assert.equal(listeners.get("visibilitychange").size, 0);
assert.equal(windowListeners.get("pagehide").size, 0);
assert.equal(timers.size, 0);
assert.equal(cleared.length, 8);
assert.equal(EventSourceMock.instances.at(-1).closed, true);

console.log("Panel activity monitor contracts passed");
