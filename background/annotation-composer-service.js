"use strict";

function createAnnotationComposerService({ sessions, scopeForTab, queues, captureSelection, normalizeTargetMode, now = () => Date.now(), warn, exit, enter }) {
  async function submit(tabId, message) {
    const session = sessions.get(tabId);
    if (session?.phase !== "locked" || !session.element)
      throw new Error("Select an element or area first.");
    if (session.saving)
      throw new Error("An annotation is being added.");
    const scope = scopeForTab(tabId);
    if (!scope || scope !== session.scope)
      throw new Error("The connected chat changed. Start annotation again.");
    const comment = typeof message.comment === "string" ? message.comment.trim() : "";
    const attachment = message.attachment ?? null;
    const validImage = (dataUrl) => typeof dataUrl === "string" &&
      dataUrl.length <= Math.ceil(2 * 1024 * 1024 / 3) * 4 + 32 &&
      /^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(dataUrl);
    if (attachment !== null && !validImage(attachment) &&
      (!Array.isArray(attachment) || attachment.length < 1 || attachment.length > 3 ||
        !attachment.every((image) => Number.isSafeInteger(image?.number) && image.number > 0 && validImage(image.dataUrl)) ||
        new Set(attachment.map((image) => image.number)).size !== attachment.length))
      throw new Error("Paste up to 3 PNG, JPEG, or WebP images up to 2 MB each.");
    session.saving = true;
    try {
      await session.capture;
      const dataUrl = session.previewUrl || await captureSelection(tabId, session);
      if (sessions.get(tabId) !== session || scopeForTab(tabId) !== scope)
        throw new Error("The selection changed. Start annotation again.");
      session.previewUrl = dataUrl;
      try {
        await queues.add(scope, {
          comment,
          attachment,
          targetMode: normalizeTargetMode(message.targetMode),
          page: session.page,
          element: session.element,
          viewport: session.viewport,
          screenshot: { mime: "image/png", dataUrl },
          createdAt: now()
        });
      } catch (error) {
        warn("Failed to persist annotation queue", {
          tabId,
          error: error instanceof Error ? error.message : String(error)
        });
        throw new Error("Could not save the annotation. Send or remove queued annotations and try again.");
      }
    } finally {
      session.saving = false;
    }
    if (sessions.get(tabId) !== session)
      return;
    if (message.finish === true)
      await exit(tabId);
    else
      await enter(tabId);
  }

  return Object.freeze({ submit });
}
