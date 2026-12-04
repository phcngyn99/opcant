import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { createHttpHandler } from "../plugin/v2/http-handler.js";

const sessions = new Map([["main", { id: "main", title: "Main", updatedAt: 2 }]]);
const claims = new Map();
const activities = new Map([
  ["main", { sessionId: "main", state: "working", updatedAt: "2026-11-28T00:00:00Z", executionId: 3 }],
  ["sub", { sessionId: "sub", state: "queued", updatedAt: "2026-11-28T00:00:01Z", executionId: 8 }]
]);
const streams = new Map();
const events = [];
let extensionVersion = null;
let submitted = null;
let revalidated = 0;
const handler = createHttpHandler({
  host: "127.0.0.1",
  getPort: () => 39240,
  bodyLimit: 1000,
  status: () => ({ app: "test" }),
  sessions,
  claims,
  activities,
  activityStreams: streams,
  activityInstanceId: "instance",
  getActiveSessionID: () => "main",
  getExtensionVersion: () => extensionVersion,
  setExtensionVersion: (value) => { extensionVersion = value; },
  revalidateSessions: async () => { revalidated++; },
  refreshSession: async (id) => sessions.get(id) || null,
  activityFor: (id) => activities.get(id) || null,
  listClaims: () => [...claims.entries()].map(([tabId, claim]) => ({ tabId, ...claim })),
  submitAnnotation: async (id, annotation) => { submitted = { id, annotation }; },
  ensureTargetSession: async () => "sub-new",
  permissionService: {
    list: async () => [{ id: "permission", action: "write", resources: [], message: "Allow?" }],
    reply: async (input) => events.push(["permission", input])
  },
  removeSession: async ({ sessionID }) => sessions.delete(sessionID),
  forget: (id) => sessions.delete(id),
  persistSessions: async () => {},
  log: async (message) => events.push(["log", message])
});

async function request(method, path, options = {}) {
  const req = new EventEmitter();
  req.method = method;
  req.url = path;
  req.headers = {
    host: options.host || "127.0.0.1:39240",
    ...(options.origin === undefined ? {} : { origin: options.origin }),
    ...(options.contentType ? { "content-type": options.contentType } : {})
  };
  req.resume = () => {};
  const res = new EventEmitter();
  res.headers = {};
  res.setHeader = (name, value) => { res.headers[name] = value; };
  res.writeHead = (status, headers) => { res.statusCode = status; Object.assign(res.headers, headers); };
  res.write = (text) => { res.body = (res.body || "") + text; return true; };
  res.end = (text = "") => { res.body = text; res.ended = true; };
  const pending = handler(req, res);
  if (options.body !== undefined) {
    req.emit("data", Buffer.from(options.body));
    req.emit("end");
  }
  await pending;
  return res;
}

let res = await request("GET", "/status", { origin: "chrome-extension://abc" });
assert.equal(res.statusCode, 200);
assert.equal(JSON.parse(res.body).app, "test");
assert.equal(res.headers["Access-Control-Allow-Origin"], "chrome-extension://abc");
res = await request("GET", "/status", { origin: "https://evil.example" });
assert.equal(res.statusCode, 403);
res = await request("GET", "/status", { host: "127.0.0.1:39241" });
assert.equal(res.statusCode, 403);
res = await request("POST", "/claim", { contentType: "text/plain" });
assert.equal(res.statusCode, 415);

res = await request("POST", "/claim", {
  origin: "chrome-extension://abc",
  contentType: "application/json",
  body: JSON.stringify({ tabId: 4, sessionId: "main", extensionVersion: "1.17.36", trackedSessionIds: ["sub"] })
});
assert.equal(res.statusCode, 200);
assert.deepEqual(claims.get(4).trackedSessionIds, ["sub"]);
assert.equal(extensionVersion, "1.17.36");

res = await request("GET", "/activity?tabId=4", { origin: "chrome-extension://abc" });
const activity = JSON.parse(res.body);
assert.equal(activity.sessionId, "main");
assert.equal(activity.activity.sessionId, "main");
assert.deepEqual(activity.activities.map((item) => item.sessionId), ["main", "sub"]);
assert.equal(activity.activities[0].executionId, 3);

res = await request("GET", "/activity?sessionId=not-started");
const baseline = JSON.parse(res.body);
assert.equal(baseline.activity, null);
assert.equal(baseline.activityInstanceId, "instance");
assert.equal(baseline.executionId, 0);

res = await request("POST", "/annotation", {
  origin: "chrome-extension://abc",
  contentType: "application/json",
  body: JSON.stringify({ tabId: 4, sessionId: "sub", annotation: { comment: "next" } })
});
assert.equal(res.statusCode, 200);
assert.equal(submitted.id, "sub");
assert.deepEqual(claims.get(4).trackedSessionIds, ["sub"]);

res = await request("OPTIONS", "/anything", { origin: "chrome-extension://abc" });
assert.equal(res.statusCode, 200);
assert.equal(res.headers["Access-Control-Allow-Origin"], "chrome-extension://abc");

res = await request("GET", "/sessions");
assert.equal(res.statusCode, 200);
assert.deepEqual(JSON.parse(res.body).sessions.map((item) => item.id), ["main"]);
assert.equal(revalidated, 1);

res = await request("GET", "/activity/events?tabId=4&sessionId=main", { origin: "chrome-extension://abc" });
assert.equal(res.statusCode, 200);
assert.equal(res.headers["Content-Type"], "text/event-stream");
assert.equal(streams.get(res).sessionId, "main");
res.emit("close");
assert.equal(streams.has(res), false);
res = await request("GET", "/activity/events?tabId=4&sessionId=missing", { origin: "chrome-extension://abc" });
assert.equal(res.statusCode, 403);

res = await request("POST", "/permissions/list", {
  origin: "chrome-extension://abc",
  contentType: "application/json",
  body: JSON.stringify({ tabId: 4, sessionId: "main" })
});
assert.equal(res.statusCode, 200);
assert.deepEqual(JSON.parse(res.body).requests.map((item) => item.id), ["permission"]);

res = await request("POST", "/permissions/reply", {
  origin: "chrome-extension://abc",
  contentType: "application/json",
  body: JSON.stringify({ tabId: 4, sessionId: "main", requestId: "permission", decision: "once" })
});
assert.equal(res.statusCode, 200);
assert.deepEqual(events.find(([type]) => type === "permission")[1], {
  sessionID: "main", requestID: "permission", decision: "once"
});

res = await request("POST", "/session/ensure-target", {
  origin: "chrome-extension://abc",
  contentType: "application/json",
  body: JSON.stringify({ parentSessionId: "main", mode: "subagent" })
});
assert.equal(res.statusCode, 200);
assert.equal(JSON.parse(res.body).sessionId, "sub-new");

res = await request("POST", "/unclaim", {
  origin: "chrome-extension://abc",
  contentType: "application/json",
  body: JSON.stringify({ tabId: 4, extensionVersion: "1.17.36" })
});
assert.equal(res.statusCode, 200);
assert.equal(claims.has(4), false);
assert.equal(extensionVersion, "1.17.36");

res = await request("POST", "/session/close", {
  origin: "chrome-extension://abc",
  contentType: "application/json",
  body: JSON.stringify({ sessionId: "main" })
});
assert.equal(res.statusCode, 200);
assert.equal(sessions.has("main"), false);
res = await request("GET", "/missing");
assert.equal(res.statusCode, 404);

process.stdout.write("Plugin HTTP handler contracts passed\n");
