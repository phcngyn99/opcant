"use strict";

function createSessionService({ claims, postJson, getExtensionVersion }) {
  function claimRequestBody(tabId, sessionId, claim = null) {
    const body = { tabId, sessionId, extensionVersion: getExtensionVersion() };
    const tracked = claim?.trackedSessionIds;
    if (Array.isArray(tracked) && tracked.length)
      body.trackedSessionIds = tracked.filter((id) => typeof id === "string" && id && id !== sessionId).slice(-8);
    return body;
  }

  async function ensureTarget(claim, mode) {
    const payload = await postJson(claim.baseUrl, "/session/ensure-target", {
      parentSessionId: claim.sessionId,
      mode
    });
    const sessionId = typeof payload?.sessionId === "string" ? payload.sessionId : "";
    if (!sessionId)
      throw new Error(`OpenCode did not return a ${mode} session id`);
    return sessionId;
  }

  function rememberTrackedSession(tabId, sessionId) {
    const claim = claims.get(tabId);
    if (!claim?.sessionId || !sessionId || sessionId === claim.sessionId)
      return;
    const tracked = Array.isArray(claim.trackedSessionIds) ? claim.trackedSessionIds.slice() : [];
    if (!tracked.includes(sessionId))
      tracked.push(sessionId);
    claim.trackedSessionIds = tracked.slice(-8);
    claims.set(tabId, claim);
  }

  return Object.freeze({ claimRequestBody, ensureTarget, rememberTrackedSession });
}
