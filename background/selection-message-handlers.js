"use strict";

function createSelectionMessageHandlers({ sessions, scopeForTab, isAreaTag, start, exit, enter, send, submit, capture, broadcast, warn }) {
  function requireTab(tab) {
    if (!tab?.id)
      throw new Error("No active tab found");
    return tab.id;
  }

  function cancelSelection(sender) {
    const tabId = sender?.tab?.id;
    if (tabId !== undefined)
      sessions.delete(tabId);
    return { ok: true };
  }

  return Object.freeze({
    async panel_start_annotation(_message, tab) {
      await start(requireTab(tab));
      return { ok: true };
    },
    async panel_cancel_selection(_message, tab) {
      await exit(requireTab(tab));
      return { ok: true };
    },
    async panel_reselect_element(_message, tab) {
      const tabId = requireTab(tab);
      if (sessions.has(tabId))
        await enter(tabId);
      return { ok: true };
    },
    async selection_navigate(message, tab) {
      const tabId = requireTab(tab);
      const command = message.direction === "grow" ? "opc_selection_grow" : "opc_selection_shrink";
      const response = await send(tabId, command);
      if (!response)
        throw new Error("Selection is not active on the page.");
      return { ok: true, moved: response.ok === true };
    },
    async panel_submit_annotation(message, tab) {
      await submit(requireTab(tab), message);
      return { ok: true };
    },
    async selection_pick(message, _tab, sender) {
      const tabId = sender?.tab?.id;
      const session = sessions.get(tabId);
      const scope = scopeForTab(tabId);
      const reposition = message.reposition === true && session?.phase === "locked" && session.scope === scope
        && !session.saving
        && ((session.element.tag === "region" && message.element?.tag === "region")
          || (!isAreaTag(session.element.tag) && !isAreaTag(message.element?.tag)));
      if (!scope || (session?.phase !== "hover" && !reposition) || !message.element?.rect)
        throw new Error("Start annotation mode before selecting a target.");
      session.phase = "locked";
      session.element = message.element;
      session.previewUrl = null;
      session.viewport = message.viewport;
      session.page = { url: sender.tab.url || "", title: sender.tab.title || "" };
      session.scope = scope;
      broadcast();
      session.capture = capture(tabId, session).then((previewUrl) => {
        session.previewUrl = previewUrl;
      }).catch((error) => {
        if (sessions.get(tabId) === session)
          warn("Preview capture failed", { tabId, error: error.message });
      });
      await session.capture;
      return { ok: true, preview: Boolean(session.previewUrl) };
    },
    async selection_cancel(_message, _tab, sender) { return cancelSelection(sender); },
    async selection_exited(message, tab, sender) {
      return cancelSelection(sender);
    }
  });
}
