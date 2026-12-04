"use strict";

function createLegacyAnnotationService({
  getActiveTab,
  claims,
  postJson,
  claimRequestBody,
  runPicker,
  captureScreenshot,
  cropScreenshot,
  queues,
  normalizeTargetMode,
  injectOverlay,
  showError,
  log,
  warn,
  now = () => Date.now()
}) {
  async function start(tabOverride) {
    const tab = tabOverride?.id ? tabOverride : await getActiveTab();
    if (!tab?.id || !tab.windowId)
      throw new Error("No active tab found");
    const claim = claims.get(tab.id);
    if (!claim?.baseUrl || !claim?.sessionId)
      throw new Error("Tab is not connected to an OpenCode instance");
    try {
      await postJson(claim.baseUrl, "/claim", claimRequestBody(tab.id, claim.sessionId, claim));
    } catch (error) {
      warn("Failed to refresh upstream tab claim before annotating", {
        tabId: tab.id,
        sessionId: claim.sessionId,
        error: error instanceof Error ? error.message : String(error)
      });
    }
    log("Starting annotation queue mode", {
      tabId: tab.id,
      windowId: tab.windowId,
      url: tab.url,
      title: tab.title
    });
    let queued = 0;
    for (;;) {
      const picked = await runPicker(tab.id);
      if (!picked || picked.cancelled === true)
        break;
      log("Capturing annotation screenshot", { tabId: tab.id, windowId: tab.windowId });
      const screenshot = await captureScreenshot(tab.windowId, tab.id);
      const cropped = await cropScreenshot(tab.id, screenshot, picked.element?.rect, picked.viewport);
      const dataUrl = cropped || screenshot;
      log("Captured annotation screenshot", {
        tabId: tab.id,
        cropped: !!cropped,
        bytesApprox: Math.round(dataUrl.length * 3 / 4)
      });
      try {
        await queues.add(claim.sessionId, {
          comment: picked.comment || "",
          targetMode: normalizeTargetMode(picked.targetMode),
          page: {
            url: tab.url || "",
            title: tab.title || ""
          },
          element: picked.element,
          viewport: picked.viewport,
          screenshot: {
            mime: "image/png",
            dataUrl
          },
          createdAt: now()
        });
      } catch (error) {
        const text = error instanceof Error ? error.message : String(error);
        warn("Failed to persist annotation queue", { tabId: tab.id, error: text });
        await showError(tab.id, "Annotation queue is full - send or remove queued annotations");
        break;
      }
      queued += 1;
      log("Annotation queued", {
        tabId: tab.id,
        selector: picked.element?.selector,
        commentLength: (picked.comment || "").length,
        queued
      });
      await injectOverlay(tab.id, true);
      if (picked.finish === true)
        break;
    }
    return { cancelled: false, queued };
  }

  return { start };
}
