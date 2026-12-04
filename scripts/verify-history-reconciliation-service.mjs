import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const path = new URL("../background/history-reconciliation-service.js", import.meta.url);
const scope = {};
vm.createContext(scope);
vm.runInContext(fs.existsSync(path) ? fs.readFileSync(path, "utf8") : "", scope);

assert.equal(typeof scope.createHistoryReconciliationService, "function");

const history = [
  { status: "sent", targetSessionIds: ["main", "sub", "fresh", "missing"], executionStates: { sub: { state: "failed" } } },
  { status: "partial", targetSessionIds: ["older"], completedAt: 42 },
  { status: "failed", targetSessionIds: ["failed"] },
  { status: "sent", targetSessionIds: ["done"], executionStates: { done: { state: "done" } } }
];
const reads = [];
const reconciliations = [];
const queues = {
  listHistory(scopeId) {
    assert.equal(scopeId, "scope");
    return history;
  },
  async reconcileHistory(scopeId, activities) {
    reconciliations.push({ scopeId, activities });
    return ["updated"];
  }
};
const service = scope.createHistoryReconciliationService({
  queues,
  fetchSessionActivity: async (_claim, sessionId) => {
    reads.push(sessionId);
    if (sessionId === "missing")
      return { missing: true };
    return { state: "working", executionId: 8 };
  }
});

assert.deepEqual(JSON.parse(JSON.stringify(await service.reconcile("scope", { baseUrl: "http://localhost" }, {
  main: { state: "done", executionId: 9 },
  missing: { missing: true }
}))), ["updated"]);
assert.deepEqual(JSON.parse(JSON.stringify(reads)), ["fresh"]);
assert.equal(reconciliations.length, 1);
assert.deepEqual(JSON.parse(JSON.stringify(reconciliations[0])), {
  scopeId: "scope",
  activities: {
    main: { state: "done", executionId: 9 },
    fresh: { state: "working", executionId: 8 }
  }
});

assert.deepEqual(JSON.parse(JSON.stringify(await service.reconcile("scope", { baseUrl: "http://localhost" }, {}))), ["updated"]);
assert.deepEqual(JSON.parse(JSON.stringify(reads.sort())), ["fresh", "fresh", "main", "missing"]);
assert.deepEqual(JSON.parse(JSON.stringify(await service.reconcile("scope", null))), []);
assert.deepEqual(JSON.parse(JSON.stringify(await service.reconcile("", { baseUrl: "http://localhost" }))), []);

process.stdout.write("History reconciliation service contracts passed\n");
