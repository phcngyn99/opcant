import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const scope = {};
vm.createContext(scope);
const pickerSource = fs.readFileSync(new URL("../sidepanel-picker.js", import.meta.url), "utf8");
vm.runInContext(pickerSource, scope);
assert.equal(typeof scope.createSessionPicker, "function");
assert.doesNotMatch(pickerSource, /plugins\/opencode-annotate-repo\/v2\/index\.js/);
assert.match(pickerSource, /plugins\/opencode-annotate-repo/);

const state = {
  fetchingSessions: false,
  fetchingSessionsStarted: false,
  sessions: null,
  sessionsContext: null,
  animateListTimer: null
};
const events = [];
let response = { ok: true, sessions: [{ id: "a" }], context: { port: 39240 } };
let timerId = 0;
const picker = scope.createSessionPicker({
  state,
  sendPanelMessage: async () => response,
  render: () => events.push("render"),
  toast: (...args) => events.push(["toast", ...args]),
  documentApi: {},
  getComputedStyleApi: () => ({ columnGap: "0" }),
  setTimeoutApi: (callback) => { timerId++; callback(); return timerId; },
  clearTimeoutApi: () => {}
});

await picker.fetchSessions();
assert.deepEqual(JSON.parse(JSON.stringify(state.sessions)), [{ id: "a" }]);
assert.deepEqual(JSON.parse(JSON.stringify(state.sessionsContext)), { port: 39240 });
assert.equal(state.fetchingSessions, false);
assert.ok(events.includes("render"));

response = { ok: false, error: "offline" };
await picker.fetchSessions();
assert.ok(events.some(([kind, ...args]) => kind === "toast" && args[1] === "offline"));

response = { ok: true, sessions: [{ id: "b" }], context: null };
state.claim = null;
await picker.fetchSessions({ quiet: true });
assert.deepEqual(JSON.parse(JSON.stringify(state.sessions)), [{ id: "b" }]);
assert.ok(events.includes("render"));

let release;
let calls = 0;
const pendingResponse = new Promise((resolve) => { release = resolve; });
const serializedPicker = scope.createSessionPicker({
  state: { ...state, fetchingSessions: false, fetchingSessionsStarted: false },
  sendPanelMessage: async () => { calls++; return pendingResponse; },
  render: () => {}, toast: () => {}, setTimeoutApi: () => 1, clearTimeoutApi: () => {}
});
const first = serializedPicker.fetchSessions();
await serializedPicker.fetchSessions();
assert.equal(calls, 1);
release({ ok: true, sessions: [], context: null });
await first;

process.stdout.write("Session picker contracts passed\n");
