"use strict";

function createDoneReplayService({ claims, queues, replay, attachmentKey }) {
  async function resend(tab, attemptId, entryId, comment) {
    const claim = claims.get(tab?.id);
    if (!claim?.baseUrl || !claim?.sessionId)
      throw new Error("Tab is not connected to an OpenCode instance");
    const scope = claim.sessionId;
    const record = queues.listHistory(scope).find((item) => item.attemptId === attemptId && item.completedAt);
    const snapshot = record?.snapshots?.find((item) => item.id === entryId);
    if (!snapshot)
      throw new Error("Completed annotation is no longer available");
    const dataUrl = await replay.load(scope, attemptId, entryId);
    if (!dataUrl)
      throw new Error("Original screenshot is unavailable");
    const attachment = snapshot.hasAttachment ? await replay.load(scope, attemptId, attachmentKey(entryId)) : null;
    if (snapshot.hasAttachment && !attachment)
      throw new Error("The pasted image is unavailable.");
    const prompt = typeof comment === "string" ? comment : snapshot.comment;
    if (claims.get(tab.id) !== claim)
      throw new Error("The connected chat changed. Reopen the completed annotation.");
    const id = await queues.add(scope, {
      comment: prompt,
      page: snapshot.page,
      element: snapshot.element,
      viewport: snapshot.viewport,
      targetMode: snapshot.targetMode,
      waitingToSend: true,
      attachment,
      screenshot: { mime: dataUrl.match(/^data:([^;,]+)/)?.[1] || "image/png", dataUrl }
    });
    if (!id)
      throw new Error("Could not queue annotation");
    return { ok: true, waiting: 1 };
  }

  return Object.freeze({ resend });
}
