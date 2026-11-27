"use strict";

function createClaimsStore() {
  const claims = new Map;
  const storageKey = "opencodeChromeAnnotationClaims";
  function storage() {
    return chrome.storage?.local || chrome.storage?.session;
  }
  async function save() {
    const area = storage();
    if (!area)
      return;
    await area.set({
      [storageKey]: Array.from(claims.entries())
    });
  }
  return {
    async restore() {
      const area = storage();
      if (!area)
        return;
      const result = await area.get(storageKey);
      const entries = Array.isArray(result?.[storageKey]) ? result[storageKey] : [];
      claims.clear();
      for (const [tabId, claim] of entries) {
        if (Number.isFinite(Number(tabId)) && claim?.sessionId && claim?.baseUrl) {
          claims.set(Number(tabId), claim);
        }
      }
    },
    get(tabId) {
      if (tabId === undefined)
        return;
      return claims.get(tabId);
    },
    set(tabId, claim) {
      claims.set(tabId, claim);
      save().catch(() => {});
    },
    delete(tabId) {
      if (tabId === undefined)
        return false;
      const deleted = claims.delete(tabId);
      if (deleted)
        save().catch(() => {});
      return deleted;
    },
    entries() {
      return claims.entries();
    },
    values() {
      return claims.values();
    },
    size() {
      return claims.size;
    }
  };
}

var MAX_SEND_HISTORY_PER_TAB = 20;
var QUEUED_SCREENSHOT_ATTEMPT_ID = "queued";
function createDoneReplayStore() {
  let databasePromise = null;
  function database() {
    if (databasePromise)
      return databasePromise;
    databasePromise = new Promise((resolve, reject) => {
      if (!globalThis.indexedDB) {
        reject(new Error("Screenshot replay storage is unavailable"));
        return;
      }
      const request = globalThis.indexedDB.open("opcant-done-replay", 1);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains("screenshots"))
          db.createObjectStore("screenshots");
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error || new Error("Could not open screenshot replay storage"));
    });
    return databasePromise;
  }
  function requestValue(request) {
    return new Promise((resolve, reject) => {
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error || new Error("Screenshot replay storage failed"));
    });
  }
  function transactionDone(transaction) {
    return new Promise((resolve, reject) => {
      transaction.oncomplete = resolve;
      transaction.onabort = () => reject(transaction.error || new Error("Screenshot replay storage aborted"));
      transaction.onerror = () => reject(transaction.error || new Error("Screenshot replay storage failed"));
    });
  }
  function key(scope, attemptId, entryId) {
    return JSON.stringify([scope, attemptId, entryId]);
  }
  async function save(scope, attemptId, entryId, dataUrl) {
    const db = await database();
    const transaction = db.transaction("screenshots", "readwrite");
    const done = transactionDone(transaction);
    const storage = transaction.objectStore("screenshots");
    const id = key(scope, attemptId, entryId);
    await Promise.all([requestValue(storage.put({ scope, attemptId, entryId, dataUrl }, id)), done]);
  }
  async function load(scope, attemptId, entryId) {
    const db = await database();
    const transaction = db.transaction("screenshots", "readonly");
    const done = transactionDone(transaction);
    const [result] = await Promise.all([requestValue(transaction.objectStore("screenshots").get(key(scope, attemptId, entryId))), done]);
    return typeof result?.dataUrl === "string" || Array.isArray(result?.dataUrl) ? result.dataUrl : null;
  }
  async function deleteRow(scope, attemptId, entryId) {
    const db = await database();
    const transaction = db.transaction("screenshots", "readwrite");
    const done = transactionDone(transaction);
    await Promise.all([requestValue(transaction.objectStore("screenshots").delete(key(scope, attemptId, entryId))), done]);
  }
  async function deleteAttempt(scope, attemptId) {
    const db = await database();
    const transaction = db.transaction("screenshots", "readwrite");
    const done = transactionDone(transaction);
    const storage = transaction.objectStore("screenshots");
    const rows = await requestValue(storage.getAll());
    const deletes = [];
    for (const row of rows || []) {
      if (row?.scope === scope && row?.attemptId === attemptId)
        deletes.push(requestValue(storage.delete(key(scope, attemptId, row.entryId))));
    }
    await Promise.all([...deletes, done]);
  }
  async function deleteScope(scope) {
    const db = await database();
    const transaction = db.transaction("screenshots", "readwrite");
    const done = transactionDone(transaction);
    const storage = transaction.objectStore("screenshots");
    const rows = await requestValue(storage.getAll());
    const deletes = [];
    for (const row of rows || []) {
      if (row?.scope === scope)
        deletes.push(requestValue(storage.delete(key(scope, row.attemptId, row.entryId))));
    }
    await Promise.all([...deletes, done]);
  }
  async function listByAttempt(attemptId) {
    const db = await database();
    const transaction = db.transaction("screenshots", "readonly");
    const done = transactionDone(transaction);
    const [keys] = await Promise.all([requestValue(transaction.objectStore("screenshots").getAllKeys()), done]);
    const rows = [];
    for (const rowKey of keys || []) {
      try {
        const [scope, rowAttemptId, entryId] = JSON.parse(rowKey);
        if (rowAttemptId === attemptId)
          rows.push({ scope, attemptId: rowAttemptId, entryId });
      } catch {}
    }
    return rows;
  }
  async function saveQueued(scope, entryId, dataUrl) {
    return await save(scope, QUEUED_SCREENSHOT_ATTEMPT_ID, entryId, dataUrl);
  }
  async function loadQueued(scope, entryId) {
    return await load(scope, QUEUED_SCREENSHOT_ATTEMPT_ID, entryId);
  }
  async function deleteQueued(scope, entryId) {
    return await deleteRow(scope, QUEUED_SCREENSHOT_ATTEMPT_ID, entryId);
  }
  async function listQueued() {
    return await listByAttempt(QUEUED_SCREENSHOT_ATTEMPT_ID);
  }
  return {
    save,
    load,
    deleteRow,
    deleteAttempt,
    deleteScope,
    listByAttempt,
    saveQueued,
    loadQueued,
    deleteQueued,
    listQueued
  };
}
var doneReplayStore = createDoneReplayStore();
const BATCH_COMPLETION_SETTLE_MS = 3_000;

function reconcileHistoryRecords(records, activities = {}, now = Date.now()) {
  return (Array.isArray(records) ? records : []).map((record) => {
    const targetSessionIds = Array.isArray(record?.targetSessionIds)
      ? [...new Set(record.targetSessionIds.filter((id) => typeof id === "string" && id))]
      : [];
    if (!["sent", "partial"].includes(record?.status) || !targetSessionIds.length || record.completedAt)
      return record;
    const executionStates = { ...(record.executionStates || {}) };
    for (const sessionId of targetSessionIds) {
      const sentAt = Number(record.targetSentAt?.[sessionId]) || Number(record.timestamp) || 0;
      const baseline = record.targetExecutionIds?.[sessionId];
      if (!baseline || typeof baseline.instanceId !== "string" || !Number.isInteger(baseline.executionId))
        continue;
      const taskCount = Number.isInteger(record.targetTaskCounts?.[sessionId])
        ? record.targetTaskCounts[sessionId]
        : 1;
      let previous = executionStates[sessionId];
      if (previous && ["failed", "cancelled"].includes(previous.state))
        continue;
      const activity = activities[sessionId];
      const updatedAt = typeof activity?.updatedAt === "number" ? activity.updatedAt : Date.parse(activity?.updatedAt || "");
      const executionId = activity?.executionId;
      const instanceId = activity?.instanceId;
      const isNewExecution = typeof instanceId === "string" && Number.isInteger(executionId)
        && (instanceId === baseline.instanceId ? executionId > baseline.executionId : executionId > 0);
      const finalExecutionId = instanceId === baseline.instanceId
        ? baseline.executionId + taskCount
        : taskCount;
      if (!activity?.state || !Number.isFinite(updatedAt) || updatedAt < sentAt || !isNewExecution)
        continue;
      if (["failed", "cancelled"].includes(activity.state)) {
        executionStates[sessionId] = { state: activity.state, updatedAt, instanceId, executionId };
      } else if (activity.state === "working") {
        executionStates[sessionId] = { state: "working", updatedAt, instanceId, executionId };
      } else if (activity.state === "done" && (executionId >= finalExecutionId ||
        (instanceId === baseline.instanceId && now - updatedAt >= BATCH_COMPLETION_SETTLE_MS))) {
        executionStates[sessionId] = { state: "done", updatedAt, instanceId, executionId };
      } else if (activity.state === "queued" || activity.state === "done") {
        executionStates[sessionId] = {
          state: activity.state === "done" ? "between" : "queued",
          updatedAt,
          instanceId,
          executionId
        };
      }
    }
    const allDone = targetSessionIds.every((sessionId) => executionStates[sessionId]?.state === "done");
    const completionTimes = targetSessionIds.map((sessionId) => executionStates[sessionId]?.updatedAt || 0);
    return {
      ...record,
      executionStates,
      completedAt: record.status === "sent" && allDone ? Math.max(...completionTimes) : record.completedAt || null
    };
  });
}
function nextSendAttemptId() {
  try {
    return crypto.randomUUID();
  } catch {
    return `attempt-${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
  }
}
function createAnnotationQueueStore() {
  const queues = new Map;
  const sendHistory = new Map;
  const inFlightSends = new Map;
  const storageKey = "opencodeChromeAnnotationQueues";
  const historyStorageKey = "opencodeChromeAnnotationSendHistory";
  const inFlightStorageKey = "opencodeChromeAnnotationInFlightSends";
  function storage() {
    return chrome.storage?.local || chrome.storage?.session;
  }
  async function save() {
    const area = storage();
    if (!area)
      return;
    await area.set({
      [storageKey]: Array.from(queues.entries()),
      [historyStorageKey]: Array.from(sendHistory.entries()),
      [inFlightStorageKey]: Array.from(inFlightSends.entries())
    });
  }
  function normalizeEntry(entry) {
    if (!entry || typeof entry !== "object")
      return null;
    const comment = typeof entry.comment === "string" ? entry.comment : "";
    if (!comment && !entry.element)
      return null;
    return {
      id: typeof entry.id === "string" && entry.id ? entry.id : crypto.randomUUID(),
      comment,
      targetMode: normalizeTargetMode(entry.targetMode),
      waitingToSend: entry.waitingToSend === true,
      hasAttachment: entry.hasAttachment === true || typeof entry.attachment === "string" ||
        (Array.isArray(entry.attachment) && entry.attachment.length > 0),
      element: entry.element || null,
      elementStack: Array.isArray(entry.elementStack)
        ? entry.elementStack.filter((item) => item && typeof item === "object")
        : [],
      viewport: entry.viewport || null,
      page: entry.page || null,
      screenshot: null,
      screenshotMime: entry.screenshot && typeof entry.screenshot.mime === "string"
        ? entry.screenshot.mime
        : "image/png",
      hasScreenshot: entry.hasScreenshot === true
        || !!(entry.screenshot && typeof entry.screenshot.dataUrl === "string"),
      createdAt: Number.isFinite(entry.createdAt) ? entry.createdAt : Date.now()
    };
  }
  function normalizeHistorySnapshot(raw) {
    if (!raw || typeof raw !== "object")
      return null;
    const rawElement = raw.element && typeof raw.element === "object" ? raw.element : null;
    const rawPage = raw.page && typeof raw.page === "object" ? raw.page : null;
    const rawRect = rawElement?.rect && typeof rawElement.rect === "object" ? rawElement.rect : null;
    return {
      id: typeof raw.id === "string" && raw.id ? raw.id : undefined,
      comment: typeof raw.comment === "string" ? raw.comment : "",
      targetMode: normalizeTargetMode(raw.targetMode),
      tag: typeof raw.tag === "string" ? raw.tag : rawElement && typeof rawElement.tag === "string" ? rawElement.tag : undefined,
      selector: typeof raw.selector === "string" ? raw.selector : rawElement && typeof rawElement.selector === "string" ? rawElement.selector : undefined,
      page: rawPage ? { url: typeof rawPage.url === "string" ? rawPage.url : "", title: typeof rawPage.title === "string" ? rawPage.title : "" } : null,
      element: rawElement ? {
        selector: typeof rawElement.selector === "string" ? rawElement.selector : "",
        domPath: typeof rawElement.domPath === "string" ? rawElement.domPath : "",
        tag: typeof rawElement.tag === "string" ? rawElement.tag : "",
        role: typeof rawElement.role === "string" ? rawElement.role : "",
        text: typeof rawElement.text === "string" ? rawElement.text : "",
        ariaLabel: rawElement.ariaLabel ?? null,
        id: rawElement.id ?? null,
        className: typeof rawElement.className === "string" ? rawElement.className : "",
        rect: rawRect ? {
          x: rawRect.x ?? rawRect.left ?? 0,
          y: rawRect.y ?? rawRect.top ?? 0,
          width: rawRect.width ?? 0,
          height: rawRect.height ?? 0
        } : null
      } : null,
      viewport: raw.viewport && typeof raw.viewport === "object" ? raw.viewport : null,
      hasAttachment: raw.hasAttachment === true,
      hasScreenshot: raw.hasScreenshot === true,
      createdAt: Number.isFinite(raw.createdAt) ? raw.createdAt : null
    };
  }
  function normalizeHistoryRecord(record) {
    if (!record || typeof record !== "object")
      return null;
    const status = record.status === "sent" || record.status === "partial" || record.status === "failed" ? record.status : "failed";
    const entryIds = Array.isArray(record.entryIds) ? record.entryIds.filter((id) => typeof id === "string" && id) : [];
    const snapshots = Array.isArray(record.snapshots) ? record.snapshots.map(normalizeHistorySnapshot).filter(Boolean) : [];
    const targetSessionIds = Array.isArray(record.targetSessionIds)
      ? [...new Set(record.targetSessionIds.filter((id) => typeof id === "string" && id))]
      : [];
    const executionStates = {};
    if (record.executionStates && typeof record.executionStates === "object") {
      for (const [sessionId, activity] of Object.entries(record.executionStates)) {
        if (!targetSessionIds.includes(sessionId) || !activity || typeof activity.state !== "string")
          continue;
        const updatedAt = typeof activity.updatedAt === "number" ? activity.updatedAt : Date.parse(activity.updatedAt || "");
        executionStates[sessionId] = {
          state: activity.state,
          updatedAt: Number.isFinite(updatedAt) ? updatedAt : 0,
          instanceId: typeof activity.instanceId === "string" ? activity.instanceId : undefined,
          executionId: Number.isInteger(activity.executionId) ? activity.executionId : undefined
        };
      }
    }
    const targetSentAt = {};
    if (record.targetSentAt && typeof record.targetSentAt === "object") {
      for (const [sessionId, value] of Object.entries(record.targetSentAt)) {
        const sentAt = typeof value === "number" ? value : Date.parse(value || "");
        if (targetSessionIds.includes(sessionId) && Number.isFinite(sentAt))
          targetSentAt[sessionId] = sentAt;
      }
    }
    const targetExecutionIds = {};
    if (record.targetExecutionIds && typeof record.targetExecutionIds === "object") {
      for (const [sessionId, baseline] of Object.entries(record.targetExecutionIds)) {
        if (targetSessionIds.includes(sessionId) && typeof baseline?.instanceId === "string" && Number.isInteger(baseline.executionId))
          targetExecutionIds[sessionId] = { instanceId: baseline.instanceId, executionId: baseline.executionId };
      }
    }
    const targetTaskCounts = {};
    if (record.targetTaskCounts && typeof record.targetTaskCounts === "object") {
      for (const [sessionId, count] of Object.entries(record.targetTaskCounts)) {
        if (targetSessionIds.includes(sessionId) && Number.isInteger(count) && count > 0)
          targetTaskCounts[sessionId] = count;
      }
    }
    return {
      attemptId: typeof record.attemptId === "string" && record.attemptId ? record.attemptId : nextSendAttemptId(),
      timestamp: Number.isFinite(record.timestamp) ? record.timestamp : Date.now(),
      status,
      sentCount: Number.isFinite(record.sentCount) && record.sentCount >= 0 ? Math.floor(record.sentCount) : 0,
      totalCount: Number.isFinite(record.totalCount) && record.totalCount >= 0 ? Math.floor(record.totalCount) : entryIds.length,
      error: typeof record.error === "string" ? record.error : "",
      entryIds,
      snapshots,
      targetSessionIds,
      targetSentAt,
      targetExecutionIds,
      targetTaskCounts,
      executionStates,
      completedAt: Number.isFinite(record.completedAt) ? record.completedAt : null
    };
  }
  function normalizeInFlight(snapshot) {
    if (!snapshot || typeof snapshot !== "object")
      return null;
    const entryIds = Array.isArray(snapshot.entryIds) ? snapshot.entryIds.filter((id) => typeof id === "string" && id) : [];
    if (!entryIds.length)
      return null;
    return {
      attemptId: typeof snapshot.attemptId === "string" && snapshot.attemptId ? snapshot.attemptId : nextSendAttemptId(),
      timestamp: Number.isFinite(snapshot.timestamp) ? snapshot.timestamp : Date.now(),
      entryIds,
      totalCount: Number.isFinite(snapshot.totalCount) && snapshot.totalCount >= 0 ? Math.floor(snapshot.totalCount) : entryIds.length
    };
  }
  function pushHistoryRecord(tabId, record) {
    const normalized = normalizeHistoryRecord(record);
    if (!normalized)
      return null;
    const list = sendHistory.get(tabId) || [];
    list.unshift(normalized);
    sendHistory.set(tabId, list.slice(0, MAX_SEND_HISTORY_PER_TAB));
    return normalized;
  }
  async function deleteReplayAttempts(scope, attemptIds) {
    await Promise.all((attemptIds || []).map((attemptId) => doneReplayStore.deleteAttempt(scope, attemptId).catch(() => {})));
  }
  function purgeQueuedBytes(tabId, list) {
    for (const entry of list || []) {
      if (!entry?.id)
        continue;
      if (entry.hasScreenshot)
        doneReplayStore.deleteQueued(tabId, entry.id).catch(() => {});
      if (entry.hasAttachment)
        doneReplayStore.deleteQueued(tabId, attachmentKey(entry.id)).catch(() => {});
    }
  }
  return {
    async restore() {
      const area = storage();
      if (!area)
        return;
      const result = await area.get([storageKey, historyStorageKey, inFlightStorageKey]);
      const legacyKeyByTab = new Map;
      for (const [claimedTabId, claim] of claimedTabs.entries())
        if (claim?.sessionId)
          legacyKeyByTab.set(Number(claimedTabId), claim.sessionId);
      const scopeKeyOf = (key) => {
        const numeric = Number(key);
        if (Number.isFinite(numeric) && legacyKeyByTab.has(numeric))
          return legacyKeyByTab.get(numeric);
        return typeof key === "string" && key ? key : null;
      };
      const entries = Array.isArray(result?.[storageKey]) ? result[storageKey] : [];
      queues.clear();
      for (const [tabId, list] of entries) {
        const scope = scopeKeyOf(tabId);
        if (!scope || !Array.isArray(list))
          continue;
        const normalized = list.map(normalizeEntry).filter(Boolean);
        if (normalized.length) {
          const existing = queues.get(scope) || [];
          queues.set(scope, existing.concat(normalized));
        }
      }
      const historyEntries = Array.isArray(result?.[historyStorageKey]) ? result[historyStorageKey] : [];
      sendHistory.clear();
      for (const [tabId, list] of historyEntries) {
        const scope = scopeKeyOf(tabId);
        if (!scope || !Array.isArray(list))
          continue;
        const normalized = list.map(normalizeHistoryRecord).filter(Boolean).slice(0, MAX_SEND_HISTORY_PER_TAB);
        if (normalized.length) {
          const existing = sendHistory.get(scope) || [];
          sendHistory.set(scope, existing.concat(normalized).slice(0, MAX_SEND_HISTORY_PER_TAB));
        }
      }
      const inFlightEntries = Array.isArray(result?.[inFlightStorageKey]) ? result[inFlightStorageKey] : [];
      inFlightSends.clear();
      let recovered = false;
      for (const [scopeKey, snapshot] of inFlightEntries) {
        const scope = scopeKeyOf(scopeKey);
        if (!scope)
          continue;
        const normalized = normalizeInFlight(snapshot);
        if (!normalized)
          continue;
        const queuedIds = new Set((queues.get(scope) || []).map((entry) => entry.id));
        const stillQueued = normalized.entryIds.filter((id) => queuedIds.has(id)).length;
        const delivered = Math.max(0, normalized.totalCount - stillQueued);
        const recoverySnapshots = (queues.get(scope) || []).filter((entry) => normalized.entryIds.includes(entry.id)).map(toQueueSummary);
        pushHistoryRecord(scope, {
          attemptId: normalized.attemptId,
          timestamp: normalized.timestamp,
          status: stillQueued === 0 ? "sent" : delivered > 0 ? "partial" : "failed",
          sentCount: stillQueued === 0 ? normalized.totalCount : delivered,
          totalCount: normalized.totalCount,
          error: stillQueued === 0 ? "" : `Send interrupted (worker restarted mid-send), ${stillQueued} of ${normalized.totalCount} still queued for retry`,
          entryIds: normalized.entryIds,
          snapshots: recoverySnapshots
        });
        recovered = true;
      }
      if (recovered)
        await save();
    },
    list(tabId) {
      if (tabId == null)
        return [];
      const list = queues.get(tabId);
      return list ? list.slice() : [];
    },
    scopes() {
      return Array.from(queues.entries());
    },
    async withScreenshots(tabId, entries) {
      const list = Array.isArray(entries) ? entries : [];
      return Promise.all(list.map(async (entry) => {
        if (!entry?.id)
          return entry;
        const [dataUrl, attachment] = await Promise.all([
          entry.hasScreenshot && !entry.screenshot?.dataUrl ? doneReplayStore.loadQueued(tabId, entry.id).catch(() => null) : null,
          entry.hasAttachment ? doneReplayStore.loadQueued(tabId, attachmentKey(entry.id)).catch(() => null) : null
        ]);
        return { ...entry, attachment, screenshot: dataUrl ? { mime: entry.screenshotMime || "image/png", dataUrl } : entry.screenshot };
      }));
    },
    async add(tabId, entry) {
      if (tabId == null)
        return null;
      const normalized = normalizeEntry(entry);
      if (!normalized)
        return null;
      const dataUrl = entry?.screenshot && typeof entry.screenshot.dataUrl === "string"
        ? entry.screenshot.dataUrl
        : null;
      try {
        if (dataUrl)
          await doneReplayStore.saveQueued(tabId, normalized.id, dataUrl);
        if (normalized.hasAttachment)
          await doneReplayStore.saveQueued(tabId, attachmentKey(normalized.id), entry.attachment);
      } catch (error) {
        purgeQueuedBytes(tabId, [normalized]);
        throw error;
      }
      const list = queues.get(tabId) || [];
      list.push(normalized);
      queues.set(tabId, list);
      try {
        await save();
      } catch (error) {
        const others = (queues.get(tabId) || []).filter((item) => item.id !== normalized.id);
        if (others.length)
          queues.set(tabId, others);
        else
          queues.delete(tabId);
        purgeQueuedBytes(tabId, [normalized]);
        throw error;
      }
      return normalized.id;
    },
    async setWaiting(tabId, ids, waiting) {
      const entries = (queues.get(tabId) || []).filter((entry) => ids.has(entry.id) && entry.waitingToSend !== waiting);
      if (!entries.length)
        return;
      for (const entry of entries)
        entry.waitingToSend = waiting;
      try {
        await save();
      } catch (error) {
        for (const entry of entries)
          entry.waitingToSend = !waiting;
        throw error;
      }
    },
    async update(tabId, id, patch) {
      if (tabId == null)
        return false;
      const list = queues.get(tabId);
      if (!list)
        return false;
      const entry = list.find((item) => item.id === id);
      if (!entry)
        return false;
      if (typeof patch?.comment === "string")
        entry.comment = patch.comment;
      await save();
      return true;
    },
    async replaceElement(tabId, id, patch) {
      if (tabId == null)
        return false;
      const list = queues.get(tabId);
      if (!list)
        return false;
      const entry = list.find((item) => item.id === id);
      if (!entry)
        return false;
      if (!patch?.element || typeof patch.element !== "object" || !Array.isArray(patch.elementStack))
        return false;
      const previousElement = entry.element;
      const previousStack = entry.elementStack;
      entry.element = patch.element;
      entry.elementStack = patch.elementStack;
      try {
        await save();
      } catch (error) {
        entry.element = previousElement;
        entry.elementStack = previousStack;
        throw error;
      }
      return true;
    },
    async remove(tabId, id) {
      if (tabId == null)
        return false;
      const list = queues.get(tabId);
      if (!list)
        return false;
      const removed = list.find((entry) => entry.id === id);
      const next = list.filter((entry) => entry.id !== id);
      if (next.length === list.length)
        return false;
      if (next.length)
        queues.set(tabId, next);
      else
        queues.delete(tabId);
      await save();
      purgeQueuedBytes(tabId, [removed]);
      return true;
    },
    async clear(tabId, { todoOnly = false } = {}) {
      if (tabId == null)
        return false;
      const list = queues.get(tabId);
      const removed = list?.filter((entry) => !todoOnly || !entry.waitingToSend) || [];
      if (!removed.length)
        return false;
      const remaining = todoOnly ? list.filter((entry) => entry.waitingToSend) : [];
      if (remaining.length)
        queues.set(tabId, remaining);
      else
        queues.delete(tabId);
      try {
        await save();
      } catch (error) {
        queues.set(tabId, list);
        throw error;
      }
      purgeQueuedBytes(tabId, removed);
      return true;
    },
    async take(tabId) {
      const list = queues.get(tabId) || [];
      queues.delete(tabId);
      await save();
      purgeQueuedBytes(tabId, list);
      return list;
    },
    listHistory(tabId) {
      if (tabId == null)
        return [];
      const list = sendHistory.get(tabId);
      return list ? list.slice() : [];
    },
    async reconcileHistory(tabId, activities) {
      if (tabId == null)
        return [];
      const list = sendHistory.get(tabId) || [];
      const next = reconcileHistoryRecords(list, activities);
      if (JSON.stringify(list) !== JSON.stringify(next)) {
        sendHistory.set(tabId, next);
        await save();
      }
      return next.slice();
    },
    async clearHistory(tabId, { doneOnly = false } = {}) {
      if (tabId == null || !sendHistory.has(tabId))
        return false;
      const list = sendHistory.get(tabId);
      const attemptIds = list.filter((record) => !doneOnly || record.completedAt).map((record) => record.attemptId);
      if (!attemptIds.length)
        return false;
      const remaining = doneOnly ? list.filter((record) => !record.completedAt) : [];
      if (remaining.length)
        sendHistory.set(tabId, remaining);
      else
        sendHistory.delete(tabId);
      await save();
      await deleteReplayAttempts(tabId, attemptIds);
      return true;
    },
    async removeHistoryAttempt(tabId, attemptId) {
      if (tabId == null || !sendHistory.has(tabId))
        return false;
      const list = sendHistory.get(tabId);
      const next = list.filter((record) => record.attemptId !== attemptId);
      if (next.length === list.length)
        return false;
      if (next.length)
        sendHistory.set(tabId, next);
      else
        sendHistory.delete(tabId);
      await save();
      await deleteReplayAttempts(tabId, [attemptId]);
      return true;
    },
    async recordAttempt(tabId, record) {
      if (tabId == null)
        return null;
      const previous = sendHistory.get(tabId) || [];
      const stored = pushHistoryRecord(tabId, record);
      await save();
      const retained = new Set((sendHistory.get(tabId) || []).map((item) => item.attemptId));
      await deleteReplayAttempts(tabId, previous.filter((item) => !retained.has(item.attemptId)).map((item) => item.attemptId));
      return stored;
    },
    getInFlight(tabId) {
      if (tabId == null)
        return null;
      return inFlightSends.get(tabId) || null;
    },
    async setInFlight(tabId, snapshot) {
      if (tabId == null)
        return null;
      const normalized = normalizeInFlight(snapshot);
      if (!normalized)
        return null;
      inFlightSends.set(tabId, normalized);
      await save();
      return normalized;
    },
    async clearInFlight(tabId) {
      if (tabId == null || !inFlightSends.has(tabId))
        return false;
      inFlightSends.delete(tabId);
      await save();
      return true;
    },
    async purge(tabId) {
      const attemptIds = (sendHistory.get(tabId) || []).map((record) => record.attemptId);
      queues.delete(tabId);
      sendHistory.delete(tabId);
      inFlightSends.delete(tabId);
      await save();
      await Promise.all([
        deleteReplayAttempts(tabId, attemptIds),
        doneReplayStore.deleteScope(tabId).catch(() => {}),
      ]);
    },
    delete(tabId) {
      queues.delete(tabId);
      save().catch(() => {});
    }
  };
}

var claimedTabs = createClaimsStore();
var annotationQueues = createAnnotationQueueStore();
