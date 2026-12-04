"use strict";

function createPermissionMessageHandlers({ getExtensionUrl, claims, postJson, fetchJson }) {
  return Object.freeze({
    async panel_permissions(message, tab, sender) {
      if (sender.url !== getExtensionUrl("sidepanel.html"))
        throw new Error("Open the side panel to review permissions.");
      const claim = claims.get(tab?.id);
      if (!claim || claim.sessionId !== message.sessionId)
        throw new Error("Chat is no longer connected.");
      const scope = { tabId: tab.id, sessionId: claim.sessionId };
      const result = await fetchJson(`${claim.baseUrl}/permissions/list`, {
        method: "POST",
        body: scope,
        timeoutMs: 1000,
        throwOnHttp: false
      });
      return { ok: true, requests: result.payload?.requests || [] };
    },
    async panel_permission_reply(message, tab, sender) {
      if (sender.url !== getExtensionUrl("sidepanel.html"))
        throw new Error("Open the side panel to review permissions.");
      const claim = claims.get(tab?.id);
      if (!claim || claim.sessionId !== message.sessionId)
        throw new Error("Chat is no longer connected.");
      return await postJson(claim.baseUrl, "/permissions/reply", {
        tabId: tab.id,
        sessionId: claim.sessionId,
        requestId: message.requestId,
        decision: message.decision
      });
    }
  });
}
