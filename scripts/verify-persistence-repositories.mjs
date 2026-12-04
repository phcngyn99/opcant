import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const context = {};
vm.createContext(context);
for (const file of ["history-store.js", "in-flight-store.js"]) {
  const url = new URL(`../background/${file}`, import.meta.url);
  vm.runInContext(fs.existsSync(url) ? fs.readFileSync(url, "utf8") : "", context, { filename: file });
}
for (const file of ["annotation-queue-store.js", "persistence.js"]) {
  const url = new URL(`../background/${file}`, import.meta.url);
  vm.runInContext(fs.readFileSync(url, "utf8"), context, { filename: file });
}
assert.equal(typeof context.createSendHistoryStore, "function");
assert.equal(typeof context.createInFlightStore, "function");
assert.equal(typeof context.createAnnotationQueueRepository, "function");
assert.equal(typeof context.createAnnotationPersistenceAdapter, "function");

const writes = [];
const persistence = context.createAnnotationPersistenceAdapter({
  storageArea: {
    async get(keys) {
      return Object.fromEntries(keys.map((key) => [key, []]));
    },
    async set(snapshot) {
      writes.push(snapshot);
    }
  }
});
persistence.setSnapshotProvider(() => ({
  queues: [["session", [{ id: "queued" }]]],
  history: [["session", [{ attemptId: "attempt" }]]],
  inFlight: [["session", { attemptId: "in-flight" }]]
}));
await persistence.save();
assert.deepEqual(Object.keys(writes[0]).sort(), [
  "opencodeChromeAnnotationInFlightSends",
  "opencodeChromeAnnotationQueues",
  "opencodeChromeAnnotationSendHistory"
]);
assert.deepEqual(await persistence.load(), {
  opencodeChromeAnnotationQueues: [],
  opencodeChromeAnnotationSendHistory: [],
  opencodeChromeAnnotationInFlightSends: []
});

let disk = {};
let addWrites = 0;
const queueStore = context.createAnnotationQueueStore({
  storageArea: {
    async get() { return structuredClone(disk); },
    async set(snapshot) {
      addWrites++;
      if (addWrites === 2)
        throw new Error("second storage write failed");
      disk = structuredClone(snapshot);
    }
  },
  claimStore: { entries: () => [] },
  replayStore: {
    saveQueued: async () => {},
    loadQueued: async () => null,
    deleteQueued: async () => {},
    deleteAttempt: async () => {},
    deleteScope: async () => {}
  },
  queueSummary: (entry) => ({ id: entry.id, comment: entry.comment }),
  attachmentKey: (id) => `${id}:attachment`,
  normalizeTargetMode: (mode) => mode || "main",
  makeId: () => "generated",
  makeAttemptId: () => "attempt",
  now: () => 1
});
const concurrentAdds = await Promise.allSettled([
  queueStore.add("session", { id: "a", comment: "first" }),
  queueStore.add("session", { id: "b", comment: "second" }),
  queueStore.add("session", { id: "c", comment: "third" })
]);
assert.equal(concurrentAdds[0].status, "fulfilled");
assert.equal(concurrentAdds[1].status, "rejected");
assert.equal(concurrentAdds[2].status, "fulfilled");
assert.deepEqual(JSON.parse(JSON.stringify(queueStore.list("session").map((entry) => entry.id))), ["a", "c"]);
assert.deepEqual(disk.opencodeChromeAnnotationQueues.map(([, list]) => list.map((entry) => entry.id)), [["a", "c"]]);
await queueStore.restore();
assert.deepEqual(JSON.parse(JSON.stringify(queueStore.list("session").map((entry) => entry.id))), ["a", "c"]);
console.log("Persistence repositories preserve storage keys and atomic snapshots");
