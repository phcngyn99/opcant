import assert from "node:assert/strict";
import { createSessionService } from "../plugin/v2/session-service.js";

const calls = [];
let stored = [
  { id: "root", title: "Root", updatedAt: 10 },
  { id: "v2-plugin:old", title: "Internal", updatedAt: 20 },
  { title: "Malformed" }
];
let activeSessionId = "missing";
const claims = new Map([[1, { sessionId: "missing" }], [2, { sessionId: "root" }]]);
const activities = new Map([["missing", { state: "working" }]]);
const parent = { id: "root", title: "Root title", location: { directory: "/project" } };
const sessionApi = {
  async get({ sessionID }) {
    calls.push(["get", sessionID]);
    if (sessionID === "missing") throw new Error("Session not found");
    if (sessionID === "root") return parent;
    if (sessionID === "forked") return { id: "forked", title: "Fork", location: { directory: "/project" } };
    if (sessionID === "child") return { id: "child", parentID: "root" };
    throw new Error(`Unexpected session ${sessionID}`);
  },
  async create(input) {
    calls.push(["create", input]);
    return { data: { sessionID: "child" } };
  },
  async fork(input) {
    calls.push(["fork", input]);
    return { id: "forked" };
  }
};
const service = createSessionService({
  storage: {
    async get(key) { assert.equal(key, "sessions"); return stored; },
    async set(key, value) { calls.push(["set", key, value]); stored = value; }
  },
  sessionApi,
  directory: "/default",
  claims,
  activities,
  maxSessions: 2,
  isSessionNotFound: (error) => /session not found/i.test(error.message),
  httpError: (status, message) => Object.assign(new Error(message), { status }),
  log: async () => {},
  getActiveSessionId: () => activeSessionId,
  clearActiveSession: () => { activeSessionId = undefined; }
});

await service.initialize();
assert.deepEqual([...service.sessions.keys()], ["root"]);
assert.equal(await service.refreshSession("missing"), null);
assert.equal(service.sessions.has("missing"), false);
assert.equal(claims.has(1), false);
assert.equal(activeSessionId, undefined);
assert.equal(activities.has("missing"), true);

service.remember({ id: "nested", parentID: "root", title: "Nested" });
assert.equal(service.sessions.has("nested"), false);
const childId = await service.ensureTargetSession("root", "subagent");
assert.equal(childId, "child");
assert.equal(service.sessions.has("child"), false);
const createCall = calls.find(([type]) => type === "create");
assert.equal(createCall[1].parentID, "root");
assert.equal(createCall[1].directory, "/project");

assert.equal(await service.ensureTargetSession("root", "fork"), "forked");
assert.equal(service.sessions.get("forked").title, "Fork");
assert.equal(calls.filter(([type]) => type === "set").length, 1);

service.remember({ id: "newer", title: "Newer", time: { updated: 2_000_000_000_000 } });
service.remember({ id: "oldest", title: "Oldest", time: { updated: 1 } });
await service.persistSessions();
assert.equal(service.sessions.size, 2);
assert.equal(service.sessions.has("newer"), true);
assert.equal(service.sessions.has("oldest"), false);
await service.waitForWrites();
assert.deepEqual(new Set(stored.map((session) => session.id)), new Set(service.sessions.keys()));

process.stdout.write("Plugin session service contracts passed\n");
