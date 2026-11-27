import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const ROOT = new URL("..", import.meta.url);
const backgroundSrc = fs.readFileSync(new URL("../background.js", import.meta.url), "utf8");

const sessionData = {};
const localData = {};
let failNextLocalSetError = null;
const sessionArea = {
  async get(keys) {
    if (typeof keys === "string") return { [keys]: sessionData[keys] };
    if (Array.isArray(keys)) return Object.fromEntries(keys.map((k) => [k, sessionData[k]]));
    return { ...sessionData };
  },
  async set(obj) { Object.assign(sessionData, obj); },
};
const localArea = {
  async get(keys) {
    if (typeof keys === "string") return { [keys]: localData[keys] };
    if (Array.isArray(keys)) return Object.fromEntries(keys.map((k) => [k, localData[k]]));
    return { ...localData };
  },
  async set(obj) {
    if (failNextLocalSetError) {
      const error = failNextLocalSetError;
      failNextLocalSetError = null;
      throw error;
    }
    Object.assign(localData, obj);
  },
};
function failNextLocalSet(error) {
  failNextLocalSetError = error;
}

const fetchPlan = { annotation: [], activity: [], ensureTarget: [] };
let activityCalls = 0;
let lastActivityUrl = "";
let ensureTargetCalls = [];
let annotationBodies = [];
let claimBodies = [];
function setAnnotationBehaviors(list) {
  fetchPlan.annotation = list.slice();
}
function setEnsureTargetBehaviors(list) {
  fetchPlan.ensureTarget = list.slice();
}
function jsonResponse(status, payload) {
  return { ok: status >= 200 && status < 300, status, json: async () => payload };
}
async function fetchStub(url, options = {}) {
  const u = String(url);
  let body = null;
  if (typeof options.body === "string") {
    try { body = JSON.parse(options.body); } catch { body = null; }
  }
  if (u.endsWith("/claim")) {
    claimBodies.push(body);
    const tracked = Array.isArray(body?.trackedSessionIds) ? body.trackedSessionIds : [];
    return jsonResponse(200, { ok: true, sessionId: body?.sessionId, trackedSessionIds: tracked });
  }
  if (u.endsWith("/unclaim")) return jsonResponse(200, { ok: true });
  if (u.endsWith("/session/ensure-target")) {
    ensureTargetCalls.push(body);
    const next = fetchPlan.ensureTarget.length ? fetchPlan.ensureTarget.shift() : null;
    if (next instanceof Error) throw next;
    if (next && typeof next === "object" && next.status)
      return jsonResponse(next.status, next.payload);
    const mode = body?.mode === "subagent" ? "subagent" : "subagent";
    return jsonResponse(200, { ok: true, sessionId: `target-${mode}-1`, mode });
  }
  if (u.endsWith("/annotation")) {
    annotationBodies.push(body);
    const next = fetchPlan.annotation.length ? fetchPlan.annotation.shift() : "ok";
    if (next instanceof Error) throw next;
    if (next && typeof next === "object") return jsonResponse(next.status, next.payload);
    return jsonResponse(200, { ok: true });
  }
  if (u.endsWith("/status")) return jsonResponse(200, { app: "opencode-chrome-annotation" });
  if (u.includes("/activity")) {
    activityCalls++;
    lastActivityUrl = u;
    const next = fetchPlan.activity.length
      ? fetchPlan.activity.shift()
      : { status: 200, payload: { activity: null, activityInstanceId: "plugin-test", executionId: 0 } };
    if (next instanceof Error) throw next;
    return jsonResponse(next.status, next.payload);
  }
  return jsonResponse(404, { ok: false, error: "not found" });
}

const tabsById = {};
function setTab(tabId, url, extra = {}) {
  tabsById[tabId] = { url, ...extra };
}
const chromeStub = {
  runtime: {
    getManifest: () => ({ version: "test" }),
    onMessage: { addListener() {} },
    sendMessage: () => undefined,
  },
  storage: { session: sessionArea, local: localArea },
  tabs: {
    query: async () => [],
    get: async (tabId) => {
      const row = tabsById[tabId];
      if (!row)
        throw new Error("no such tab");
      return { id: tabId, active: true, windowId: 7, ...row };
    },
    captureVisibleTab: async () => "data:image/png;base64,SHOT",
    onRemoved: { addListener() {} },
    onUpdated: { addListener() {} },
    onActivated: { addListener() {} },
  },
  scripting: {
    executeScript: async (options) => {
      if (options?.files)
        return [];
      const next = scriptBehaviors.length ? scriptBehaviors.shift() : null;
      if (!next)
        return [];
      if (typeof next === "function")
        return await next(options);
      if (next.crop)
        return [{ result: next.crop }];
      if (next.describe)
        return [{ result: next.describe }];
      return [];
    },
  },
  action: { onClicked: { addListener() {} } },
};
let scriptBehaviors = [];
function setScriptBehaviors(list) {
  scriptBehaviors = Array.isArray(list) ? list.slice() : [];
}

function createFakeIndexedDB() {
  const rows = new Map();
  let failNextPutError = null;
  let failNextDeleteError = null;
  class FakeRequest {
    constructor() {
      this.result = null;
      this.error = null;
      this.onsuccess = null;
      this.onerror = null;
      this.failTransaction = null;
    }
    settle(mutation) {
      queueMicrotask(() => {
        if (this.error) {
          this.failTransaction?.();
          this.onerror?.(this);
          return;
        }
        mutation();
        this.onsuccess?.(this);
      });
    }
  }
  class FakeObjectStore {
    constructor(transaction) {
      this.transaction = transaction;
    }
    wire(request) {
      const transaction = this.transaction;
      request.failTransaction = () => {
        transaction.failed = true;
        transaction.error = request.error;
      };
    }
    put(value, rowKey) {
      const request = new FakeRequest();
      if (failNextPutError) {
        request.error = failNextPutError;
        failNextPutError = null;
      }
      this.wire(request);
      request.settle(() => {
        rows.set(rowKey, value);
        request.result = rowKey;
      });
      return request;
    }
    get(rowKey) {
      const request = new FakeRequest();
      this.wire(request);
      request.settle(() => {
        request.result = rows.get(rowKey);
      });
      return request;
    }
    getAll() {
      const request = new FakeRequest();
      this.wire(request);
      request.settle(() => {
        request.result = Array.from(rows.values());
      });
      return request;
    }
    getAllKeys() {
      const request = new FakeRequest();
      this.wire(request);
      request.settle(() => {
        request.result = Array.from(rows.keys());
      });
      return request;
    }
    delete(rowKey) {
      const request = new FakeRequest();
      if (failNextDeleteError) {
        request.error = failNextDeleteError;
        failNextDeleteError = null;
      }
      this.wire(request);
      request.settle(() => {
        rows.delete(rowKey);
      });
      return request;
    }
  }
  class FakeDatabase {
    constructor(name, version) {
      this.name = name;
      this.version = version;
      this.objectStoreNames = { contains: (storeName) => storeName === "screenshots" };
    }
    transaction(storeName) {
      const transaction = {
        objectStore: (name) => {
          if (name !== storeName) throw new Error(`Unknown object store: ${name}`);
          return new FakeObjectStore(transaction);
        },
        oncomplete: null,
        onabort: null,
        onerror: null,
      };
      setTimeout(() => {
        if (transaction.failed) {
          transaction.onabort?.();
          return;
        }
        transaction.oncomplete?.();
      }, 0);
      return transaction;
    }
    createObjectStore() {}
  }
  return {
    rows,
    failNextPut(error) {
      failNextPutError = error;
    },
    failNextDelete(error) {
      failNextDeleteError = error;
    },
    open(name, version) {
      const request = new FakeRequest();
      setTimeout(() => {
        request.result = new FakeDatabase(name, version);
        request.onsuccess?.(request);
      }, 0);
      return request;
    },
  };
}

const fakeIndexedDB = createFakeIndexedDB();
const sandbox = {
  chrome: chromeStub,
  fetch: fetchStub,
  crypto: globalThis.crypto,
  URL: globalThis.URL,
  AbortController: globalThis.AbortController,
  setTimeout: globalThis.setTimeout,
  clearTimeout: globalThis.clearTimeout,
  console,
  indexedDB: fakeIndexedDB,
};
vm.createContext(sandbox);
vm.runInContext(backgroundSrc, sandbox, { filename: "background.js" });
await new Promise((r) => setTimeout(r, 20));

const { annotationQueues, claimedTabs, createAnnotationQueueStore, doneReplayStore } = sandbox;
assert.equal(typeof sandbox.sendQueuedAnnotations, "function", "sendQueuedAnnotations is defined");

function seedEntryBody(comment) {
  return {
    comment,
    page: { url: "https://example.com/", title: "Example" },
    element: { selector: "#x", tag: "div", role: null, text: "hi", className: "a b" },
    viewport: null,
    screenshot: { mime: "image/png", dataUrl: "data:image/png;base64,AAA" },
  };
}
function seedEntry(tabId, comment, extra = {}) {
  return annotationQueues.add(scopeOf(tabId), {
    ...seedEntryBody(comment),
    ...extra,
    createdAt: Date.now(),
  });
}
function setClaim(tabId, sessionId = `sess-${tabId}`) {
  claimedTabs.set(tabId, {
    sessionId,
    sessionLabel: "test",
    baseUrl: "http://127.0.0.1:39240",
    origin: "https://example.com/*",
    extensionVersion: "test",
  });
}
function scopeOf(tabId) {
  return claimedTabs.get(tabId)?.sessionId ?? `sess-${tabId}`;
}
function historyJson(tabId) {
  return JSON.stringify(annotationQueues.listHistory(scopeOf(tabId)));
}

{
  const tab = 101;
  setClaim(tab);
  const ids = [await seedEntry(tab, "one"), await seedEntry(tab, "two", { targetMode: "subagent" }), await seedEntry(tab, "three", { targetMode: "subagent" })];
  setAnnotationBehaviors(["ok", new Error("connection refused")]);
  const res = await sandbox.sendQueuedAnnotations({ id: tab });
  assert.equal(res.ok, false, "1: send reports failure");
  assert.equal(res.sent, 1, "1: one entry confirmed sent");
  const remaining = annotationQueues.list(scopeOf(tab));
  assert.equal(
    JSON.stringify(remaining.map((e) => e.id)),
    JSON.stringify([ids[1], ids[2]]),
    "1: failed entry itself + remainder preserved with stable ids (nothing re-added/duplicated)"
  );
  assert.equal(remaining[0].comment, "two", "1: failed entry payload intact");
  assert.equal(remaining[0].hasScreenshot, true, "1: screenshot flagged in queue for retry");
  assert.equal(res.unsent?.length, 2, "1: failure response carries unsent summaries");
  const hist = annotationQueues.listHistory(scopeOf(tab));
  assert.equal(hist.length, 1, "1: one history record");
  assert.equal(hist[0].status, "partial", "1: history status partial");
  assert.equal(hist[0].sentCount, 1, "1: history sentCount");
  assert.equal(hist[0].totalCount, 3, "1: history totalCount");
  assert.match(hist[0].error, /connection refused/, "1: history error message");
  assert.equal(sandbox.annotationQueues.getInFlight(scopeOf(tab)), null, "1: in-flight cleared on completion");
  assert.ok(!historyJson(tab).includes("data:image"), "1: history never duplicates screenshot bytes");
  console.log("PASS 1: throw mid-batch preserves failed entry + remainder, records partial history");
}

{
  const tab = 102;
  setClaim(tab);
  const ids = [await seedEntry(tab, "a"), await seedEntry(tab, "b"), await seedEntry(tab, "c")];
  await annotationQueues.setInFlight(scopeOf(tab), {
    attemptId: "attempt-restart-1",
    timestamp: Date.now(),
    entryIds: ids,
    totalCount: ids.length,
  });
  await annotationQueues.remove(scopeOf(tab), ids[0]);
  const fresh = createAnnotationQueueStore();
  await fresh.restore();
  const recoveredQueue = fresh.list(scopeOf(tab));
  assert.equal(
    JSON.stringify(recoveredQueue.map((e) => e.id)),
    JSON.stringify([ids[1], ids[2]]),
    "2: restart leaves unsent entries in the store (no silent loss)"
  );
  const recoveredHist = fresh.listHistory(scopeOf(tab));
  assert.equal(recoveredHist.length, 1, "2: recovery records exactly one history entry");
  assert.equal(recoveredHist[0].status, "partial", "2: recovery status partial (1 of 3 delivered)");
  assert.equal(recoveredHist[0].sentCount, 1, "2: recovery sentCount derived from queue");
  assert.equal(recoveredHist[0].totalCount, 3, "2: recovery totalCount");
  assert.match(recoveredHist[0].error, /restart/i, "2: recovery error names the interruption");
  assert.equal(fresh.getInFlight(scopeOf(tab)), null, "2: orphaned in-flight snapshot consumed");
  assert.ok(!JSON.stringify(recoveredHist).includes("data:image"), "2: recovery history has no bytes");
  assert.equal(
    recoveredQueue[0].hasScreenshot,
    true,
    "2: restored queue keeps hasScreenshot; bytes live out of line"
  );
  console.log("PASS 2: worker restart between snapshot and completion recovers with retry intact");
}

{
  const tab = 103;
  await seedEntry(tab, "x");
  await seedEntry(tab, "y");
  await assert.rejects(
    sandbox.sendQueuedAnnotations({ id: tab }),
    /not connected/,
    "3: still throws without a claim"
  );
  assert.equal(annotationQueues.list(scopeOf(tab)).length, 2, "3: session queue untouched");
  assert.equal(annotationQueues.listHistory(scopeOf(tab)).length, 0, "3: nothing recorded without a scope");
  console.log("PASS 3: claim-missing send throws and leaves the session queue untouched");
}

{
  const tab = 104;
  setClaim(tab);
  await seedEntry(tab, "m");
  await seedEntry(tab, "n");
  setAnnotationBehaviors(["ok", "ok"]);
  const res = await sandbox.sendQueuedAnnotations({ id: tab });
  assert.equal(res.ok, true, "4: send reports success");
  assert.equal(res.sent, 1, "4: one entry sent");
  assert.equal(res.waiting, 1, "4: the next entry waits in the extension");
  assert.deepEqual(Array.from(annotationQueues.list(scopeOf(tab)), (entry) => [entry.comment, entry.waitingToSend]), [["n", true]], "4: only queued entry remains");
  const hist = annotationQueues.listHistory(scopeOf(tab));
  assert.equal(hist[0].status, "sent", "4: history status sent");
  assert.equal(hist[0].sentCount, 1, "4: history sentCount");
  assert.equal(hist[0].targetSessionIds?.[0], "sess-104", "4: sent history tracks the resolved main target");
  assert.equal(hist[0].targetExecutionIds?.["sess-104"]?.instanceId, "plugin-test", "4: sent history stores the plugin instance baseline");
  assert.equal(hist[0].targetExecutionIds?.["sess-104"]?.executionId, 0, "4: sent history stores the execution counter baseline");
  assert.equal(hist[0].completedAt, null, "4: send delivery alone does not mark task done");
  console.log("PASS 4: first send leaves subsequent note waiting locally");
}

{
  const tab = 105;
  for (let i = 0; i < 25; i++) {
    await annotationQueues.recordAttempt(scopeOf(tab), {
      attemptId: `a-${i}`,
      timestamp: Date.now(),
      status: i % 2 ? "failed" : "sent",
      sentCount: 0,
      totalCount: 1,
      error: i % 2 ? "boom" : "",
      entryIds: [`id-${i}`],
    });
  }
  const hist = annotationQueues.listHistory(scopeOf(tab));
  assert.equal(hist.length, 20, "5: history capped at last 20 attempts");
  assert.equal(hist[0].attemptId, "a-24", "5: most recent first");
  assert.ok(!JSON.stringify(hist).includes("data:image"), "5: no screenshot bytes in history");
  console.log("PASS 5: history capped at 20 per session, metadata only");
}

{
  const tab = 106;
  setClaim(tab);
  await seedEntry(tab, "keep-me");
  await annotationQueues.recordAttempt(scopeOf(tab), {
    attemptId: "a-disc",
    timestamp: Date.now(),
    status: "failed",
    sentCount: 0,
    totalCount: 1,
    error: "boom",
    entryIds: ["x"],
  });
  const out = await sandbox.disconnectTab({ id: tab });
  assert.equal(out, true, "6: disconnect reports true");
  assert.equal(claimedTabs.get(tab), undefined, "6: claim cleared");
  assert.equal(annotationQueues.list(scopeOf(tab)).length, 1, "6: queue NOT wiped on disconnect");
  assert.equal(annotationQueues.listHistory(scopeOf(tab)).length, 1, "6: history NOT wiped on disconnect");
  console.log("PASS 6: disconnectTab preserves queue + history for retry after reconnect");
}

{
  const tab = 107;
  setClaim(tab);
  await seedEntry(tab, "copy me");
  const res = await sandbox.runMessageAction({ type: "get_queue_for_copy" }, { id: tab }, {});
  assert.equal(res.ok, true, "7: get_queue_for_copy ok");
  assert.equal(res.annotations.length, 1, "7: one annotation");
  assert.equal(res.annotations[0].element.className, "a b", "7: FULL className preserved");
  assert.equal(res.annotations[0].hasScreenshot, true, "7: screenshot flagged, not embedded");
  assert.ok(!JSON.stringify(res.annotations).includes("data:image"), "7: no dataUrl bytes in copy payload");
  const state = await sandbox.runMessageAction({ type: "panel_get_state" }, { id: tab }, {});
  assert.equal(state.ok, true, "7: panel_get_state ok");
  assert.ok(Array.isArray(state.history), "7: panel state carries history");
  assert.ok("inFlight" in state, "7: panel state carries inFlight");
  console.log("PASS 7: PR #2 copy/formatter surface intact; panel state carries history");
}

{
  const tab = 108;
  setClaim(tab);
  await seedEntry(tab, "sent copy me");
  setAnnotationBehaviors(["ok"]);
  const res = await sandbox.sendQueuedAnnotations({ id: tab });
  assert.equal(res.ok, true, "8: send reports success");
  assert.equal(res.history?.snapshots?.length, 1, "8: success record carries snapshots");
  const snap = res.history.snapshots[0];
  assert.equal(snap.comment, "sent copy me", "8: snapshot comment");
  assert.equal(snap.page?.url, "https://example.com/", "8: snapshot page url");
  assert.equal(snap.element?.selector, "#x", "8: snapshot selector");
  assert.equal(snap.element?.className, "a b", "8: snapshot FULL className");
  assert.equal(snap.hasScreenshot, true, "8: snapshot screenshot flag, not bytes");
  assert.ok(!JSON.stringify(res.history).includes("data:image"), "8: no dataUrl bytes in history");
  const legacy = await annotationQueues.recordAttempt(scopeOf(tab), {
    attemptId: "a-legacy",
    timestamp: Date.now(),
    status: "sent",
    sentCount: 1,
    totalCount: 1,
    error: "",
    entryIds: ["old-id"],
  });
  assert.equal(JSON.stringify(legacy.snapshots), "[]", "8: legacy record normalizes to empty snapshots");
  const hostile = await annotationQueues.recordAttempt(scopeOf(tab), {
    attemptId: "a-hostile",
    timestamp: Date.now(),
    status: "failed",
    sentCount: 0,
    totalCount: 1,
    error: "boom",
    entryIds: ["h-1"],
    snapshots: [{ comment: "x", hasScreenshot: false, screenshot: { dataUrl: "data:image/png;base64,AAA" } }],
  });
  assert.ok(!JSON.stringify(hostile).includes("data:image"), "8: hostile dataUrl stripped");
  console.log("PASS 8: sent/failed attempts carry copyable snapshots; legacy records safe");
}

{
  const tab = 109;
  setClaim(tab);
  await seedEntry(tab, "watch me");
  fetchPlan.activity.push({
    status: 200,
    payload: {
      sessionId: "sess-109",
      activity: { sessionId: "sess-109", state: "working", since: "2026-11-20T06:00:00.000Z", detail: null },
    },
  });
  fetchPlan.activity.push({
    status: 200,
    payload: {
      sessionId: "sess-109",
      activity: { sessionId: "sess-109", state: "working", since: "2026-11-20T06:00:00.000Z", detail: null },
    },
  });
  const state = await sandbox.runMessageAction({ type: "panel_get_state" }, { id: tab }, {});
  assert.equal(state.activity?.state, "working", "9: panel state carries the agent activity state");
  assert.equal(state.activity?.since, "2026-11-20T06:00:00.000Z", "9: activity since passes through");
  assert.equal(state.activity?.sessionId, "sess-109", "9: activity names its chat");
  assert.equal(state.claim?.sessionId, "sess-109", "9: activity does not disturb the claim");
  assert.match(lastActivityUrl, /\/activity\?tabId=109$/, "9: probe targets the claimed tab");

  fetchPlan.activity.push(new Error("connection refused"));
  const down = await sandbox.runMessageAction({ type: "panel_get_state" }, { id: tab }, {});
  assert.equal(down.ok, true, "9: panel state ok when /activity throws");
  assert.equal(down.activity, null, "9: failed activity probe reports null");
  assert.equal(down.queue.length, 1, "9: queue still served when /activity throws");

  fetchPlan.activity.push({ status: 404, payload: { ok: false } });
  const missing = await sandbox.runMessageAction({ type: "panel_get_state" }, { id: tab }, {});
  assert.equal(missing.activity, null, "9: 404 activity reports null");

  const before = activityCalls;
  const unclaimed = await sandbox.runMessageAction({ type: "panel_get_state" }, { id: 999 }, {});
  assert.equal(unclaimed.activity, null, "9: unclaimed tab has no activity");
  assert.equal(activityCalls, before, "9: unclaimed tab issues no activity request");
  console.log("PASS 9: activity state reaches the panel and degrades to null when absent");
}

{
  const tab = 110;
  setClaim(tab, "sess-a");
  await seedEntry(tab, "for A");
  setClaim(tab, "sess-b");
  assert.equal(annotationQueues.list("sess-b").length, 0, "10: session B starts with an empty queue");
  assert.equal(annotationQueues.listHistory("sess-b").length, 0, "10: session B has no history");
  assert.equal(annotationQueues.list("sess-a").length, 1, "10: session A keeps its queue");
  const res = await sandbox.sendQueuedAnnotations({ id: tab });
  assert.equal(res.ok, true, "10: send reports ok");
  assert.equal(res.sent, 0, "10: nothing sent for session B");
  assert.equal(annotationQueues.list("sess-a").length, 1, "10: session A queue untouched by B's send");
  console.log("PASS 10: queue + history are scoped per session");
}

{
  const tab = 111;
  setClaim(tab, "sess-target-mode");
  const subId = await seedEntry(tab, "sub me", { targetMode: "subagent" });
  const legacyId = await seedEntry(tab, "legacy");
  const junkId = await seedEntry(tab, "junk mode", { targetMode: "fork" });
  const rows = annotationQueues.list(scopeOf(tab));
  const sub = rows.find((e) => e.id === subId);
  const legacy = rows.find((e) => e.id === legacyId);
  const junk = rows.find((e) => e.id === junkId);
  assert.equal(sub?.targetMode, "subagent", "11: subagent targetMode stored");
  assert.equal(legacy?.targetMode, "main", "11: missing targetMode defaults to main");
  assert.equal(junk?.targetMode, "main", "11: fork targetMode coerced to main");
  assert.equal(typeof sandbox.normalizeTargetMode, "function", "11: normalizeTargetMode exported");
  assert.equal(sandbox.normalizeTargetMode("subagent"), "subagent", "11: subagent kept");
  assert.equal(sandbox.normalizeTargetMode(undefined), "main", "11: undefined -> main");
  const summary = sandbox.toQueueSummary(sub);
  assert.equal(summary.targetMode, "subagent", "11: summary exposes targetMode");
  console.log("PASS 11: queue targetMode stored, defaulted, and summarized");
}

{
  const tab = 112;
  ensureTargetCalls = [];
  annotationBodies = [];
  setEnsureTargetBehaviors([]);
  setAnnotationBehaviors([]);
  setClaim(tab, "sess-main-keep");
  await seedEntry(tab, "main note");
  await seedEntry(tab, "sub note", { targetMode: "subagent" });
  setEnsureTargetBehaviors([{ status: 501, payload: { ok: false, error: "no sub api" } }]);
  const res = await sandbox.sendQueuedAnnotations({ id: tab });
  assert.equal(res.ok, false, "12: mixed send not ok when sub ensure fails");
  assert.equal(res.sent, 1, "12: main item still delivered");
  const left = annotationQueues.list(scopeOf(tab));
  assert.equal(left.length, 1, "12: sub item remains queued");
  assert.equal(left[0].targetMode, "subagent", "12: remaining is sub");
  assert.equal(claimedTabs.get(tab).sessionId, "sess-main-keep", "12: claim stays on main");
  console.log("PASS 12: sub ensure failure keeps sub items; main can complete; claim stays main");
}

{
  const tab = 113;
  ensureTargetCalls = [];
  annotationBodies = [];
  setEnsureTargetBehaviors([]);
  setAnnotationBehaviors([]);
  setClaim(tab, "sess-sub-fail");
  await seedEntry(tab, "sub note", { targetMode: "subagent" });
  setEnsureTargetBehaviors([{ status: 501, payload: { ok: false, error: "no sub api" } }]);
  const res = await sandbox.sendQueuedAnnotations({ id: tab });
  assert.equal(res.ok, false, "13: sub ensure fail is not ok");
  assert.equal(res.sent, 0, "13: nothing delivered");
  const left = annotationQueues.list(scopeOf(tab));
  assert.equal(left.length, 1, "13: sub item remains");
  assert.equal(left[0].targetMode, "subagent", "13: not rewritten to main");
  assert.equal(annotationBodies.length, 0, "13: no annotation posted to main");
  console.log("PASS 13: subagent ensure failure does not post to main");
}

{
  const tab = 114;
  ensureTargetCalls = [];
  annotationBodies = [];
  setEnsureTargetBehaviors([]);
  setAnnotationBehaviors([]);
  setClaim(tab, "sess-shared-sub");
  await seedEntry(tab, "sub a", { targetMode: "subagent" });
  await seedEntry(tab, "sub b", { targetMode: "subagent" });
  const res = await sandbox.sendQueuedAnnotations({ id: tab });
  assert.equal(res.ok, true, "14: shared sub send ok");
  assert.equal(res.sent, 1, "14: first sub item delivered");
  assert.equal(res.waiting, 1, "14: second sub item waits");
  assert.equal(ensureTargetCalls.length, 1, "14: one shared ensure-target for sub");
  assert.equal(annotationBodies.length, 1, "14: one annotation post before completion");
  assert.ok(annotationBodies.every((b) => b?.sessionId === "target-subagent-1"), "14: both posts use shared sub id");
  assert.equal(JSON.stringify(annotationQueues.listHistory(scopeOf(tab))[0].targetSessionIds), JSON.stringify(["target-subagent-1"]), "14: sub-only batch tracks only its delivered target");
  assert.equal(claimedTabs.get(tab).sessionId, "sess-shared-sub", "14: claim remains main");
  assert.ok(claimedTabs.get(tab).trackedSessionIds.includes("target-subagent-1"), "14: tracks sub session");
  const done = { status: 200, payload: {
    activity: { state: "done", updatedAt: Date.now() + 1000, instanceId: "plugin-test", executionId: 1 }
  } };
  fetchPlan.activity = Array(8).fill(done);
  await sandbox.runMessageAction({ type: "panel_get_state" }, { id: tab });
  fetchPlan.activity = [];
  assert.equal(ensureTargetCalls.length, 1, "14: queued note reuses its sub target");
  assert.equal(annotationBodies.length, 2, "14: second post follows completion");
  assert.equal(annotationBodies[1].sessionId, "target-subagent-1");
  console.log("PASS 14: Sub delivers one note at a time and reuses the same target");
}

{
  const tab = 116;
  claimBodies = [];
  annotationBodies = [];
  ensureTargetCalls = [];
  setEnsureTargetBehaviors([]);
  setAnnotationBehaviors([]);
  setClaim(tab, "sess-heart");
  claimedTabs.get(tab).trackedSessionIds = ["ses_sub_keep"];
  await seedEntry(tab, "sub", { targetMode: "subagent" });
  await sandbox.sendQueuedAnnotations({ id: tab });
  const claim = claimedTabs.get(tab);
  assert.equal(claim.sessionId, "sess-heart", "15: main claim kept");
  assert.ok(claim.trackedSessionIds.includes("target-subagent-1"), "15: tracks delivered sub");
  assert.equal(typeof sandbox.claimRequestBody, "function", "15: claimRequestBody available");
  const body = sandbox.claimRequestBody(tab, claim.sessionId, claim);
  assert.ok(body.trackedSessionIds.includes("target-subagent-1"), "15: heartbeat body carries tracked ids");
  console.log("PASS 15: trackedSessionIds survive claim body for activity polling");
}

{
  const tab = 118;
  annotationBodies = [];
  setClaim(tab, "sess-old-plugin");
  await seedEntry(tab, "keep queued until plugin restarts");
  fetchPlan.activity = [{ status: 200, payload: { activity: null } }];
  const res = await sandbox.sendQueuedAnnotations({ id: tab });
  assert.equal(res.ok, false, "16: old plugin cannot provide a safe execution baseline");
  assert.match(res.error, /Restart the OpenCode plugin/, "16: response explains the required restart");
  assert.equal(annotationBodies.length, 0, "16: send is not delivered without a baseline");
  assert.equal(annotationQueues.list(scopeOf(tab)).length, 1, "16: queued annotation stays available");
  console.log("PASS 16: missing execution signal keeps send queued until plugin restart");
}

{
  const tab = 120;
  annotationBodies = [];
  setClaim(tab, "sess-serialized");
  await seedEntry(tab, "first batch");
  const first = await sandbox.sendQueuedAnnotations({ id: tab });
  assert.equal(first.ok, true, "17: first batch sends");
  await seedEntry(tab, "second Main batch");
  await seedEntry(tab, "independent Sub batch", { targetMode: "subagent" });
  const second = await sandbox.sendQueuedAnnotations({ id: tab });
  assert.equal(second.ok, true, "17: a busy Main does not fail a mixed send");
  assert.equal(second.waiting, 1, "17: only the Main note waits");
  assert.equal(second.sent, 1, "17: Sub sends immediately");
  assert.equal(annotationBodies.at(-1).sessionId, "target-subagent-1");
  assert.equal(annotationQueues.list(scopeOf(tab))[0].waitingToSend, true);
  await seedEntry(tab, "unsent draft added later");
  const done = { status: 200, payload: {
    activity: { state: "done", updatedAt: new Date(Date.now() + 1000).toISOString(), instanceId: "plugin-test", executionId: 1 }
  } };
  fetchPlan.activity = Array(5).fill(done);
  const panel = await sandbox.runMessageAction({ type: "panel_get_state" }, { id: tab }, {});
  fetchPlan.activity = [];
  assert.equal(annotationBodies.at(-1).annotation.comment, "second Main batch");
  assert.equal(panel.queue.length, 1, "17: automatic retry sends only the requested entry");
  assert.equal(panel.queue[0].comment, "unsent draft added later");
  console.log("PASS 17: Sub sends immediately while Main retries after completion");
}

{
  const tab = 190;
  setClaim(tab, "sess-pasted-image");
  const attachment = [
    { number: 1, dataUrl: "data:image/png;base64,AAAB" },
    { number: 3, dataUrl: "data:image/jpeg;base64,AAAC" }
  ];
  const id = await seedEntry(tab, "Compare [IMG #1] and [IMG #3]", { attachment });
  const queued = annotationQueues.list(scopeOf(tab)).find((entry) => entry.id === id);
  assert.equal(queued.hasAttachment, true);
  assert.equal(queued.attachment, undefined, "image bytes stay out of queue metadata");
  await sandbox.sweepOrphanQueuedScreenshots();
  annotationBodies = [];
  setAnnotationBehaviors([new Error("connection refused"), "ok"]);
  const failed = await sandbox.sendQueuedAnnotations({ id: tab });
  assert.equal(failed.ok, false);
  assert.equal(annotationQueues.list(scopeOf(tab)).length, 1);
  const sent = await sandbox.sendQueuedAnnotations({ id: tab });
  assert.equal(sent.ok, true);
  assert.deepEqual(JSON.parse(JSON.stringify(annotationBodies.at(-1).annotation.attachment)), attachment);
  assert.equal(annotationBodies.at(-1).annotation.screenshot.dataUrl, "data:image/png;base64,AAA");
  assert.equal(sent.history.snapshots[0].hasAttachment, true);
  console.log("PASS: numbered pasted images survive retry and accompany the original screenshot");
}


{
  const tab = 122;
  annotationBodies = [];
  setClaim(tab, "sess-partial-serial");
  await seedEntry(tab, "delivered prompt");
  await seedEntry(tab, "retry prompt");
  setAnnotationBehaviors(["ok"]);
  const first = await sandbox.sendQueuedAnnotations({ id: tab });
  assert.equal(first.ok, true, "18: first note is sent");
  assert.equal(first.history.targetTaskCounts?.["sess-partial-serial"], 1, "18: partial record tracks delivered prompt count");
  setAnnotationBehaviors([]);
  const retry = await sandbox.sendQueuedAnnotations({ id: tab });
  assert.equal(retry.ok, true, "18: retry is accepted while the delivered prompt finishes");
  assert.equal(retry.waiting, 1, "18: target keeps serialization lock");
  assert.equal(annotationBodies.length, 1, "18: retry cannot post the second note while the first is unresolved");
  assert.equal(annotationQueues.list(scopeOf(tab)).length, 1, "18: retry prompt remains queued");
  console.log("PASS 18: pending work prevents a second HTTP delivery to the same target");
}

{
  const tab = 124;
  annotationBodies = [];
  setClaim(tab, "sess-external-busy");
  await seedEntry(tab, "wait for external run");
  fetchPlan.activity = [{
    status: 200,
    payload: {
      activity: { state: "working", updatedAt: new Date().toISOString(), instanceId: "plugin-test", executionId: 4 },
      activityInstanceId: "plugin-test",
      executionId: 4
    }
  }];
  const res = await sandbox.sendQueuedAnnotations({ id: tab });
  assert.equal(res.ok, true, "19: busy external target defers delivery");
  assert.equal(res.waiting, 1, "19: busy target records the waiting note");
  assert.equal(annotationBodies.length, 0, "19: busy target receives no new annotation");
  assert.equal(annotationQueues.list(scopeOf(tab)).length, 1, "19: queued annotation remains available");
  console.log("PASS 19: active OpenCode work blocks ambiguous batch delivery");
}

function queuedKeysFor(scope) {
  return Array.from(fakeIndexedDB.rows.keys()).filter((rowKey) => {
    const parsed = JSON.parse(rowKey);
    return parsed[0] === scope && parsed[1] === "queued";
  });
}

async function flush() {
  await new Promise((resolve) => setTimeout(resolve, 0));
}

{
  const store = createAnnotationQueueStore();
  await store.restore();
  await store.add("sess-restart", seedEntryBody("restart-1"));
  const sessionKeys = Object.keys(sessionData);
  assert.ok(!sessionKeys.includes("opencodeChromeAnnotationQueues"), "queue metadata is not written to storage.session");
  assert.ok(!sessionKeys.includes("opencodeChromeAnnotationSendHistory"), "send history is not written to storage.session");
  assert.ok(!sessionKeys.includes("opencodeChromeAnnotationInFlightSends"), "in-flight markers are not written to storage.session");
  assert.ok(!sessionKeys.includes("opencodeChromeAnnotationClaims"), "claims are not written to storage.session");
  const fresh = createAnnotationQueueStore();
  await fresh.restore();
  const list = fresh.list("sess-restart");
  assert.equal(list.length, 1, "queue survives a fresh restore");
  assert.equal(list[0].comment, "restart-1");
  console.log("PASS 20: annotation queue survives a fresh restore from storage.local");
}

{
  await doneReplayStore.saveQueued("sess-q", "e1", "data:image/png;base64,BBB");
  assert.equal(await doneReplayStore.loadQueued("sess-q", "e1"), "data:image/png;base64,BBB", "21: queued screenshot loads back");
  const storedRow = fakeIndexedDB.rows.get(JSON.stringify(["sess-q", "queued", "e1"]));
  assert.equal(storedRow.scope, "sess-q", "21: row carries the scope");
  assert.equal(storedRow.attemptId, "queued", "21: row carries the reserved attempt id");
  assert.equal(storedRow.entryId, "e1", "21: row carries the entry id");
  assert.equal(storedRow.dataUrl, "data:image/png;base64,BBB", "21: row carries the bytes");
  const rows = await doneReplayStore.listQueued();
  const queuedRow = rows.find((row) => row.scope === "sess-q" && row.entryId === "e1");
  assert.ok(queuedRow, "21: listQueued finds the queued row");
  assert.equal(queuedRow.attemptId, "queued", "21: queued row carries the reserved attempt id");
  assert.equal((await doneReplayStore.listByAttempt("attempt-other")).length, 0, "21: listByAttempt filters other attempts");
  await doneReplayStore.deleteQueued("sess-q", "e1");
  assert.equal(await doneReplayStore.loadQueued("sess-q", "e1"), null, "21: deleted queued row loads null");
  console.log("PASS 21: replay store queues screenshots under the reserved attempt id");
}

{
  const store = createAnnotationQueueStore();
  await store.restore();
  await store.add("sess-bytes", seedEntryBody("with shot"));
  const serialized = JSON.stringify(localData.opencodeChromeAnnotationQueues);
  assert.ok(!serialized.includes("data:image/png;base64,AAA"), "22: dataUrl must not live in chrome.storage");
  const listed = store.list("sess-bytes");
  assert.equal(listed.length, 1, "22: queue holds the entry");
  const row = fakeIndexedDB.rows.get(JSON.stringify(["sess-bytes", "queued", listed[0].id]));
  assert.ok(row, "22: byte saved under queued key");
  assert.equal(row.attemptId, "queued", "22: queued row carries the reserved attempt id");
  assert.equal(row.dataUrl, "data:image/png;base64,AAA", "22: queued row carries the bytes");
  console.log("PASS 22: queued bytes go to IndexedDB; metadata carries no dataUrl");
}

{
  const store = createAnnotationQueueStore();
  await store.restore();
  fakeIndexedDB.failNextPut(new Error("disk full"));
  await assert.rejects(
    store.add("sess-fail", seedEntryBody("boom")),
    /disk full/,
    "23: enqueue rejects when the byte save fails"
  );
  assert.equal(store.list("sess-fail").length, 0, "23: failed enqueue leaves no queue entry");
  for (const rowKey of fakeIndexedDB.rows.keys())
    assert.ok(!rowKey.includes("sess-fail"), "23: failed enqueue leaves no byte rows");
  const retriedId = await store.add("sess-fail", seedEntryBody("boom"));
  assert.ok(retriedId, "23: failure hook is one-shot; next enqueue succeeds");
  assert.equal(store.list("sess-fail").length, 1, "23: retry after failure lands in the queue");
  console.log("PASS 23: failed byte save rolls back to no metadata and no bytes");
}

{
  const store = createAnnotationQueueStore();
  await store.restore();
  const id1 = await store.add("sess-del1", seedEntryBody("first"));
  const id2 = await store.add("sess-del1", seedEntryBody("second"));
  assert.ok(fakeIndexedDB.rows.has(JSON.stringify(["sess-del1", "queued", id1])), "24 setup: first byte row exists");
  assert.ok(fakeIndexedDB.rows.has(JSON.stringify(["sess-del1", "queued", id2])), "24 setup: second byte row exists");
  const removed = await store.remove("sess-del1", id1);
  await flush();
  assert.equal(removed, true, "24: remove reports true");
  assert.ok(!fakeIndexedDB.rows.has(JSON.stringify(["sess-del1", "queued", id1])), "24: removed entry's byte row is gone");
  assert.ok(fakeIndexedDB.rows.has(JSON.stringify(["sess-del1", "queued", id2])), "24: other entry's byte row REMAINS");
  assert.equal(queuedKeysFor("sess-del1").length, 1, "24: exactly one queued row left");
  console.log("PASS 24: remove drops the removed entry's queued bytes and keeps the rest");
}

{
  const store = createAnnotationQueueStore();
  await store.restore();
  const id1 = await store.add("sess-del2", seedEntryBody("one"));
  const id2 = await store.add("sess-del2", seedEntryBody("two"));
  await doneReplayStore.save("sess-keep", "attempt-x", "e9", "data:image/png;base64,ZZZ");
  assert.equal(queuedKeysFor("sess-del2").length, 2, "25 setup: two queued rows exist");
  const cleared = await store.clear("sess-del2");
  await flush();
  assert.equal(cleared, true, "25: clear reports true");
  assert.equal(queuedKeysFor("sess-del2").length, 0, "25: both queued rows gone");
  assert.ok(fakeIndexedDB.rows.has(JSON.stringify(["sess-keep", "attempt-x", "e9"])), "25: unrelated scope's HISTORY row untouched");
  console.log("PASS 25: clear drops queued bytes for the scope and leaves other rows alone");
}

{
  const store = createAnnotationQueueStore();
  await store.restore();
  const id1 = await store.add("sess-del3", seedEntryBody("only"));
  const taken = await store.take("sess-del3");
  await flush();
  assert.equal(taken.length, 1, "26: take returns the entries");
  assert.equal(taken[0].id, id1, "26: taken list matches the queue entry");
  assert.equal(queuedKeysFor("sess-del3").length, 0, "26: queued byte row gone after take");
  console.log("PASS 26: take hands over the entries and drops their queued bytes");
}

{
  const store = createAnnotationQueueStore();
  await store.restore();
  const id1 = await store.add("sess-del4", seedEntryBody("orphan me"));
  fakeIndexedDB.failNextDelete(new Error("delete exploded"));
  const removed = await store.remove("sess-del4", id1);
  await flush();
  assert.equal(removed, true, "27: removal succeeds despite byte-delete failure");
  assert.equal(store.list("sess-del4").length, 0, "27: entry is gone from the queue");
  assert.ok(fakeIndexedDB.rows.has(JSON.stringify(["sess-del4", "queued", id1])), "27: orphan byte row remains (sweep backstop covers it)");
  console.log("PASS 27: delete failure does not fail the removal; orphan row is tolerated");
}

{
  const store = createAnnotationQueueStore();
  await store.restore();
  const id = await store.add("sess-hyd", seedEntryBody("hydrate me"));
  const hydrated = await store.withScreenshots("sess-hyd", store.list("sess-hyd"));
  assert.equal(hydrated.length, 1, "28 setup: one entry hydrated");
  assert.equal(hydrated[0].screenshot?.mime, "image/png", "28: hydrated entry carries the mime");
  assert.equal(hydrated[0].screenshot?.dataUrl, "data:image/png;base64,AAA", "28: hydrated entry carries the dataUrl");
  assert.ok(!JSON.stringify(localData.opencodeChromeAnnotationQueues).includes("data:image/png;base64,AAA"), "28: stored metadata still carries no dataUrl");
  const stored = store.list("sess-hyd").find((e) => e.id === id);
  assert.equal(stored.screenshot, null, "28: hydration does not mutate stored metadata");
  const noShotId = await store.add("sess-hyd", { ...seedEntryBody("no shot"), screenshot: undefined });
  const mixed = await store.withScreenshots("sess-hyd", store.list("sess-hyd"));
  const noShot = mixed.find((e) => e.id === noShotId);
  assert.ok(!noShot.screenshot, "28: no-screenshot entry passes through unchanged");
  await doneReplayStore.deleteQueued("sess-hyd", id);
  const afterDelete = await store.withScreenshots("sess-hyd", store.list("sess-hyd"));
  const missing = afterDelete.find((e) => e.id === id);
  assert.ok(!missing.screenshot, "28: missing bytes hydrate to no screenshot");
  console.log("PASS 28: withScreenshots hydrates queued bytes without touching stored metadata");
}

{
  const tab = 126;
  annotationBodies = [];
  setClaim(tab, "sess-hydrated-send");
  const entryId = await seedEntry(tab, "hydrate on send");
  setAnnotationBehaviors(["ok"]);
  const res = await sandbox.sendQueuedAnnotations({ id: tab });
  assert.equal(res.ok, true, "29: send reports success");
  assert.equal(res.sent, 1, "29: entry delivered");
  assert.equal(annotationBodies.length, 1, "29: one annotation posted");
  assert.equal(annotationBodies[0].annotation.screenshot?.dataUrl, "data:image/png;base64,AAA", "29: POST body carries the hydrated screenshot bytes");
  const attemptId = annotationQueues.listHistory(scopeOf(tab))[0].attemptId;
  const archived = fakeIndexedDB.rows.get(JSON.stringify([scopeOf(tab), attemptId, entryId]));
  assert.equal(archived?.dataUrl, "data:image/png;base64,AAA", "29: bytes archived under the attempt key");
  await flush();
  assert.ok(!fakeIndexedDB.rows.has(JSON.stringify([scopeOf(tab), "queued", entryId])), "29: queued row purged after delivery");
  console.log("PASS 29: send hydrates bytes, archives them, then purges the queued row");
}

{
  const tab = 128;
  setClaim(tab, "sess-shots");
  const entryId = await seedEntry(tab, "shot for panel");
  const res = await sandbox.runMessageAction({ type: "queue_shots" }, { id: tab }, {});
  assert.equal(res.ok, true, "30: queue_shots ok");
  assert.equal(res.shots[entryId], "data:image/png;base64,AAA", "30: queue_shots hydrates the dataUrl");
  console.log("PASS 30: queue_shots serves hydrated bytes to the panel");
}

{
  const tab = 130;
  annotationBodies = [];
  setClaim(tab, "sess-missing-bytes");
  const intactId = await seedEntry(tab, "intact entry");
  const missingId = await seedEntry(tab, "missing bytes entry");
  await doneReplayStore.deleteQueued(scopeOf(tab), missingId);
  setAnnotationBehaviors(["ok"]);
  const res = await sandbox.sendQueuedAnnotations({ id: tab });
  assert.equal(res.ok, false, "31: send reports failure when bytes are missing");
  assert.equal(annotationBodies.length, 1, "31: only one annotation is posted");
  assert.equal(annotationBodies[0].annotation.comment, "intact entry", "31: delivered entry is the intact one");
  assert.equal(annotationBodies[0].annotation.screenshot?.dataUrl, "data:image/png;base64,AAA", "31: delivered entry carries its own bytes");
  const remaining = annotationQueues.list(scopeOf(tab));
  assert.equal(
    JSON.stringify(remaining.map((e) => e.id)),
    JSON.stringify([missingId]),
    "31: byte-less entry stays queued"
  );
  const hist = annotationQueues.listHistory(scopeOf(tab));
  assert.equal(hist.length, 1, "31: one attempt record");
  assert.equal(hist[0].status, "partial", "31: partial status with one delivered");
  assert.equal(hist[0].sentCount, 1, "31: sentCount covers the attempted entry");
  assert.equal(hist[0].totalCount, 1, "31: totalCount covers the attempted entry");
  assert.match(hist[0].error, /Screenshot is unavailable/, "31: error names the missing screenshot");
  assert.ok(!hist[0].entryIds.includes(missingId), "31: record entryIds exclude the byte-less entry");
  assert.ok(!fakeIndexedDB.rows.has(JSON.stringify([scopeOf(tab), hist[0].attemptId, missingId])), "31: byte-less entry is not archived under the attempt");
  await flush();
  assert.ok(!fakeIndexedDB.rows.has(JSON.stringify([scopeOf(tab), "queued", intactId])), "31: intact entry's queued row purged after delivery");
  console.log("PASS 31: missing screenshot bytes fail the entry instead of delivering silently");
}

{
  const tab = 132;
  annotationBodies = [];
  setClaim(tab, "sess-zero-bytes");
  const id1 = await seedEntry(tab, "no bytes one");
  const id2 = await seedEntry(tab, "no bytes two");
  await doneReplayStore.deleteQueued(scopeOf(tab), id1);
  await doneReplayStore.deleteQueued(scopeOf(tab), id2);
  setAnnotationBehaviors(["ok"]);
  const res = await sandbox.sendQueuedAnnotations({ id: tab });
  assert.equal(res.ok, false, "32: send reports failure when every entry lacks bytes");
  assert.equal(annotationBodies.length, 0, "32: nothing is delivered");
  const hist = annotationQueues.listHistory(scopeOf(tab));
  assert.equal(hist.length, 1, "32: one attempt record");
  assert.equal(hist[0].status, "failed", "32: status is failed with zero intact entries");
  assert.equal(hist[0].sentCount, 0, "32: sentCount is zero");
  assert.match(hist[0].error, /Screenshot is unavailable/, "32: error names the missing screenshots");
  const remaining = annotationQueues.list(scopeOf(tab));
  assert.equal(
    JSON.stringify(remaining.map((e) => e.id)),
    JSON.stringify([id1, id2]),
    "32: all entries remain queued for retry"
  );
  console.log("PASS 32: send with zero intact entries records a failed attempt and keeps the queue");
}

{
  const tab = 134;
  setClaim(tab, "sess-dead");
  const entryId = await seedEntry(tab, "doomed entry");
  await annotationQueues.setInFlight("sess-dead", {
    attemptId: "attempt-dead",
    timestamp: Date.now(),
    entryIds: [entryId],
    totalCount: 1,
  });
  await annotationQueues.recordAttempt("sess-dead", {
    attemptId: "a-dead",
    timestamp: Date.now(),
    status: "failed",
    sentCount: 0,
    totalCount: 1,
    error: "boom",
    entryIds: ["x"],
  });
  await doneReplayStore.save("sess-dead", "attempt-dead", "e-dead", "data:image/png;base64,DDD");
  assert.ok(fakeIndexedDB.rows.has(JSON.stringify(["sess-dead", "queued", entryId])), "33 setup: queued byte row exists");
  assert.ok(fakeIndexedDB.rows.has(JSON.stringify(["sess-dead", "attempt-dead", "e-dead"])), "33 setup: attempt byte row exists");
  fetchPlan.activity = [{
    status: 404,
    payload: { ok: false, error: "Session is closed or not available in this OpenCode instance" },
  }];
  const state = await sandbox.runMessageAction({ type: "panel_get_state" }, { id: tab }, {});
  assert.equal(state.ok, true, "33: panel_get_state survives the purge");
  assert.equal(claimedTabs.get(tab), undefined, "33: claim is purged");
  assert.equal(annotationQueues.list("sess-dead").length, 0, "33: queue is purged");
  assert.equal(annotationQueues.listHistory("sess-dead").length, 0, "33: history is purged");
  assert.equal(annotationQueues.getInFlight("sess-dead"), null, "33: in-flight is purged");
  for (const rowKey of fakeIndexedDB.rows.keys()) {
    const parsed = JSON.parse(rowKey);
    assert.ok(parsed[0] !== "sess-dead", "33: no IndexedDB rows remain for the dead scope");
  }
  assert.equal(state.claim, null, "33: state reports no claim");
  assert.equal(state.activity, null, "33: state reports no activity");
  assert.equal(state.queue.length, 0, "33: state reports an empty queue");
  assert.equal(state.inFlight, null, "33: state reports no in-flight send");
  console.log("PASS 33: 404 from /activity purges claim, queue, history, in-flight, and byte rows");
}

{
  const tab = 136;
  setClaim(tab, "sess-alive");
  const entryId = await seedEntry(tab, "kept entry");
  await annotationQueues.recordAttempt("sess-alive", {
    attemptId: "a-alive",
    timestamp: Date.now(),
    status: "failed",
    sentCount: 0,
    totalCount: 1,
    error: "boom",
    entryIds: ["x"],
  });
  await doneReplayStore.save("sess-alive", "attempt-alive", "e-alive", "data:image/png;base64,EEE");
  fetchPlan.activity = [new Error("connection refused")];
  const state = await sandbox.runMessageAction({ type: "panel_get_state" }, { id: tab }, {});
  assert.equal(state.ok, true, "34: panel_get_state survives an unreachable plugin");
  assert.equal(claimedTabs.get(tab)?.sessionId, "sess-alive", "34: claim survives");
  assert.equal(annotationQueues.list("sess-alive").length, 1, "34: queue survives");
  assert.equal(annotationQueues.listHistory("sess-alive").length, 1, "34: history survives");
  assert.ok(fakeIndexedDB.rows.has(JSON.stringify(["sess-alive", "queued", entryId])), "34: queued byte row survives");
  assert.ok(fakeIndexedDB.rows.has(JSON.stringify(["sess-alive", "attempt-alive", "e-alive"])), "34: attempt byte row survives");
  console.log("PASS 34: unreachable plugin keeps claim, queue, history, and byte rows");
}

{
  const tab = 138;
  annotationBodies = [];
  setClaim(tab, "sess-gone");
  const entryId = await seedEntry(tab, "entry for a gone session");
  fetchPlan.activity = [{
    status: 404,
    payload: { ok: false, error: "Session is closed or not available in this OpenCode instance" },
  }];
  const res = await sandbox.sendQueuedAnnotations({ id: tab });
  assert.equal(res.ok, false, "35: send reports failure for a gone session");
  assert.match(res.error, /session is gone/i, "35: error names the gone session");
  assert.equal(annotationBodies.length, 0, "35: no annotation is posted");
  assert.equal(
    JSON.stringify(annotationQueues.list("sess-gone").map((e) => e.id)),
    JSON.stringify([entryId]),
    "35: entry stays queued for the next panel open"
  );
  const hist = annotationQueues.listHistory("sess-gone");
  assert.equal(hist.length, 1, "35: one attempt record");
  assert.equal(hist[0].status, "failed", "35: history records the failed attempt");
  assert.equal(hist[0].sentCount, 0, "35: nothing was delivered");
  console.log("PASS 35: dead session send fails with clear copy and keeps the queue for purge");
}

{
  const liveId = await annotationQueues.add("sess-live", seedEntryBody("kept"));
  await doneReplayStore.saveQueued("sess-live", "orphan-id", "data:image/png;base64,ORPHAN");
  await doneReplayStore.saveQueued("sess-gone", "gone-id", "data:image/png;base64,GONE");
  assert.equal(typeof sandbox.sweepOrphanQueuedScreenshots, "function", "36: sweep is exported on the sandbox");
  const liveKey = JSON.stringify(["sess-live", "queued", liveId]);
  assert.ok(fakeIndexedDB.rows.has(liveKey), "36 setup: live entry's byte row exists");
  assert.ok(fakeIndexedDB.rows.has(JSON.stringify(["sess-live", "queued", "orphan-id"])), "36 setup: orphan row exists");
  assert.ok(fakeIndexedDB.rows.has(JSON.stringify(["sess-gone", "queued", "gone-id"])), "36 setup: dead scope's row exists");
  await sandbox.sweepOrphanQueuedScreenshots();
  await flush();
  assert.ok(fakeIndexedDB.rows.has(liveKey), "36: live entry's byte row REMAINS");
  assert.ok(!fakeIndexedDB.rows.has(JSON.stringify(["sess-live", "queued", "orphan-id"])), "36: orphan row (entryId in no queue) is GONE");
  assert.ok(!fakeIndexedDB.rows.has(JSON.stringify(["sess-gone", "queued", "gone-id"])), "36: dead scope's row is GONE");
  await sandbox.sweepOrphanQueuedScreenshots();
  await flush();
  assert.ok(fakeIndexedDB.rows.has(liveKey), "36: second pass is idempotent; live row still remains");
  assert.equal(annotationQueues.list("sess-live").length, 1, "36: sweep does not touch queue metadata");
  console.log("PASS 36: startup sweep removes orphaned queued rows and keeps referenced ones");
}

{
  const tab = 140;
  setClaim(tab, "sess-recrop-grow");
  const oldElement = {
    selector: "#x", domPath: "html > body > div > span", tag: "span", role: "",
    text: "hi", ariaLabel: null, id: null, className: "a b",
    rect: { x: 1, y: 2, width: 3, height: 4 }
  };
  const parentElement = {
    selector: "#card", domPath: "html > body > div", tag: "div", role: "",
    text: "card", ariaLabel: null, id: "card", className: "",
    rect: { x: 0, y: 0, width: 30, height: 40 }
  };
  const entryId = await seedEntry(tab, "grow me", { element: oldElement, elementStack: [] });
  setTab(tab, "https://example.com/page");
  setScriptBehaviors([
    { describe: { found: true, element: parentElement } },
    { crop: "data:image/png;base64,CROP" },
  ]);
  const res = await sandbox.runMessageAction(
    { type: "update_queue_element", id: entryId, direction: "grow" },
    { id: tab, url: "https://example.com/page", windowId: 7 },
    {}
  );
  assert.equal(res.ok, true, "37: grow reports ok");
  assert.equal(res.moved, true, "37: grow reports moved");
  assert.deepEqual(res.element, parentElement, "37: response carries the new element");
  assert.equal(res.previewUrl, "data:image/png;base64,CROP", "37: response carries the cropped preview");
  const entry = annotationQueues.list(scopeOf(tab)).find((e) => e.id === entryId);
  assert.deepEqual(entry.element, parentElement, "37: entry element replaced from the page payload");
  assert.equal(entry.elementStack.length, 1, "37: stack gained one entry");
  assert.deepEqual(entry.elementStack[0], oldElement, "37: stack holds the previous element");
  const row = fakeIndexedDB.rows.get(JSON.stringify([scopeOf(tab), "queued", entryId]));
  assert.equal(row.dataUrl, "data:image/png;base64,CROP", "37: bytes overwritten at the SAME queued key");
  assert.equal(entry.comment, "grow me", "37: comment untouched");
  assert.equal(entry.hasScreenshot, true, "37: screenshot flag kept");
  assert.equal(historyJson(tab), "[]", "37: history untouched");
  console.log("PASS 37: grow re-locates, re-crops, and replaces element + bytes bytes-first");
}

{
  const tab = 142;
  setClaim(tab, "sess-recrop-shrink");
  const restoredElement = {
    selector: "#x", domPath: "html > body > div > span", tag: "span", role: "",
    text: "hi", ariaLabel: null, id: null, className: "a b",
    rect: { x: 1, y: 2, width: 3, height: 4 }
  };
  const grownElement = {
    selector: "#card", domPath: "html > body > div", tag: "div", role: "",
    text: "card", ariaLabel: null, id: "card", className: "",
    rect: { x: 0, y: 0, width: 30, height: 40 }
  };
  const entryId = await seedEntry(tab, "shrink me", {
    element: grownElement,
    elementStack: [restoredElement],
  });
  setTab(tab, "https://example.com/page");
  setScriptBehaviors([{ crop: "data:image/png;base64,SHRUNK" }]);
  const res = await sandbox.runMessageAction(
    { type: "update_queue_element", id: entryId, direction: "shrink" },
    { id: tab, url: "https://example.com/page", windowId: 7 },
    {}
  );
  assert.equal(res.ok, true, "38: shrink reports ok");
  assert.equal(res.moved, true, "38: shrink reports moved");
  assert.deepEqual(res.element, restoredElement, "38: response carries the restored element");
  assert.equal(res.previewUrl, "data:image/png;base64,SHRUNK", "38: response carries the re-cropped preview");
  const entry = annotationQueues.list(scopeOf(tab)).find((e) => e.id === entryId);
  assert.deepEqual(entry.element, restoredElement, "38: element restored from the stack");
  assert.deepEqual(entry.elementStack, [], "38: stack emptied by the pop");
  const row = fakeIndexedDB.rows.get(JSON.stringify([scopeOf(tab), "queued", entryId]));
  assert.equal(row.dataUrl, "data:image/png;base64,SHRUNK", "38: bytes re-cropped at the same queued key");
  assert.equal(entry.comment, "shrink me", "38: comment untouched");
  console.log("PASS 38: shrink restores the popped element and re-crops without page lookup");
}

{
  const tab = 144;
  setClaim(tab, "sess-recrop-gone");
  const oldElement = {
    selector: "#gone", domPath: "html > body > div", tag: "div", role: "",
    text: "", ariaLabel: null, id: null, className: "",
    rect: { x: 0, y: 0, width: 10, height: 10 }
  };
  const entryId = await seedEntry(tab, "gone element", {
    element: oldElement,
    elementStack: [{ selector: "#child", tag: "span" }],
  });
  setScriptBehaviors([{ describe: { found: false } }]);
  await assert.rejects(
    sandbox.runMessageAction(
      { type: "update_queue_element", id: entryId, direction: "grow" },
      { id: tab, url: "https://example.com/page", windowId: 7 },
      {}
    ),
    /Original element is gone from the page/,
    "39: gone element throws the not-found error"
  );
  const entry = annotationQueues.list(scopeOf(tab)).find((e) => e.id === entryId);
  assert.deepEqual(entry.element, oldElement, "39: element untouched");
  assert.equal(entry.elementStack.length, 1, "39: stack untouched");
  assert.equal(
    fakeIndexedDB.rows.get(JSON.stringify([scopeOf(tab), "queued", entryId])).dataUrl,
    "data:image/png;base64,AAA",
    "39: bytes untouched"
  );
  console.log("PASS 39: element gone leaves the entry and its bytes untouched");
}

{
  const tab = 146;
  setClaim(tab, "sess-recrop-url");
  const entryId = await seedEntry(tab, "wrong page", {
    element: { selector: "#x", tag: "span" },
  });
  await assert.rejects(
    sandbox.runMessageAction(
      { type: "update_queue_element", id: entryId, direction: "grow" },
      { id: tab, url: "https://other.example.net/page", windowId: 7 },
      {}
    ),
    /The page has changed since the annotation was added\./,
    "40: origin mismatch throws the page-changed error"
  );
  const entry = annotationQueues.list(scopeOf(tab)).find((e) => e.id === entryId);
  assert.equal(entry.element.selector, "#x", "40: element untouched");
  assert.equal(
    fakeIndexedDB.rows.get(JSON.stringify([scopeOf(tab), "queued", entryId])).dataUrl,
    "data:image/png;base64,AAA",
    "40: bytes untouched"
  );
  await assert.rejects(
    sandbox.runMessageAction(
      { type: "update_queue_element", id: entryId, direction: "shrink" },
      { id: tab, url: "https://other.example.net/page", windowId: 7 },
      {}
    ),
    /The page has changed since the annotation was added\./,
    "40: shrink is guarded by the same origin check"
  );
  const fileId = await seedEntry(tab, "local file", {
    page: { url: "file:///a.html", title: "Local" },
    element: { selector: "#x", tag: "span" },
  });
  await assert.rejects(
    sandbox.runMessageAction(
      { type: "update_queue_element", id: fileId, direction: "grow" },
      { id: tab, url: "file:///b.html", windowId: 7 },
      {}
    ),
    /The page has changed since the annotation was added\./,
    "40: two different file:// URLs are a mismatch (null origins are not both-pass)"
  );
  setTab(tab, "file:///a.html");
  setScriptBehaviors([
    { describe: { found: true, element: { selector: "#card", tag: "div", rect: { x: 0, y: 0, width: 4, height: 4 } } } },
    { crop: "data:image/png;base64,FILE" },
  ]);
  const fileOk = await sandbox.runMessageAction(
    { type: "update_queue_element", id: fileId, direction: "grow" },
    { id: tab, url: "file:///a.html", windowId: 7 },
    {}
  );
  assert.equal(fileOk.moved, true, "40: identical file:// URL strings match and the move proceeds");
  console.log("PASS 40: origin mismatch guards both directions and leaves the entry untouched");
}

{
  const tab = 148;
  setClaim(tab, "sess-recrop-boundary");
  const oldElement = {
    selector: "#x", domPath: "html > body > div", tag: "div", role: "",
    text: "", ariaLabel: null, id: null, className: "",
    rect: { x: 0, y: 0, width: 10, height: 10 }
  };
  const entryId = await seedEntry(tab, "at the top", { element: oldElement, elementStack: [] });
  setScriptBehaviors([{ describe: { found: false, boundary: true } }]);
  const res = await sandbox.runMessageAction(
    { type: "update_queue_element", id: entryId, direction: "grow" },
    { id: tab, url: "https://example.com/page", windowId: 7 },
    {}
  );
  assert.equal(res.ok, true, "41: boundary grow is a success");
  assert.equal(res.moved, false, "41: boundary grow reports moved false");
  assert.equal(res.element, undefined, "41: boundary grow carries no element");
  const entry = annotationQueues.list(scopeOf(tab)).find((e) => e.id === entryId);
  assert.deepEqual(entry.element, oldElement, "41: element untouched");
  assert.deepEqual(entry.elementStack, [], "41: stack untouched");
  assert.equal(
    fakeIndexedDB.rows.get(JSON.stringify([scopeOf(tab), "queued", entryId])).dataUrl,
    "data:image/png;base64,AAA",
    "41: bytes untouched (no capture on the boundary path)"
  );
  console.log("PASS 41: documentElement boundary is a no-op success that touches nothing");
}

{
  const tab = 150;
  setClaim(tab, "sess-recrop-empty");
  const entryId = await seedEntry(tab, "cannot shrink", {
    element: { selector: "#x", tag: "span" },
    elementStack: [],
  });
  setTab(tab, "https://example.com/page");
  await assert.rejects(
    sandbox.runMessageAction(
      { type: "update_queue_element", id: entryId, direction: "shrink" },
      { id: tab, url: "https://example.com/page", windowId: 7 },
      {}
    ),
    /Nothing earlier to shrink back to\./,
    "42: shrink on an empty stack throws"
  );
  const entry = annotationQueues.list(scopeOf(tab)).find((e) => e.id === entryId);
  assert.equal(entry.element.selector, "#x", "42: element untouched");
  assert.deepEqual(entry.elementStack, [], "42: stack untouched");
  assert.equal(
    fakeIndexedDB.rows.get(JSON.stringify([scopeOf(tab), "queued", entryId])).dataUrl,
    "data:image/png;base64,AAA",
    "42: bytes untouched"
  );
  console.log("PASS 42: shrink with an empty stack throws and leaves the entry untouched");
}

{
  const tab = 152;
  setClaim(tab, "sess-recrop-area");
  const entryId = await seedEntry(tab, "area pick", {
    element: { selector: "rect-1", tag: "region" },
  });
  setTab(tab, "https://example.com/page");
  await assert.rejects(
    sandbox.runMessageAction(
      { type: "update_queue_element", id: entryId, direction: "grow" },
      { id: tab, url: "https://example.com/page", windowId: 7 },
      {}
    ),
    /Only element picks can be re-cropped\./,
    "43: area-tag entries cannot be re-cropped"
  );
  const entry = annotationQueues.list(scopeOf(tab)).find((e) => e.id === entryId);
  assert.equal(entry.element.tag, "region", "43: element untouched");
  assert.equal(
    fakeIndexedDB.rows.get(JSON.stringify([scopeOf(tab), "queued", entryId])).dataUrl,
    "data:image/png;base64,AAA",
    "43: bytes untouched"
  );
  console.log("PASS 43: area-tag entries are rejected before any page work");
}

{
  const store = createAnnotationQueueStore();
  await store.restore();
  const seedElement = { selector: "#a", tag: "div", rect: { x: 1, y: 1, width: 2, height: 2 } };
  const seedStack = [{ selector: "#b", tag: "span" }];
  const id = await store.add("sess-rollback", {
    ...seedEntryBody("rollback me"),
    element: seedElement,
    elementStack: seedStack,
  });
  failNextLocalSet(new Error("quota exceeded"));
  await assert.rejects(
    store.replaceElement("sess-rollback", id, {
      element: { selector: "#z", tag: "section" },
      elementStack: [seedElement],
    }),
    /quota exceeded/,
    "44: replaceElement propagates the metadata save failure"
  );
  const entry = store.list("sess-rollback").find((e) => e.id === id);
  assert.deepEqual(entry.element, seedElement, "44: element restored after the failed save");
  assert.deepEqual(entry.elementStack, seedStack, "44: stack restored after the failed save");
  assert.equal(await store.replaceElement("sess-rollback", id, { element: null, elementStack: [] }), false, "44: non-object element patch is rejected without mutating");
  assert.equal(await store.replaceElement("sess-rollback", id, { element: seedElement, elementStack: "nope" }), false, "44: non-array stack patch is rejected without mutating");
  assert.equal(entry.element.selector, "#a", "44: guard rejections left the element alone");
  assert.deepEqual(entry.elementStack, seedStack, "44: guard rejections left the stack alone");
  console.log("PASS 44: replaceElement rolls back on save failure and rejects malformed patches");
}

{
  const tab = 154;
  setClaim(tab, "sess-recrop-nobytes");
  const entryId = await seedEntry(tab, "no screenshot", {
    element: { selector: "#x", tag: "span" },
    screenshot: undefined,
  });
  setTab(tab, "https://example.com/page");
  await assert.rejects(
    sandbox.runMessageAction(
      { type: "update_queue_element", id: entryId, direction: "grow" },
      { id: tab, url: "https://example.com/page", windowId: 7 },
      {}
    ),
    /Only element picks can be re-cropped\./,
    "45: metadata-only entries cannot be re-cropped"
  );
  assert.equal(
    fakeIndexedDB.rows.has(JSON.stringify([scopeOf(tab), "queued", entryId])),
    false,
    "45: no byte row was created for the metadata-only entry"
  );
  console.log("PASS 45: entries without screenshot bytes are rejected before any write");
}

{
  const tab = 156;
  setClaim(tab, "sess-recrop-removed");
  const entryId = await seedEntry(tab, "removed mid-flight");
  setTab(tab, "https://example.com/page");
  setScriptBehaviors([
    { describe: { found: true, element: { selector: "#card", tag: "div", rect: { x: 0, y: 0, width: 4, height: 4 } } } },
    () => {
      annotationQueues.remove(scopeOf(tab), entryId);
      return [{ result: "data:image/png;base64,LATE" }];
    },
  ]);
  await assert.rejects(
    sandbox.runMessageAction(
      { type: "update_queue_element", id: entryId, direction: "grow" },
      { id: tab, url: "https://example.com/page", windowId: 7 },
      {}
    ),
    /This annotation is no longer in the queue\./,
    "46: entry removed mid-flight reports the failure instead of a move"
  );
  assert.equal(annotationQueues.list(scopeOf(tab)).length, 0, "46: the removed entry stays removed");
  console.log("PASS 46: replaceElement returning false fails the message instead of reporting a move");
}

console.log("\nAll send-loss proofs passed: failed sends never drop entries.");
