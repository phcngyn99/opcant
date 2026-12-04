import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const scope = {};
vm.createContext(scope);
vm.runInContext(fs.readFileSync(new URL("../background/panel-state-service.js", import.meta.url), "utf8"), scope);
const sent = [];
const claims = new Map([[5, { sessionId: "s5" }]]);
const queue = [{ id: "q1", waitingToSend: true, targetMode: "main" }];
const service = scope.createPanelStateService({
  claims,
  queueScopeForTab: (id) => id === 5 ? "s5" : null,
  fetchSessionActivity: async () => ({ state: "done", updatedAt: 100 }),
  purgeDisconnectedScope: async () => {},
  fetchClaimActivity: async () => ({ state: "done" }),
  reconcileSentHistory: async () => [],
  queues: {
    list: () => queue,
    listHistory: () => [{ id: "active" }, { id: "done", completedAt: 2 }],
    getInFlight: () => null
  },
  normalizeTargetMode: (mode) => mode || "main",
  hasPendingExecution: () => false,
  activeSendScopes: new Set(),
  sendQueuedAnnotations: async (...args) => sent.push(args),
  summarize: (entry) => ({ id: entry.id }),
  selectionSessions: new Map()
});
const state = await service.getState({}, { id: 5, url: "https://example.test", title: "Example" });
assert.equal(state.claim.sessionId, "s5");
assert.deepEqual(JSON.parse(JSON.stringify(state.queue)), [{ id: "q1" }]);
assert.equal(state.history.length, 1);
assert.equal(state.done.length, 1);
assert.equal(sent.length, 1);
assert.deepEqual(JSON.parse(JSON.stringify(sent[0][1])), { waitingOnly: true, pageToast: false });

process.stdout.write("Panel state service contracts passed\n");
