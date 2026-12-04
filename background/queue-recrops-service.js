"use strict";

function createQueueRecropService({
  queues,
  scopeForTab,
  isAreaTag,
  samePageOrigin,
  findGrownParent,
  captureVisibleTab,
  cropScreenshot,
  getCurrentTab,
  saveQueuedScreenshot
}) {
  async function recrop(tab, message) {
    if (typeof message.id !== "string" || !message.id)
      throw new Error("id is required");
    if (message.direction !== "grow" && message.direction !== "shrink")
      throw new Error("direction must be grow or shrink");
    const scope = scopeForTab(tab?.id);
    if (!scope)
      throw new Error("Tab is not connected to an OpenCode instance");
    const entry = queues.list(scope).find((item) => item.id === message.id);
    if (!entry)
      throw new Error("This annotation is no longer in the queue.");
    if (!entry.element || isAreaTag(entry.element.tag) || !entry.hasScreenshot)
      throw new Error("Only element picks can be re-cropped.");
    if (!samePageOrigin(entry.page?.url, tab.url))
      throw new Error("The page has changed since the annotation was added.");
    const previousStack = Array.isArray(entry.elementStack) ? entry.elementStack : [];
    let info;
    let nextStack;
    if (message.direction === "shrink") {
      const stack = previousStack.slice();
      info = stack.pop();
      if (!info || typeof info !== "object")
        throw new Error("Nothing earlier to shrink back to.");
      nextStack = stack;
    } else {
      const payload = await findGrownParent(tab.id, entry.element.selector);
      if (!payload?.found) {
        if (payload?.boundary)
          return { ok: true, moved: false };
        throw new Error("Original element is gone from the page");
      }
      info = payload.element;
      nextStack = [...previousStack, entry.element];
    }
    const shot = await captureVisibleTab(tab.windowId);
    const dataUrl = await cropScreenshot(tab.id, shot, info.rect, entry.viewport) || shot;
    const current = await getCurrentTab(tab.id);
    if (!current?.active || !samePageOrigin(entry.page?.url, current.url))
      throw new Error("The page has changed since the annotation was added.");
    await saveQueuedScreenshot(scope, entry.id, dataUrl);
    const saved = await queues.replaceElement(scope, entry.id, { element: info, elementStack: nextStack });
    if (!saved)
      throw new Error("This annotation is no longer in the queue.");
    return { ok: true, moved: true, element: info, previewUrl: dataUrl };
  }

  return Object.freeze({ recrop });
}
