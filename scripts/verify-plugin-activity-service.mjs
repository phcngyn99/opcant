import assert from "node:assert/strict";
import { createActivityService } from "../plugin/v2/activity-service.js";

let time = 0;
const activities = new Map();
const claims = new Map([[1, { sessionId: "main", trackedSessionIds: ["sub"] }]]);
const mainWrites = [];
const staleWrites = [];
const mainStream = { write: (data) => (mainWrites.push(data), true), end: () => mainWrites.push("end") };
const staleStream = { write: (data) => (staleWrites.push(data), true), end: () => staleWrites.push("end") };
const activityStreams = new Map([
  [mainStream, { tabId: 1, sessionId: "main" }],
  [staleStream, { tabId: 2, sessionId: "other" }]
]);
const service = createActivityService({
  activities,
  activityStreams,
  claims,
  instanceId: "instance",
  now: () => new Date(++time * 1000).toISOString()
});

assert.equal(service.applyExecutionEvent({ type: "session.execution.started", data: { sessionID: "main" } }), true);
const started = service.activityFor("main");
assert.deepEqual({ state: started.state, executionId: started.executionId, instanceId: started.instanceId },
  { state: "working", executionId: 1, instanceId: "instance" });
assert.equal(mainWrites.length, 1);
assert.deepEqual(staleWrites, ["end"]);
assert.equal(service.applyExecutionEvent({ type: "session.inbox.enqueued", data: { sessionID: "main" } }), true);
assert.equal(service.activityFor("main").state, "working");
assert.equal(service.activityFor("main").since, started.since);

service.applyExecutionEvent({ type: "session.execution.succeeded", data: { sessionID: "main" } });
assert.equal(service.activityFor("main").state, "done");
service.applyExecutionEvent({ type: "session.execution.started", data: { sessionID: "main" } });
assert.equal(service.activityFor("main").executionId, 2);
service.applyExecutionEvent({ type: "session.execution.queued", data: { sessionID: "sub" } });
assert.equal(service.activityFor("sub").state, "queued");
service.applyExecutionEvent({ type: "session.execution.started", data: { sessionID: "sub" } });
assert.equal(service.activityFor("sub").executionId, 1);
service.applyExecutionEvent({ type: "session.execution.failed", data: { sessionID: "sub", error: "failed" } });
assert.equal(service.activityFor("sub").detail, "failed");
service.applyExecutionEvent({ type: "session.execution.aborted", data: { sessionID: "sub" } });
assert.equal(service.activityFor("sub").state, "cancelled");
assert.equal(service.applyExecutionEvent({ type: "session.renamed", data: { sessionID: "main" } }), false);
assert.equal(service.activityFor(null), null);

const bounded = createActivityService({
  activities: new Map(),
  activityStreams: new Map(),
  claims: new Map(),
  instanceId: "bounded",
  maxActivities: 2,
  now: () => new Date(++time * 1000).toISOString()
});
for (const id of ["first", "second", "third"]) bounded.setActivity(id, "queued");
assert.equal(bounded.activityFor("first"), null);
assert.equal(bounded.activityFor("second").state, "queued");
assert.equal(bounded.activityFor("third").state, "queued");

process.stdout.write("Plugin activity service contracts passed\n");
