"use strict";

function createQueueMessageHandlers({ queues, replay, scopeForTab, summarize, recrop, resend, send, showOverlay }) {
  function requireTab(tab) {
    if (tab?.id === undefined)
      throw new Error("No active tab found");
    return tab.id;
  }

  return Object.freeze({
    async update_queue(message, tab) {
      const tabId = requireTab(tab);
      if (typeof message.id !== "string" || !message.id)
        throw new Error("id is required");
      const scope = scopeForTab(tabId);
      if (!scope)
        throw new Error("Tab is not connected to an OpenCode instance");
      const comment = typeof message.comment === "string" ? message.comment : "";
      return { ok: true, updated: await queues.update(scope, message.id, { comment }) };
    },
    async update_queue_element(message, tab) {
      requireTab(tab);
      return await recrop(tab, message);
    },
    async queue_shots(_message, tab) {
      const scope = scopeForTab(requireTab(tab));
      const entries = await queues.withScreenshots(scope, queues.list(scope));
      const shots = {};
      for (const entry of entries) {
        if (entry?.screenshot?.dataUrl && entry.id)
          shots[entry.id] = entry.screenshot.dataUrl;
      }
      return { ok: true, shots };
    },
    async done_shots(message, tab) {
      const tabId = requireTab(tab);
      const scope = scopeForTab(tabId);
      const attemptId = typeof message.attemptId === "string" ? message.attemptId : "";
      const record = scope ? queues.listHistory(scope).find((item) => item.attemptId === attemptId && item.completedAt) : null;
      const shots = {};
      for (const entry of record?.snapshots || []) {
        if (!entry?.id || !entry.hasScreenshot)
          continue;
        const screenshot = await replay.load(scope, attemptId, entry.id).catch(() => null);
        if (screenshot)
          shots[entry.id] = screenshot;
      }
      return { ok: true, shots };
    },
    async resend_done_annotation(message, tab) {
      requireTab(tab);
      if (typeof message.attemptId !== "string" || typeof message.entryId !== "string")
        throw new Error("attemptId and entryId are required");
      return await resend(tab, message.attemptId, message.entryId, message.comment);
    },
    async clear_history(message, tab) {
      const scope = scopeForTab(requireTab(tab));
      const attemptId = typeof message.attemptId === "string" ? message.attemptId : "";
      const cleared = !scope
        ? false
        : attemptId
          ? await queues.removeHistoryAttempt(scope, attemptId)
          : await queues.clearHistory(scope, { doneOnly: message.doneOnly === true });
      return { ok: true, cleared };
    },
    async show_annotation_queue(_message, tab) {
      const tabId = requireTab(tab);
      await showOverlay(tabId, true);
      return { ok: true, queued: queues.list(scopeForTab(tabId)).length };
    },
    async remove_queued_annotation(message, tab) {
      const tabId = requireTab(tab);
      await queues.remove(scopeForTab(tabId), message.id);
      await showOverlay(tabId, true);
      return { ok: true };
    },
    async clear_queue(message, tab) {
      const tabId = requireTab(tab);
      const scope = scopeForTab(tabId);
      const hadEntries = await queues.clear(scope, { todoOnly: message.todoOnly === true });
      await showOverlay(tabId, hadEntries);
      return { ok: true };
    },
    async send_queued_annotations(message, tab, sender) {
      requireTab(tab);
      return await send(tab, { pageToast: Boolean(sender?.tab) });
    },
    async get_queue_for_copy(_message, tab) {
      const annotations = queues.list(scopeForTab(requireTab(tab))).map(summarize);
      return { ok: true, annotations, screenshotsRetained: annotations.filter((entry) => entry.hasScreenshot).length };
    }
  });
}
