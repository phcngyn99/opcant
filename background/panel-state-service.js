"use strict";

function createPanelStateService({
  claims, queueScopeForTab, fetchSessionActivity, purgeDisconnectedScope,
  fetchClaimActivity, reconcileSentHistory, queues, normalizeTargetMode,
  hasPendingExecution, activeSendScopes, sendQueuedAnnotations, summarize,
  selectionSessions
}) {
  async function getState(message, tab) {
    const tabId = tab?.id;
    let claim = tabId !== undefined ? claims.get(tabId) || null : null;
    let self = null;
    if (claim) {
      self = await fetchSessionActivity(claim, claim.sessionId);
      if (self?.missing)
        await purgeDisconnectedScope(tabId, claim);
    }
    claim = tabId !== undefined ? claims.get(tabId) || null : null;
    const scope = queueScopeForTab(tabId);
    const [activity, reconciled] = await Promise.all([
      fetchClaimActivity(claim, tabId),
      scope ? reconcileSentHistory(scope, claim, { [scope]: self }) : []
    ]);
    const waiting = scope ? queues.list(scope).filter((entry) => entry.waitingToSend) : [];
    const ready = waiting.some((entry) => normalizeTargetMode(entry.targetMode) === "subagent")
      || (waiting.length && self && !["working", "queued"].includes(self.state) && !hasPendingExecution(reconciled, scope, self));
    if (ready && !message.editingQueued && !activeSendScopes.has(scope)) {
      try {
        await sendQueuedAnnotations(tab, { waitingOnly: true, pageToast: false });
      } catch {}
    }
    const records = scope ? queues.listHistory(scope) : [];
    const selection = selectionSessions.get(tabId);
    return {
      ok: true,
      tab: tabId !== undefined ? { id: tabId, url: tab.url, title: tab.title } : null,
      claim,
      activity,
      queue: scope ? queues.list(scope).map(summarize) : [],
      history: records.filter((record) => !record.completedAt),
      done: records.filter((record) => !!record.completedAt),
      inFlight: scope ? queues.getInFlight(scope) : null,
      selection: selection ? {
        phase: selection.phase,
        element: selection.element,
        viewport: selection.viewport,
        page: selection.page,
        previewUrl: selection.previewUrl
      } : null
    };
  }

  return Object.freeze({ getState });
}
