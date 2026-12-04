import assert from "node:assert/strict";
import fs from "node:fs";
import { loadBackground } from "./lib/load-background.mjs";

const replayStoreSource = fs.readFileSync(new URL("../background/done-replay-store.js", import.meta.url), "utf8");
const backgroundSource = fs.readFileSync(new URL("../background.js", import.meta.url), "utf8");
assert.match(replayStoreSource, /function createDoneReplayStore\(\{ indexedDB/);
assert.match(replayStoreSource, /open\("opcant-done-replay", 1\)/);
assert.ok(backgroundSource.indexOf("background/done-replay-store.js") < backgroundSource.indexOf("background/persistence.js"));

function fakeIndexedDB() {
  const data = new Map();
  let database;
  const request = (run) => {
    const result = { onsuccess: null, onerror: null, result: undefined };
    setTimeout(() => {
      try {
        result.result = run();
        result.onsuccess?.({ target: result });
      } catch (error) {
        result.error = error;
        result.onerror?.({ target: result });
      }
    }, 0);
    return result;
  };
  const store = {
    put(value, key) { return request(() => { data.set(key, value); }); },
    get(key) { return request(() => data.get(key)); },
    getAll() { return request(() => [...data.values()]); },
    delete(key) { return request(() => { data.delete(key); }); }
  };
  const createDatabase = () => ({
    objectStoreNames: { contains: (name) => name === "screenshots" },
    createObjectStore() {},
    transaction() {
      const tx = { oncomplete: null, onerror: null, objectStore: () => store };
      setTimeout(() => tx.oncomplete?.(), 0);
      return tx;
    }
  });
  return {
    open() {
      const openRequest = { onupgradeneeded: null, onsuccess: null, onerror: null, result: null };
      setTimeout(() => {
        if (!database) {
          database = createDatabase();
          openRequest.result = database;
          openRequest.onupgradeneeded?.({ target: openRequest });
        }
        openRequest.result = database;
        openRequest.onsuccess?.({ target: openRequest });
      }, 0);
      return openRequest;
    }
  };
}

const sessionData = {};
const sessionArea = {
  async get(keys) {
    if (Array.isArray(keys)) return Object.fromEntries(keys.map((key) => [key, sessionData[key]]));
    return { ...sessionData };
  },
  async set(values) { Object.assign(sessionData, values); }
};
const annotationBodies = [];
let replayActivity = null;
const chromeStub = {
  runtime: {
    getManifest: () => ({ version: "test" }),
    onMessage: { addListener() {} },
    sendMessage: () => undefined
  },
  storage: { session: sessionArea },
  tabs: {
    query: async () => [],
    get: async () => { throw new Error("no such tab"); },
    onRemoved: { addListener() {} },
    onUpdated: { addListener() {} },
    onActivated: { addListener() {} }
  },
  scripting: { executeScript: async () => [] },
  action: { onClicked: { addListener() {} } }
};
const sandbox = {
  chrome: chromeStub,
  indexedDB: fakeIndexedDB(),
  fetch: async (url, options = {}) => {
    const request = JSON.parse(options.body || "{}");
    if (String(url).endsWith("/annotation")) annotationBodies.push(request);
    if (String(url).includes("/activity?sessionId=")) {
      const activity = new URL(url).searchParams.get("sessionId") === "session-replay" ? replayActivity : null;
      return { ok: true, status: 200, json: async () => ({ ok: true, activity, activityInstanceId: "plugin-test", executionId: 0 }) };
    }
    if (String(url).endsWith("/session/ensure-target"))
      return { ok: true, status: 200, json: async () => ({ ok: true, sessionId: "sub-resend" }) };
    return { ok: true, status: 200, json: async () => ({ ok: true }) };
  },
  crypto: globalThis.crypto,
  URL: globalThis.URL,
  AbortController: globalThis.AbortController,
  setTimeout: globalThis.setTimeout,
  clearTimeout: globalThis.clearTimeout,
  console
};
loadBackground(sandbox);
await new Promise((resolve) => setTimeout(resolve, 20));
const { annotationQueues, claimedTabs } = sandbox;

assert.equal(typeof sandbox.reconcileHistoryRecords, "function", "completion reconciliation exists");
assert.equal(typeof sandbox.resendDoneAnnotation, "function", "selected done resend exists");
assert.ok(sandbox.doneReplayStore, "IndexedDB screenshot replay store exists");

const mixed = {
  attemptId: "mixed",
  timestamp: 100,
  status: "sent",
  targetSessionIds: ["main", "sub"],
  targetSentAt: { main: 100, sub: 100 },
  targetExecutionIds: {
    main: { instanceId: "plugin-a", executionId: 8 },
    sub: { instanceId: "plugin-a", executionId: 3 }
  },
  targetTaskCounts: { main: 2, sub: 1 },
  executionStates: {}
};
const firstPass = sandbox.reconcileHistoryRecords([mixed], {
  main: { state: "done", updatedAt: 150, instanceId: "plugin-a", executionId: 9 },
  sub: { state: "working", updatedAt: 140, instanceId: "plugin-a", executionId: 4 }
});
assert.equal(firstPass[0].completedAt, null, "one completed target does not complete a mixed batch");
const mainStarted = sandbox.reconcileHistoryRecords(firstPass, {
  main: { state: "working", updatedAt: 160, instanceId: "plugin-a", executionId: 9 },
  sub: { state: "working", updatedAt: 160, instanceId: "plugin-a", executionId: 4 }
});
const allDone = sandbox.reconcileHistoryRecords(mainStarted, {
  main: { state: "done", updatedAt: 200, instanceId: "plugin-a", executionId: 10 },
  sub: { state: "done", updatedAt: 180, instanceId: "plugin-a", executionId: 4 }
});
assert.ok(allDone[0].completedAt, "all completed targets mark the batch done");
const consolidated = {
  main: { state: "done", updatedAt: 175, instanceId: "plugin-a", executionId: 9 },
  sub: { state: "done", updatedAt: 180, instanceId: "plugin-a", executionId: 4 }
};
assert.equal(sandbox.reconcileHistoryRecords([mixed], consolidated, 3174)[0].completedAt, null,
  "a short idle gap between executions keeps a batch in progress");
assert.ok(sandbox.reconcileHistoryRecords([mixed], consolidated, 3175)[0].completedAt,
  "sustained completion releases a batch with fewer runs than delivered notes");
const priorRunDone = sandbox.reconcileHistoryRecords([{ ...mixed, attemptId: "prior" }], {
  main: { state: "done", updatedAt: 150, instanceId: "plugin-a", executionId: 8 },
  sub: { state: "done", updatedAt: 160, instanceId: "plugin-a", executionId: 3 }
});
assert.equal(priorRunDone[0].completedAt, null, "a completion without post-send work start does not complete the batch");
const fastCompletion = sandbox.reconcileHistoryRecords([{ ...mixed, attemptId: "fast" }], {
  main: { state: "done", updatedAt: 175, instanceId: "plugin-a", executionId: 10 },
  sub: { state: "done", updatedAt: 180, instanceId: "plugin-a", executionId: 4 }
});
assert.ok(fastCompletion[0].completedAt, "execution ID marks completion even when polling misses working");
const restartedPlugin = sandbox.reconcileHistoryRecords([{ ...mixed, attemptId: "restart" }], {
  main: { state: "done", updatedAt: 175, instanceId: "plugin-b", executionId: 2 },
  sub: { state: "done", updatedAt: 180, instanceId: "plugin-b", executionId: 1 }
});
assert.ok(restartedPlugin[0].completedAt, "new plugin instance execution IDs remain comparable after restart");
const stale = sandbox.reconcileHistoryRecords([{ ...mixed, attemptId: "stale" }], {
  main: { state: "done", updatedAt: 99, instanceId: "plugin-a", executionId: 8 },
  sub: { state: "done", updatedAt: 99, instanceId: "plugin-a", executionId: 3 }
});
assert.equal(stale[0].completedAt, null, "activity older than the sent batch does not complete it");
for (const state of ["failed", "cancelled"]) {
  const earlyFailure = sandbox.reconcileHistoryRecords([{ ...mixed, attemptId: `early-${state}` }], {
    main: { state, updatedAt: 130, instanceId: "plugin-a", executionId: 9 },
    sub: { state: "working", updatedAt: 130, instanceId: "plugin-a", executionId: 4 }
  });
  const laterDoneAfterEarlyFailure = sandbox.reconcileHistoryRecords(earlyFailure, {
    main: { state: "done", updatedAt: 300, instanceId: "plugin-a", executionId: 10 },
    sub: { state: "done", updatedAt: 300, instanceId: "plugin-a", executionId: 5 }
  });
  assert.equal(laterDoneAfterEarlyFailure[0].completedAt, null, `${state} is terminal even before a work-start observation`);
  const started = sandbox.reconcileHistoryRecords([{ ...mixed, attemptId: state }], {
    main: { state: "working", updatedAt: 150, instanceId: "plugin-a", executionId: 9 },
    sub: { state: "working", updatedAt: 150, instanceId: "plugin-a", executionId: 4 }
  });
  const result = sandbox.reconcileHistoryRecords(started, {
    main: { state, updatedAt: 180, instanceId: "plugin-a", executionId: 9 },
    sub: { state: "done", updatedAt: 190, instanceId: "plugin-a", executionId: 4 }
  });
  assert.equal(result[0].completedAt, null, `${state} target does not mark the batch done`);
  const laterDone = sandbox.reconcileHistoryRecords(result, {
    main: { state: "done", updatedAt: 250, instanceId: "plugin-a", executionId: 10 },
    sub: { state: "done", updatedAt: 260, instanceId: "plugin-a", executionId: 4 }
  });
  assert.equal(laterDone[0].completedAt, null, `${state} remains terminal after a later session completion`);
}
const legacy = sandbox.reconcileHistoryRecords([{ attemptId: "legacy", timestamp: 100, status: "sent" }], {});
assert.equal(legacy[0].completedAt, undefined, "legacy records without targets remain in progress");
const missingBaseline = sandbox.reconcileHistoryRecords([{ ...mixed, attemptId: "missing-baseline", targetExecutionIds: {} }], {
  main: { state: "done", updatedAt: 300, instanceId: "plugin-a", executionId: 99 },
  sub: { state: "done", updatedAt: 300, instanceId: "plugin-a", executionId: 99 }
});
assert.equal(missingBaseline[0].completedAt, null, "activity without a send baseline does not complete a batch");

const pluginSource = fs.readFileSync(new URL("../plugin/v2/index.js", import.meta.url), "utf8");
const pluginActivityRoutes = fs.readFileSync(new URL("../plugin/v2/activity-routes.js", import.meta.url), "utf8");
assert.ok(pluginSource.includes("const activityInstanceId = randomUUID()"), "plugin activity instance is unique per restart");
assert.ok(pluginActivityRoutes.includes("executionId: activity?.executionId || 0"), "activity endpoint exposes a baseline when session has no prior run");
assert.ok(pluginSource.includes("createActivityService"), "plugin composes the extracted activity service");

const scope = "session-replay";
const screenshot = "data:image/png;base64,ORIGINAL";
await sandbox.doneReplayStore.save(scope, "attempt-done", "entry-1", screenshot);
assert.equal(await sandbox.doneReplayStore.load(scope, "attempt-done", "entry-1"), screenshot, "screenshot survives replay-store readback");
await sandbox.doneReplayStore.save(scope, "attempt-done", "entry-2", "data:image/png;base64,SECOND");
await sandbox.doneReplayStore.save(scope, "other-attempt", "entry-3", "data:image/png;base64,KEEP");
await sandbox.doneReplayStore.deleteAttempt(scope, "attempt-done");
assert.equal(await sandbox.doneReplayStore.load(scope, "attempt-done", "entry-1"), null, "clearing an attempt removes its screenshots");
assert.equal(await sandbox.doneReplayStore.load(scope, "other-attempt", "entry-3"), "data:image/png;base64,KEEP", "cleanup preserves other attempts");

await sandbox.doneReplayStore.save(scope, "pruned-attempt", "entry-pruned", screenshot);
await annotationQueues.recordAttempt(scope, {
  attemptId: "pruned-attempt", timestamp: 1, status: "sent", sentCount: 1, totalCount: 1,
  targetSessionIds: ["main"], entryIds: ["entry-pruned"], snapshots: []
});
for (let index = 0; index < 20; index++) {
  await annotationQueues.recordAttempt(scope, {
    attemptId: `prune-${index}`, timestamp: index + 2, status: "failed",
    sentCount: 0, totalCount: 1, entryIds: [`prune-${index}`], snapshots: []
  });
}
assert.equal(await sandbox.doneReplayStore.load(scope, "pruned-attempt", "entry-pruned"), null, "history pruning removes replay screenshots");
await sandbox.doneReplayStore.save(scope, "cleared-attempt", "entry-cleared", screenshot);
await annotationQueues.recordAttempt(scope, {
  attemptId: "cleared-attempt", timestamp: 100, status: "failed", sentCount: 0,
  totalCount: 1, entryIds: ["entry-cleared"], snapshots: []
});
await annotationQueues.clearHistory(scope);
assert.equal(await sandbox.doneReplayStore.load(scope, "cleared-attempt", "entry-cleared"), null, "clearing history removes replay screenshots");

const sendTab = 502;
const sendScope = "session-send";
claimedTabs.set(sendTab, {
  sessionId: sendScope,
  sessionLabel: "Send test",
  baseUrl: "http://127.0.0.1:39240",
  origin: "https://example.com/*",
  extensionVersion: "test"
});
await annotationQueues.add(sendScope, {
  id: "entry-send",
  comment: "sent prompt",
  page: { url: "https://example.com/", title: "Example" },
  element: { selector: "#sent", tag: "button" },
  screenshot: { mime: "image/png", dataUrl: screenshot }
});
const sentBatch = await sandbox.sendQueuedAnnotations({ id: sendTab });
assert.equal(sentBatch.ok, true, "queue send succeeds with replay storage");
assert.deepEqual(Array.from(sentBatch.history.targetSessionIds), [sendScope], "sent batch records its target session");
assert.equal(await sandbox.doneReplayStore.load(sendScope, sentBatch.history.attemptId, "entry-send"), screenshot, "queue send stores screenshot outside compact history");
assert.ok(!JSON.stringify(sentBatch.history).includes("data:image"), "history metadata does not duplicate screenshot bytes");

const tab = 501;
claimedTabs.set(tab, {
  sessionId: scope,
  sessionLabel: "Replay test",
  baseUrl: "http://127.0.0.1:39240",
  origin: "https://example.com/*",
  extensionVersion: "test"
});
await sandbox.doneReplayStore.save(scope, "attempt-resend", "entry-resend", screenshot);
const pastedImages = [
  { number: 1, dataUrl: screenshot },
  { number: 3, dataUrl: screenshot }
];
await sandbox.doneReplayStore.save(scope, "attempt-resend", "entry-resend:attachment", pastedImages);
await annotationQueues.recordAttempt(scope, {
  attemptId: "attempt-resend",
  timestamp: 200,
  status: "sent",
  sentCount: 1,
  totalCount: 1,
  targetSessionIds: [scope],
  completedAt: 250,
  entryIds: ["entry-resend"],
  snapshots: [{
    id: "entry-resend",
    comment: "original prompt",
    targetMode: "main",
    page: { url: "https://example.com/", title: "Example" },
    element: { selector: "#target", tag: "button" },
    hasScreenshot: true,
    hasAttachment: true
  }]
});
await annotationQueues.add(scope, {
  id: "unrelated-queued",
  comment: "leave queued",
  element: { selector: "#other", tag: "div" }
});
await annotationQueues.recordAttempt(scope, {
  attemptId: "attempt-active",
  timestamp: 210,
  status: "sent",
  sentCount: 1,
  totalCount: 1,
  targetSessionIds: [scope],
  targetSentAt: { [scope]: 210 },
  targetExecutionIds: { [scope]: { instanceId: "plugin-test", executionId: 0 } },
  targetTaskCounts: { [scope]: 1 },
  entryIds: ["entry-active"],
  snapshots: [{ id: "entry-active", comment: "active prompt", targetMode: "main" }]
});
annotationBodies.length = 0;
const queuedReplay = await sandbox.resendDoneAnnotation({ id: tab }, "attempt-resend", "entry-resend", "edited prompt");
assert.equal(queuedReplay.waiting, 1, "busy resend is accepted into the queue");
assert.equal(annotationBodies.length, 0, "busy resend posts no annotation");
assert.equal(annotationQueues.list(scope).filter((entry) => entry.waitingToSend).length, 1);
await sandbox.runMessageAction({ type: "panel_get_state" }, { id: tab });
assert.equal(annotationBodies.length, 0, "poll does not send while the target is busy");
replayActivity = { state: "done", updatedAt: 209, instanceId: "plugin-test", executionId: 0 };
await sandbox.runMessageAction({ type: "panel_get_state" }, { id: tab });
assert.equal(annotationBodies.length, 0, "completion before submission cannot release the queue");
replayActivity = { state: "done", updatedAt: 300, instanceId: "plugin-test", executionId: 0 };
await sandbox.runMessageAction({ type: "panel_get_state", editingQueued: true }, { id: tab });
assert.equal(annotationBodies.length, 0, "a queued edit pauses automatic sending");
const waitingEntry = annotationQueues.list(scope).find((entry) => entry.waitingToSend);
await sandbox.runMessageAction({ type: "update_queue", id: waitingEntry.id, comment: "edited queued prompt" }, { id: tab });
const refreshed = await sandbox.runMessageAction({ type: "panel_get_state" }, { id: tab });
assert.equal(annotationBodies.length, 1, "resend posts one annotation");
assert.equal(annotationBodies[0].annotation.comment, "edited queued prompt", "resend uses the latest queued prompt");
assert.equal(annotationBodies[0].annotation.screenshot.dataUrl, screenshot, "resend uses the original screenshot");
assert.deepEqual(JSON.parse(JSON.stringify(annotationBodies[0].annotation.attachment)), pastedImages,
  "resend keeps each pasted image and its original number");
assert.equal(refreshed.history.find((record) => record.snapshots[0]?.comment === "edited queued prompt")?.snapshots[0].comment, "edited queued prompt", "resend records the edited prompt as new work");
assert.equal(annotationQueues.list(scope).length, 1, "resend leaves unrelated queued entries untouched");
assert.equal(annotationQueues.list(scope)[0].id, "unrelated-queued", "unrelated queued entry stays intact");

const clearedDone = await sandbox.runMessageAction({ type: "clear_history", doneOnly: true }, { id: tab });
assert.equal(clearedDone.cleared, true);
assert.ok(annotationQueues.listHistory(scope).every((record) => !record.completedAt), "completed history is gone");
assert.equal(annotationQueues.listHistory(scope).length, 2, "unreconciled send history survives Done Clear");
assert.equal(await sandbox.doneReplayStore.load(scope, "attempt-resend", "entry-resend"), null, "Done Clear removes replay screenshot");
assert.equal(annotationQueues.list(scope).length, 1, "Done Clear keeps unsubmitted notes");

console.log("PASS: per-target completion, IndexedDB replay cleanup, and selected screenshot resend");
