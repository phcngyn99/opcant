"use strict";

function createAnnotationDeliveryService({ postJson, buildClaimBody, rememberSession, removeQueued }) {
  async function deliver(tab, claim, scope, sessionId, entries) {
    let sent = 0;
    let failure = null;
    for (const entry of entries) {
      try {
        await postJson(claim.baseUrl, "/annotation", {
          ...buildClaimBody(tab.id, claim.sessionId, claim),
          sessionId,
          annotation: {
            comment: entry.comment,
            page: entry.page,
            element: entry.element,
            viewport: entry.viewport,
            screenshot: entry.screenshot,
            attachment: entry.attachment
          }
        });
        rememberSession(tab.id, sessionId);
        await removeQueued(scope, entry.id);
        sent += 1;
      } catch (error) {
        failure = error instanceof Error ? error : new Error(String(error));
        break;
      }
    }
    return { sent, failure };
  }
  return Object.freeze({ deliver });
}
