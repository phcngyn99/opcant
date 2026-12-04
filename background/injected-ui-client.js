"use strict";

function createInjectedUiClient({
  scripting = globalThis.chrome?.scripting,
  sidePanelSupported = typeof globalThis.chrome?.sidePanel !== "undefined",
  listQueue,
  getSessionLabel,
  log = () => {},
  warn = () => {}
}) {
  async function injectConnectionOverlay(tabId, openQueue = false) {
    if (sidePanelSupported)
      return;
    const queueEntries = listQueue(tabId).map((entry) => ({
      id: entry.id,
      comment: entry.comment,
      tag: entry.element?.tag,
      selector: entry.element?.selector
    }));
    const linkedLabel = getSessionLabel(tabId) || "Connected";
    try {
      await scripting.executeScript({
        target: { tabId },
        world: "ISOLATED",
        files: ["injected/dom.js", "injected/legacy-overlay.js"]
      });
      await scripting.executeScript({
        target: { tabId },
        world: "ISOLATED",
        args: [queueEntries, openQueue === true, linkedLabel],
        func: (entries, openPanel, label) => globalThis.__opc_legacyOverlay.showConnection(entries, openPanel, label)
      });
    } catch (error) {
      warn("Failed to inject connection overlay", { tabId, error: error instanceof Error ? error.message : String(error) });
    }
  }

  async function removeConnectionOverlay(tabId) {
    try {
      await scripting.executeScript({
        target: { tabId },
        world: "ISOLATED",
        files: ["injected/dom.js", "injected/legacy-overlay.js"]
      });
      await scripting.executeScript({
        target: { tabId },
        world: "ISOLATED",
        func: () => globalThis.__opc_legacyOverlay.removeConnection()
      });
    } catch {}
  }

  async function showOverlayMessage(tabId, method, message) {
    await scripting.executeScript({
      target: { tabId },
      world: "ISOLATED",
      files: ["injected/dom.js", "injected/legacy-overlay.js"]
    });
    await scripting.executeScript({
      target: { tabId },
      world: "ISOLATED",
      args: [method, message],
      func: (name, text) => globalThis.__opc_legacyOverlay[name](text)
    });
  }

  async function showSessionPicker(tabId, sessions, context = { instanceCount: sessions.length ? 1 : 0 }, currentSessionId = null) {
    if (sidePanelSupported)
      return;
    await scripting.executeScript({
      target: { tabId },
      world: "ISOLATED",
      files: ["injected/dom.js", "injected/legacy-picker.js"]
    });
    await scripting.executeScript({
      target: { tabId },
      world: "ISOLATED",
      args: [sessions.slice(0, 24), context, currentSessionId],
      func: (items, pickerContext, selectedSessionId) => globalThis.__opc_legacyPicker.showSessions(items, pickerContext, selectedSessionId)
    });
  }

  async function runAnnotationPicker(tabId) {
    log("Starting annotation picker", { tabId });
    await scripting.executeScript({
      target: { tabId },
      world: "ISOLATED",
      files: ["injected/dom.js", "injected/legacy-picker.js"]
    });
    const result = await scripting.executeScript({
      target: { tabId },
      world: "ISOLATED",
      func: () => globalThis.__opc_legacyPicker.runAnnotationPicker()
    });
    const picked = result[0]?.result || null;
    if (!picked) {
      warn("Annotation picker returned no result", { tabId });
      return null;
    }
    if (picked.cancelled === true) {
      log("Annotation picker cancelled", { tabId });
    } else {
      log("Annotation picker selected element", {
        tabId,
        selector: picked.element?.selector,
        tag: picked.element?.tag,
        commentLength: typeof picked.comment === "string" ? picked.comment.length : 0
      });
    }
    return picked;
  }

  return {
    injectConnectionOverlay,
    removeConnectionOverlay,
    showAnnotationError: (tabId, message) => showOverlayMessage(tabId, "showError", message),
    showSendToast: (tabId, message) => showOverlayMessage(tabId, "showSent", message),
    showSessionPicker,
    runAnnotationPicker
  };
}

globalThis.createInjectedUiClient = createInjectedUiClient;
