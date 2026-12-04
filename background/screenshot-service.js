"use strict";

function createScreenshotService({
  scripting,
  tabs,
  sendSelectionCommand,
  getSelectionSession,
  delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  setTimer = (callback, ms) => setTimeout(callback, ms),
  clearTimer = (timer) => clearTimeout(timer),
  timeoutMs = 10_000,
  now = () => Date.now(),
  minCaptureIntervalMs = 500
}) {
  const captureQueues = new Map();
  const lastCaptureAt = new Map();

  async function cropScreenshot(tabId, dataUrl, rect, viewport, padding = 12) {
    try {
      await scripting.executeScript({
        target: { tabId },
        world: "ISOLATED",
        files: ["injected/dom.js"]
      });
      const results = await scripting.executeScript({
        target: { tabId },
        world: "ISOLATED",
        func: (source, rectArg, viewportArg, pad) => globalThis.__opc_cropDataUrl(source, rectArg, viewportArg, pad),
        args: [dataUrl, rect, viewport, padding]
      });
      return results[0]?.result || null;
    } catch {
      return null;
    }
  }

  async function captureWithoutHighlight(tabId, windowId, session) {
    if (!await sendSelectionCommand(tabId, "opc_selection_hide_highlight"))
      throw new Error("The selection is unavailable. Select the target again.");
    await delay(60);
    try {
      if (getSelectionSession(tabId) !== session || !(await tabs.get(tabId)).active)
        throw new Error("Return to the selected page to capture it.");
      return await captureVisibleTabWithTimeout(windowId, timeoutMs, tabId);
    } finally {
      if (getSelectionSession(tabId) === session)
        await sendSelectionCommand(tabId, "opc_selection_show_highlight");
    }
  }

  async function captureVisibleTabWithTimeout(windowId, duration = timeoutMs, expectedTabId = null) {
    const previous = captureQueues.get(windowId) || Promise.resolve();
    let release;
    const slot = new Promise((resolve) => { release = resolve; });
    const tail = previous.catch(() => {}).then(() => slot);
    captureQueues.set(windowId, tail);
    await previous.catch(() => {});
    let timer = null;
    try {
      const last = lastCaptureAt.get(windowId);
      if (Number.isFinite(last)) {
        const wait = minCaptureIntervalMs - (now() - last);
        if (wait > 0)
          await delay(wait);
      }
      if (expectedTabId !== null) {
        const tab = await tabs.get(expectedTabId);
        if (!tab?.active || tab.windowId !== windowId)
          throw new Error("Return to the selected page to capture it.");
      }
      lastCaptureAt.set(windowId, now());
      const timeout = new Promise((_, reject) => {
        timer = setTimer(() => reject(new Error("Screenshot capture timed out. The tab may have navigated. Reconnect and try again.")), duration);
      });
      return await Promise.race([tabs.captureVisibleTab(windowId, { format: "png" }), timeout]);
    } finally {
      if (timer)
        clearTimer(timer);
      release();
      if (captureQueues.get(windowId) === tail)
        captureQueues.delete(windowId);
    }
  }

  return Object.freeze({ cropScreenshot, captureWithoutHighlight, captureVisibleTabWithTimeout });
}
