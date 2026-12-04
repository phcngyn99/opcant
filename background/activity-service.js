"use strict";

function createActivityService({ fetchJson }) {
  async function fetchClaimActivity(claim, tabId) {
    if (!claim?.baseUrl || !claim?.sessionId)
      return null;
    const query = Number.isInteger(tabId)
      ? `tabId=${encodeURIComponent(String(tabId))}`
      : `sessionId=${encodeURIComponent(claim.sessionId)}`;
    try {
      const response = await fetchJson(`${claim.baseUrl}/activity?${query}`, { timeoutMs: 800, throwOnHttp: false });
      const payload = response?.payload || null;
      const activity = payload?.activity || null;
      if (!activity)
        return null;
      return {
        state: activity.state,
        since: activity.since,
        updatedAt: activity.updatedAt,
        detail: activity.detail || null,
        sessionId: activity.sessionId || claim.sessionId,
        activities: Array.isArray(payload?.activities) ? payload.activities : null
      };
    } catch {
      return null;
    }
  }

  async function fetchSessionActivity(claim, sessionId) {
    if (!claim?.baseUrl || typeof sessionId !== "string" || !sessionId)
      return null;
    try {
      const response = await fetchJson(`${claim.baseUrl}/activity?sessionId=${encodeURIComponent(sessionId)}`, {
        timeoutMs: 800,
        throwOnHttp: false
      });
      if (response?.status === 404)
        return { missing: true };
      const payload = response?.payload;
      if (!payload)
        return null;
      const activity = payload.activity;
      return {
        state: activity?.state || null,
        updatedAt: activity?.updatedAt || activity?.since || null,
        instanceId: activity?.instanceId || payload.activityInstanceId || null,
        executionId: Number.isInteger(activity?.executionId) ? activity.executionId : Number.isInteger(payload.executionId) ? payload.executionId : null
      };
    } catch {
      return null;
    }
  }

  return Object.freeze({ fetchClaimActivity, fetchSessionActivity });
}
