"use strict";

function createAnnotationQueueRepository({
  persistence,
  claimStore,
  replayStore,
  historyStore,
  inFlightStore,
  queueSummary,
  attachmentKey,
  normalizeTargetMode,
  makeId,
  now
}) {
  const queues = new Map;
  const storageKey = "opencodeChromeAnnotationQueues";
  const historyStorageKey = "opencodeChromeAnnotationSendHistory";
  const inFlightStorageKey = "opencodeChromeAnnotationInFlightSends";

  function normalizeEntry(entry) {
    if (!entry || typeof entry !== "object")
      return null;
    const comment = typeof entry.comment === "string" ? entry.comment : "";
    if (!comment && !entry.element)
      return null;
    return {
      id: typeof entry.id === "string" && entry.id ? entry.id : makeId(),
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
      createdAt: Number.isFinite(entry.createdAt) ? entry.createdAt : now()
    };
  }

  function scopeKeyOf(key, legacyKeyByTab) {
    const numeric = Number(key);
    if (Number.isFinite(numeric) && legacyKeyByTab.has(numeric))
      return legacyKeyByTab.get(numeric);
    return typeof key === "string" && key ? key : null;
  }

  function purgeQueuedBytes(scope, list) {
    for (const entry of list || []) {
      if (!entry?.id)
        continue;
      if (entry.hasScreenshot)
        replayStore.deleteQueued(scope, entry.id).catch(() => {});
      if (entry.hasAttachment)
        replayStore.deleteQueued(scope, attachmentKey(entry.id)).catch(() => {});
    }
  }

  async function persistRollback() {
    await persistence.save().catch(() => {});
  }

  return {
    async restore() {
      const result = await persistence.load();
      if (!result)
        return;
      const legacyKeyByTab = new Map;
      for (const [claimedTabId, claim] of claimStore.entries())
        if (claim?.sessionId)
          legacyKeyByTab.set(Number(claimedTabId), claim.sessionId);
      const resolveScope = (key) => scopeKeyOf(key, legacyKeyByTab);
      const entries = Array.isArray(result[storageKey]) ? result[storageKey] : [];
      queues.clear();
      for (const [key, list] of entries) {
        const scope = resolveScope(key);
        if (!scope || !Array.isArray(list))
          continue;
        const normalized = list.map(normalizeEntry).filter(Boolean);
        if (normalized.length)
          queues.set(scope, (queues.get(scope) || []).concat(normalized));
      }
      historyStore.restore(Array.isArray(result[historyStorageKey]) ? result[historyStorageKey] : [], resolveScope);
      inFlightStore.restore(Array.isArray(result[inFlightStorageKey]) ? result[inFlightStorageKey] : [], resolveScope);
      let recovered = false;
      for (const [scope, snapshot] of inFlightStore.entries()) {
        const queuedIds = new Set((queues.get(scope) || []).map((entry) => entry.id));
        const stillQueued = snapshot.entryIds.filter((id) => queuedIds.has(id)).length;
        const delivered = Math.max(0, snapshot.totalCount - stillQueued);
        const recoverySnapshots = (queues.get(scope) || []).filter((entry) => snapshot.entryIds.includes(entry.id)).map(queueSummary);
        historyStore.push(scope, {
          attemptId: snapshot.attemptId,
          timestamp: snapshot.timestamp,
          status: stillQueued === 0 ? "sent" : delivered > 0 ? "partial" : "failed",
          sentCount: stillQueued === 0 ? snapshot.totalCount : delivered,
          totalCount: snapshot.totalCount,
          error: stillQueued === 0 ? "" : `Send interrupted (worker restarted mid-send), ${stillQueued} of ${snapshot.totalCount} still queued for retry`,
          entryIds: snapshot.entryIds,
          snapshots: recoverySnapshots
        });
        inFlightStore.dropScope(scope);
        recovered = true;
      }
      if (recovered)
        await persistence.save();
    },
    snapshot: () => Array.from(queues.entries()),
    list(scope) {
      return scope == null ? [] : queues.get(scope)?.slice() || [];
    },
    scopes() {
      return Array.from(queues.entries());
    },
    async withScreenshots(scope, entries) {
      const list = Array.isArray(entries) ? entries : [];
      return Promise.all(list.map(async (entry) => {
        if (!entry?.id)
          return entry;
        const [dataUrl, attachment] = await Promise.all([
          entry.hasScreenshot && !entry.screenshot?.dataUrl ? replayStore.loadQueued(scope, entry.id).catch(() => null) : null,
          entry.hasAttachment ? replayStore.loadQueued(scope, attachmentKey(entry.id)).catch(() => null) : null
        ]);
        return { ...entry, attachment, screenshot: dataUrl ? { mime: entry.screenshotMime || "image/png", dataUrl } : entry.screenshot };
      }));
    },
    async add(scope, entry) {
      if (scope == null)
        return null;
      const normalized = normalizeEntry(entry);
      if (!normalized)
        return null;
      const dataUrl = entry?.screenshot && typeof entry.screenshot.dataUrl === "string"
        ? entry.screenshot.dataUrl
        : null;
      try {
        if (dataUrl)
          await replayStore.saveQueued(scope, normalized.id, dataUrl);
        if (normalized.hasAttachment)
          await replayStore.saveQueued(scope, attachmentKey(normalized.id), entry.attachment);
      } catch (error) {
        purgeQueuedBytes(scope, [normalized]);
        throw error;
      }
      const list = queues.get(scope) || [];
      list.push(normalized);
      queues.set(scope, list);
      try {
        await persistence.save();
      } catch (error) {
        const others = (queues.get(scope) || []).filter((item) => item.id !== normalized.id);
        if (others.length)
          queues.set(scope, others);
        else
          queues.delete(scope);
        purgeQueuedBytes(scope, [normalized]);
        await persistRollback();
        throw error;
      }
      return normalized.id;
    },
    async setWaiting(scope, ids, waiting) {
      const entries = (queues.get(scope) || []).filter((entry) => ids.has(entry.id) && entry.waitingToSend !== waiting);
      if (!entries.length)
        return;
      for (const entry of entries)
        entry.waitingToSend = waiting;
      try {
        await persistence.save();
      } catch (error) {
        for (const entry of entries)
          entry.waitingToSend = !waiting;
        await persistRollback();
        throw error;
      }
    },
    async update(scope, id, patch) {
      const entry = queues.get(scope)?.find((item) => item.id === id);
      if (scope == null || !entry)
        return false;
      const previousComment = entry.comment;
      if (typeof patch?.comment === "string")
        entry.comment = patch.comment;
      try {
        await persistence.save();
      } catch (error) {
        entry.comment = previousComment;
        await persistRollback();
        throw error;
      }
      return true;
    },
    async replaceElement(scope, id, patch) {
      const entry = queues.get(scope)?.find((item) => item.id === id);
      if (scope == null || !entry || !patch?.element || typeof patch.element !== "object" || !Array.isArray(patch.elementStack))
        return false;
      const previousElement = entry.element;
      const previousStack = entry.elementStack;
      entry.element = patch.element;
      entry.elementStack = patch.elementStack;
      try {
        await persistence.save();
      } catch (error) {
        entry.element = previousElement;
        entry.elementStack = previousStack;
        await persistRollback();
        throw error;
      }
      return true;
    },
    async remove(scope, id) {
      const list = queues.get(scope);
      if (scope == null || !list)
        return false;
      const removed = list.find((entry) => entry.id === id);
      const next = list.filter((entry) => entry.id !== id);
      if (next.length === list.length)
        return false;
      if (next.length)
        queues.set(scope, next);
      else
        queues.delete(scope);
      await persistence.save();
      purgeQueuedBytes(scope, [removed]);
      return true;
    },
    async clear(scope, { todoOnly = false } = {}) {
      const list = queues.get(scope);
      const removed = list?.filter((entry) => !todoOnly || !entry.waitingToSend) || [];
      if (scope == null || !removed.length)
        return false;
      const remaining = todoOnly ? list.filter((entry) => entry.waitingToSend) : [];
      if (remaining.length)
        queues.set(scope, remaining);
      else
        queues.delete(scope);
      try {
        await persistence.save();
      } catch (error) {
        queues.set(scope, list);
        await persistRollback();
        throw error;
      }
      purgeQueuedBytes(scope, removed);
      return true;
    },
    async take(scope) {
      const list = queues.get(scope) || [];
      queues.delete(scope);
      await persistence.save();
      purgeQueuedBytes(scope, list);
      return list;
    },
    listHistory: (scope) => historyStore.list(scope),
    reconcileHistory: (scope, activities) => historyStore.reconcile(scope, activities),
    clearHistory: (scope, options) => historyStore.clear(scope, options),
    removeHistoryAttempt: (scope, attemptId) => historyStore.removeAttempt(scope, attemptId),
    recordAttempt: (scope, record) => historyStore.record(scope, record),
    getInFlight: (scope) => inFlightStore.get(scope),
    setInFlight: (scope, snapshot) => inFlightStore.set(scope, snapshot),
    clearInFlight: (scope) => inFlightStore.clear(scope),
    async purge(scope) {
      const attemptIds = historyStore.dropScope(scope);
      queues.delete(scope);
      inFlightStore.dropScope(scope);
      await persistence.save();
      await Promise.all([
        historyStore.deleteReplayAttempts(scope, attemptIds),
        replayStore.deleteScope(scope).catch(() => {})
      ]);
    },
    delete(scope) {
      queues.delete(scope);
      persistence.save().catch(() => {});
    }
  };
}
