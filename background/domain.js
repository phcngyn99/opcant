"use strict";

function normalizeTargetMode(value) {
  return value === "subagent" ? "subagent" : "main";
}

function isAreaTag(tag) {
  return tag === "region" || tag === "viewport";
}

function toQueueSummary(entry) {
  const element = entry?.element || null;
  return {
    id: entry?.id,
    comment: entry?.comment,
    targetMode: normalizeTargetMode(entry?.targetMode),
    waitingToSend: entry?.waitingToSend === true,
    hasAttachment: entry?.hasAttachment === true,
    tag: element?.tag,
    selector: element?.selector,
    page: entry?.page ? { url: entry.page.url || "", title: entry.page.title || "" } : null,
    element: element ? {
      selector: element.selector || "",
      domPath: element.domPath || "",
      tag: element.tag || "",
      role: element.role || "",
      text: typeof element.text === "string" ? element.text : "",
      ariaLabel: element.ariaLabel ?? null,
      id: element.id ?? null,
      className: typeof element.className === "string" ? element.className : "",
      rect: element.rect ? {
        x: element.rect.x ?? element.rect.left ?? 0,
        y: element.rect.y ?? element.rect.top ?? 0,
        width: element.rect.width ?? 0,
        height: element.rect.height ?? 0
      } : null
    } : null,
    viewport: entry?.viewport || null,
    hasScreenshot: entry?.hasScreenshot === true || !!(entry?.screenshot && typeof entry.screenshot.dataUrl === "string"),
    createdAt: entry?.createdAt ?? null
  };
}

function hasPendingExecution(history, sessionId, activity, now = Date.now(), settleMs = 3000) {
  const updatedAt = typeof activity?.updatedAt === "number"
    ? activity.updatedAt
    : Date.parse(activity?.updatedAt || "");
  const settled = ["done", "failed", "cancelled"].includes(activity?.state) && now - updatedAt >= settleMs;
  return history.some((record) =>
    ["sent", "partial"].includes(record?.status) &&
    (record.targetSessionIds || []).includes(sessionId) &&
    !record.completedAt &&
    !(settled && updatedAt >= (Number(record.targetSentAt?.[sessionId]) || Number(record.timestamp))) &&
    !["done", "failed", "cancelled"].includes(record.executionStates?.[sessionId]?.state)
  );
}

var MESSAGE_TYPE = Object.freeze({
  START_ANNOTATION: "start_annotation_from_overlay",
  CONNECT_TAB: "connect_tab_to_session",
  DISCONNECT_TAB: "disconnect_tab",
  REFRESH_SESSIONS: "refresh_sessions",
  SHOW_QUEUE: "show_annotation_queue",
  REMOVE_QUEUED: "remove_queued_annotation",
  CLEAR_QUEUE: "clear_queue",
  SEND_QUEUE: "send_queued_annotations",
  CLOSE_SESSION: "close_session",
  PANEL_GET_STATE: "panel_get_state",
  PANEL_VISIBILITY: "panel_visibility",
  CLEAR_HISTORY: "clear_history",
  QUEUE_SHOTS: "queue_shots",
  DONE_SHOTS: "done_shots",
  RESEND_DONE: "resend_done_annotation",
  UPDATE_QUEUE: "update_queue",
  UPDATE_QUEUE_ELEMENT: "update_queue_element",
  PANEL_PERMISSIONS: "panel_permissions",
  PANEL_PERMISSION_REPLY: "panel_permission_reply",
  PANEL_START: "panel_start_annotation",
  PANEL_CANCEL: "panel_cancel_selection",
  PANEL_SUBMIT: "panel_submit_annotation",
  PANEL_RESELECT: "panel_reselect_element",
  SELECTION_PICK: "selection_pick",
  SELECTION_CANCEL: "selection_cancel",
  SELECTION_EXITED: "selection_exited",
  SELECTION_NAVIGATE: "selection_navigate",
  GET_QUEUE_COPY: "get_queue_for_copy"
});

function isSupportedMessage(message) {
  const type = typeof message === "object" && message !== null ? message.type : undefined;
  return typeof type === "string" && Object.values(MESSAGE_TYPE).includes(type);
}
