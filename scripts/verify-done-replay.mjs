import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const backgroundSrc = fs.readFileSync(new URL("../background.js", import.meta.url), "utf8");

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
vm.createContext(sandbox);
vm.runInContext(backgroundSrc, sandbox, { filename: "background.js" });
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
  executionStates: {}
};
const firstPass = sandbox.reconcileHistoryRecords([mixed], {
  main: { state: "done", updatedAt: 150 },
  sub: { state: "working", updatedAt: 140 }
});
assert.equal(firstPass[0].completedAt, null, "one completed target does not complete a mixed batch");
const allDone = sandbox.reconcileHistoryRecords(firstPass, {
  main: { state: "done", updatedAt: 150 },
  sub: { state: "done", updatedAt: 180 }
});
assert.ok(allDone[0].completedAt, "all completed targets mark the batch done");
const stale = sandbox.reconcileHistoryRecords([{ ...mixed, attemptId: "stale" }], {
  main: { state: "done", updatedAt: 99 },
  sub: { state: "done", updatedAt: 99 }
});
assert.equal(stale[0].completedAt, null, "activity older than the sent batch does not complete it");
for (const state of ["failed", "cancelled"]) {
  const result = sandbox.reconcileHistoryRecords([{ ...mixed, attemptId: state }], {
    main: { state, updatedAt: 180 },
    sub: { state: "done", updatedAt: 190 }
  });
  assert.equal(result[0].completedAt, null, `${state} target does not mark the batch done`);
  const laterDone = sandbox.reconcileHistoryRecords(result, {
    main: { state: "done", updatedAt: 250 },
    sub: { state: "done", updatedAt: 260 }
  });
  assert.equal(laterDone[0].completedAt, null, `${state} remains terminal after a later session completion`);
}
const legacy = sandbox.reconcileHistoryRecords([{ attemptId: "legacy", timestamp: 100, status: "sent" }], {});
assert.equal(legacy[0].completedAt, undefined, "legacy records without targets remain in progress");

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
    hasScreenshot: true
  }]
});
await annotationQueues.add(scope, {
  id: "unrelated-queued",
  comment: "leave queued",
  element: { selector: "#other", tag: "div" }
});
annotationBodies.length = 0;
const resend = await sandbox.resendDoneAnnotation({ id: tab }, "attempt-resend", "entry-resend", "edited prompt");
assert.equal(resend.ok, true, "selected completed annotation resends");
assert.equal(annotationBodies.length, 1, "resend posts one annotation");
assert.equal(annotationBodies[0].annotation.comment, "edited prompt", "resend uses the edited prompt");
assert.equal(annotationBodies[0].annotation.screenshot.dataUrl, screenshot, "resend uses the original screenshot");
assert.equal(resend.history.snapshots[0].comment, "edited prompt", "resend records the edited prompt as new work");
assert.equal(annotationQueues.list(scope).length, 1, "resend leaves unrelated queued entries untouched");
assert.equal(annotationQueues.list(scope)[0].id, "unrelated-queued", "unrelated queued entry stays intact");

console.log("PASS: per-target completion, IndexedDB replay cleanup, and selected screenshot resend");
