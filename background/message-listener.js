"use strict";

function createRuntimeMessageHandler({ chromeApi, getActiveTab, dispatch, showAnnotationError, warn }) {
  return async function handleMessage(message, sender) {
    let tab = null;
    const fromPage = sender.tab?.id && !sender.tab.url?.startsWith(chromeApi.runtime.getURL(""));
    if (fromPage && ["panel_submit_annotation", "panel_reselect_element"].includes(message.type))
      tab = sender.tab;
    if (!tab && Number.isFinite(message?.tabId)) {
      try {
        tab = await chromeApi.tabs.get(message.tabId);
      } catch {
        tab = null;
      }
    }
    if (!tab && sender.tab?.id)
      tab = sender.tab;
    if (!tab)
      tab = await getActiveTab();
    try {
      return await dispatch(message, tab, sender);
    } catch (error) {
      const text = error instanceof Error ? error.message : String(error);
      if (message.type === "connect_tab_to_session") {
        warn("Failed to connect tab to OpenCode session", {
          tabId: tab?.id,
          sessionId: message.session?.id,
          error: text
        });
      }
      if (tab?.id && !(fromPage && ["panel_submit_annotation", "panel_reselect_element", "selection_pick"].includes(message.type)))
        await showAnnotationError(tab.id, text).catch(() => {});
      return { ok: false, error: text };
    }
  };
}

function createRuntimeMessageListener({ isSupportedMessage, handleMessage, broadcastTypes, broadcast }) {
  return (message, sender, sendResponse) => {
    if (!isSupportedMessage(message))
      return false;
    handleMessage(message, sender).then((response) => {
      if (broadcastTypes.has(message.type))
        broadcast();
      sendResponse(response);
    }).catch((error) => {
      sendResponse({ ok: false, error: error instanceof Error ? error.message : String(error) });
    });
    return true;
  };
}
