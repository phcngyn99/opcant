"use strict";

function createHistoryReconciliationService({ queues, fetchSessionActivity }) {
  async function reconcile(scope, claim, knownActivity = {}) {
    if (!scope || !claim?.baseUrl)
      return [];
    const history = queues.listHistory(scope);
    const targetSessionIds = new Set;
    for (const record of history) {
      if (!["sent", "partial"].includes(record?.status) || record.completedAt)
        continue;
      for (const sessionId of record.targetSessionIds || []) {
        const state = record.executionStates?.[sessionId]?.state;
        if (state !== "done" && state !== "failed" && state !== "cancelled")
          targetSessionIds.add(sessionId);
      }
    }
    if (!targetSessionIds.size)
      return history;
    const entries = await Promise.all([...targetSessionIds].map(async (sessionId) => [
      sessionId,
      Object.hasOwn(knownActivity, sessionId) ? knownActivity[sessionId] : await fetchSessionActivity(claim, sessionId)
    ]));
    const activities = Object.fromEntries(entries.filter(([, activity]) => activity && !activity.missing));
    return await queues.reconcileHistory(scope, activities);
  }

  return Object.freeze({ reconcile });
}
