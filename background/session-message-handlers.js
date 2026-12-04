"use strict";

function createSessionMessageHandlers({ requestSessions, sidePanelSupported, claims, showPicker, connect, disconnect, postJson, log }) {
  return Object.freeze({
    async connect_tab_to_session(message, tab) {
      log("Session picker selection received", {
        tabId: tab?.id,
        sessionId: message.session?.id,
        sessionLabel: message.session?.title || message.session?.id
      });
      await connect(tab, message.session);
      return { ok: true };
    },
    async disconnect_tab(_message, tab) {
      return { ok: true, disconnected: await disconnect(tab) };
    },
    async refresh_sessions(_message, tab) {
      const { sessions, context } = await requestSessions();
      if (sidePanelSupported)
        return { ok: true, sessions, context };
      if (!tab.id)
        throw new Error("No active tab found");
      await showPicker(tab.id, sessions, context, claims.get(tab.id)?.sessionId);
      return { ok: true, sessions: sessions.length };
    },
    async close_session(message, _tab) {
      const sessionId = typeof message.sessionId === "string" ? message.sessionId : "";
      const baseUrl = typeof message.baseUrl === "string" ? message.baseUrl : "";
      if (!sessionId || !baseUrl)
        throw new Error("sessionId and baseUrl are required");
      try {
        await postJson(baseUrl, "/session/close", { sessionId });
      } catch (error) {
        const text = error instanceof Error ? error.message : String(error);
        if (/session deletion/i.test(text))
          throw new Error("This version of OpenCode does not support closing sessions from the extension. Close it in OpenCode instead.");
        if (error?.status === 404 || text === "Not found")
          throw new Error("This version of the opencode-annotate plugin cannot close sessions. Update it and restart OpenCode.");
        throw error;
      }
      log("Closed OpenCode session", { sessionId, baseUrl });
      for (const [tabId, claim] of Array.from(claims.entries())) {
        if (claim?.sessionId === sessionId)
          await disconnect({ id: tabId }).catch(() => {});
      }
      return { ok: true };
    }
  });
}
