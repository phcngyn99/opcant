import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const servicePath = new URL("../background/annotation-send-service.js", import.meta.url);
const scope = {};
vm.createContext(scope);
vm.runInContext(fs.existsSync(servicePath) ? fs.readFileSync(servicePath, "utf8") : "", scope);

assert.equal(typeof scope.createAnnotationSendService, "function");

const entries = [
  { id: "first", comment: "First", targetMode: "main" },
  { id: "second", comment: "Second", targetMode: "main", waitingToSend: true }
];
const inFlight = [];
const waiting = [];
const deliveries = [];
const records = [];
const order = [];
const activeSendScopes = new Set;
const claim = { sessionId: "main", baseUrl: "http://localhost" };
const queues = {
  list: () => entries,
  withScreenshots: async (_scope, selected) => selected,
  setInFlight: async (_scope, record) => inFlight.push(record),
  setWaiting: async (_scope, ids, value) => waiting.push({ ids: Array.from(ids), value }),
  clearInFlight: async () => order.push("clear-in-flight"),
  recordAttempt: async (_scope, record) => records.push(record)
};
const service = scope.createAnnotationSendService({
  claims: { get: () => claim },
  queues,
  replay: { save: async () => order.push("save-replay") },
  activeSendScopes,
  nextSendAttemptId: () => "attempt-1",
  now: () => 1234,
  buildClaimBody: () => ({ tabId: 7, sessionId: "main" }),
  postJson: async () => ({ ok: true }),
  groupEntriesByTarget: (selected) => ({
    main: selected.filter((entry) => entry.targetMode !== "subagent"),
    subagent: selected.filter((entry) => entry.targetMode === "subagent")
  }),
  normalizeTargetMode: (mode) => mode === "subagent" ? "subagent" : "main",
  selectSubagentTarget: () => null,
  hasPendingExecution: () => false,
  reconcileSentHistory: async () => [],
  fetchSessionActivity: async () => ({ state: "idle", instanceId: "plugin", executionId: 3 }),
  ensureSendTarget: async () => "sub",
  rememberTrackedSession: () => {},
  deliverQueueEntries: async (_tab, _claim, _scope, _sessionId, selected) => {
    deliveries.push(selected.map((entry) => entry.id));
    order.push("deliver");
    return { sent: 1, failure: null };
  },
  summarize: (entry) => ({ id: entry.id, comment: entry.comment }),
  attachmentKey: (id) => `${id}:attachment`,
  showAnnotationError: async () => {},
  injectOverlay: async () => {},
  showSendToast: async () => {},
  log: () => {},
  warn: () => {}
});

const result = await service.send({ id: 7 }, { pageToast: false });
assert.deepEqual(JSON.parse(JSON.stringify(result)), {
  ok: true,
  sent: 1,
  failed: 0,
  waiting: 1,
  history: JSON.parse(JSON.stringify(records[0]))
});
assert.deepEqual(JSON.parse(JSON.stringify(deliveries)), [["first"]]);
assert.deepEqual(JSON.parse(JSON.stringify(waiting)), [
  { ids: ["first"], value: false },
  { ids: ["second"], value: true },
  { ids: [], value: false }
]);
assert.deepEqual(JSON.parse(JSON.stringify(inFlight)), [{
  attemptId: "attempt-1", timestamp: 1234, entryIds: ["first", "second"], totalCount: 2
}]);
assert.equal(records[0].entryIds[0], "first");
assert.equal(records[0].targetExecutionIds.main.executionId, 3);
assert.deepEqual(order, ["deliver", "clear-in-flight"]);
assert.equal(activeSendScopes.size, 0);

const archiveEntry = {
  id: "archive-failure",
  comment: "Keep the original queued image",
  targetMode: "main",
  hasScreenshot: true,
  hasAttachment: true,
  screenshot: { mime: "image/png", dataUrl: "screenshot-bytes" },
  attachment: [{ number: 1, dataUrl: "attachment-bytes" }]
};
const archiveRecords = [];
const archiveDeletes = [];
const archiveDeliveries = [];
const archiveQueues = {
  list: () => [archiveEntry],
  withScreenshots: async (_scope, selected) => selected,
  setInFlight: async () => {},
  setWaiting: async () => {},
  clearInFlight: async () => {},
  recordAttempt: async (_scope, record) => archiveRecords.push(record)
};
const archiveService = scope.createAnnotationSendService({
  claims: { get: () => claim },
  queues: archiveQueues,
  replay: {
    save: async (_scope, _attemptId, entryId) => {
      if (entryId === "archive-failure:attachment")
        throw new Error("IndexedDB write failed");
    },
    deleteRow: async (_scope, attemptId, entryId) => archiveDeletes.push([attemptId, entryId])
  },
  activeSendScopes: new Set,
  nextSendAttemptId: () => "archive-attempt",
  buildClaimBody: () => ({}),
  postJson: async () => ({}),
  groupEntriesByTarget: (selected) => ({ main: selected, subagent: [] }),
  normalizeTargetMode: (mode) => mode,
  selectSubagentTarget: () => null,
  hasPendingExecution: () => false,
  reconcileSentHistory: async () => [],
  fetchSessionActivity: async () => ({ state: "idle", instanceId: "plugin", executionId: 4 }),
  ensureSendTarget: async () => null,
  rememberTrackedSession: () => {},
  deliverQueueEntries: async (_tab, _claim, _scope, _sessionId, selected) => {
    archiveDeliveries.push(...selected.map((entry) => entry.id));
    return { sent: selected.length, failure: null };
  },
  summarize: (entry) => ({ id: entry.id, comment: entry.comment }),
  attachmentKey: (id) => `${id}:attachment`,
  showAnnotationError: async () => {},
  injectOverlay: async () => {},
  showSendToast: async () => {},
  log: () => {},
  warn: () => {}
});
const archiveResult = await archiveService.send({ id: 7 }, { pageToast: false });
assert.equal(archiveResult.ok, false);
assert.match(archiveResult.error, /IndexedDB write failed/);
assert.deepEqual(archiveDeliveries, []);
assert.deepEqual(archiveQueues.list("main").map((entry) => entry.id), ["archive-failure"]);
assert.deepEqual(archiveDeletes, [
  ["archive-attempt", "archive-failure"],
  ["archive-attempt", "archive-failure:attachment"]
]);
assert.equal(archiveRecords[0].status, "failed");
assert.deepEqual(JSON.parse(JSON.stringify(archiveRecords[0].targetSessionIds)), []);

process.stdout.write("Annotation send service contracts passed\n");
