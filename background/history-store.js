"use strict";

var MAX_SEND_HISTORY_PER_TAB = 20;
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
      const previous = executionStates[sessionId];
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

function createSendHistoryStore({
  normalizeTargetMode,
  makeAttemptId,
  now,
  reconcileHistory,
  persist,
  replayStore,
  maxRecords = MAX_SEND_HISTORY_PER_TAB
}) {
  const recordsByScope = new Map;

  function normalizeSnapshot(raw) {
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

  function normalizeRecord(record) {
    if (!record || typeof record !== "object")
      return null;
    const status = ["sent", "partial", "failed"].includes(record.status) ? record.status : "failed";
    const entryIds = Array.isArray(record.entryIds) ? record.entryIds.filter((id) => typeof id === "string" && id) : [];
    const snapshots = Array.isArray(record.snapshots) ? record.snapshots.map(normalizeSnapshot).filter(Boolean) : [];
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
      attemptId: typeof record.attemptId === "string" && record.attemptId ? record.attemptId : makeAttemptId(),
      timestamp: Number.isFinite(record.timestamp) ? record.timestamp : now(),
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

  function push(scope, record) {
    const normalized = normalizeRecord(record);
    if (!normalized)
      return null;
    const list = recordsByScope.get(scope) || [];
    list.unshift(normalized);
    recordsByScope.set(scope, list.slice(0, maxRecords));
    return normalized;
  }

  async function deleteReplayAttempts(scope, attemptIds) {
    await Promise.all((attemptIds || []).map((attemptId) => replayStore.deleteAttempt(scope, attemptId).catch(() => {})));
  }

  function restore(entries, scopeKeyOf) {
    recordsByScope.clear();
    for (const [key, list] of entries || []) {
      const scope = scopeKeyOf(key);
      if (!scope || !Array.isArray(list))
        continue;
      const normalized = list.map(normalizeRecord).filter(Boolean).slice(0, maxRecords);
      if (normalized.length)
        recordsByScope.set(scope, (recordsByScope.get(scope) || []).concat(normalized).slice(0, maxRecords));
    }
  }

  function dropScope(scope) {
    const attemptIds = (recordsByScope.get(scope) || []).map((record) => record.attemptId);
    recordsByScope.delete(scope);
    return attemptIds;
  }

  return {
    restore,
    snapshot: () => Array.from(recordsByScope.entries()),
    push,
    dropScope,
    list(scope) {
      return recordsByScope.get(scope)?.slice() || [];
    },
    async reconcile(scope, activities) {
      const list = recordsByScope.get(scope) || [];
      const next = reconcileHistory(list, activities, now());
      if (JSON.stringify(list) !== JSON.stringify(next)) {
        recordsByScope.set(scope, next);
        await persist();
      }
      return next.slice();
    },
    async clear(scope, { doneOnly = false } = {}) {
      if (!recordsByScope.has(scope))
        return false;
      const list = recordsByScope.get(scope);
      const attemptIds = list.filter((record) => !doneOnly || record.completedAt).map((record) => record.attemptId);
      if (!attemptIds.length)
        return false;
      const remaining = doneOnly ? list.filter((record) => !record.completedAt) : [];
      if (remaining.length)
        recordsByScope.set(scope, remaining);
      else
        recordsByScope.delete(scope);
      await persist();
      await deleteReplayAttempts(scope, attemptIds);
      return true;
    },
    async removeAttempt(scope, attemptId) {
      if (!recordsByScope.has(scope))
        return false;
      const list = recordsByScope.get(scope);
      const next = list.filter((record) => record.attemptId !== attemptId);
      if (next.length === list.length)
        return false;
      if (next.length)
        recordsByScope.set(scope, next);
      else
        recordsByScope.delete(scope);
      await persist();
      await deleteReplayAttempts(scope, [attemptId]);
      return true;
    },
    async record(scope, record) {
      if (scope == null)
        return null;
      const previous = recordsByScope.get(scope) || [];
      const stored = push(scope, record);
      await persist();
      const retained = new Set((recordsByScope.get(scope) || []).map((item) => item.attemptId));
      await deleteReplayAttempts(scope, previous.filter((item) => !retained.has(item.attemptId)).map((item) => item.attemptId));
      return stored;
    },
    deleteReplayAttempts
  };
}
