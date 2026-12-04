function createQueueActions({
  state,
  sendMessage,
  queuePresenter,
  loadQueueShots,
  refreshState,
  render,
  toast,
  todoEntries,
  flySendPlane,
  formatUnsentMarkdown,
  sentPreviews,
  clearTimeoutApi,
  documentApi,
  navigatorApi
}) {
  async function sendQueue(event) {
    const launchPlane = event?.currentTarget?.classList.contains("send");
    if (state.pending)
      return;
    if (!todoEntries().length) {
      toast("error", "No queued annotations to send");
      return;
    }
    state.pending = true;
    render();
    try {
      if (state.editTimer)
        clearTimeoutApi(state.editTimer);
      state.editTimer = null;
      if (!await queuePresenter.saveNow())
        return;
      await loadQueueShots();
      const previews = { ...state.queueShots };
      if (launchPlane)
        flySendPlane();
      const response = await sendMessage({ type: "send_queued_annotations" });
      for (const entry of response?.history?.snapshots?.slice(0, response.sent) || []) {
        if (previews[entry.id])
          sentPreviews.set(entry.id, previews[entry.id]);
      }
      while (sentPreviews.size > 12)
        sentPreviews.delete(sentPreviews.keys().next().value);
      if (response?.ok) {
        state.sendFailed = null;
      } else {
        state.sendFailed = {
          sent: response?.sent || 0,
          failed: response?.failed || state.queue.length,
          error: response?.error || "Failed to send annotations"
        };
      }
    } catch (error) {
      state.sendFailed = { sent: 0, failed: state.queue.length, error: error?.message || String(error) };
    } finally {
      state.pending = false;
      render();
      refreshState();
    }
  }

  async function clearQueue() {
    try {
      const response = await sendMessage({ type: "clear_queue", todoOnly: true });
      if (!response?.ok) {
        toast("error", response?.error || "Failed to clear queue");
        return;
      }
      state.sendFailed = null;
      await refreshState();
    } catch (error) {
      toast("error", error?.message || String(error));
    }
  }

  async function removeQueued(id) {
    try {
      const response = await sendMessage({ type: "remove_queued_annotation", id });
      if (!response?.ok)
        toast("error", response?.error || "Failed to remove annotation");
      else
        await refreshState();
    } catch (error) {
      toast("error", error?.message || String(error));
    }
  }

  async function copyTextToClipboard(text) {
    if (navigatorApi?.clipboard?.writeText) {
      try {
        await navigatorApi.clipboard.writeText(text);
        return;
      } catch {}
    }
    const textarea = documentApi.createElement("textarea");
    textarea.value = text;
    textarea.setAttribute("readonly", "");
    textarea.style.position = "fixed";
    textarea.style.top = "-9999px";
    textarea.style.opacity = "0";
    documentApi.body.appendChild(textarea);
    textarea.focus();
    textarea.select();
    try {
      const ok = documentApi.execCommand("copy");
      if (!ok)
        throw new Error("Copy command failed");
    } finally {
      textarea.remove();
    }
  }

  async function getCopyEntries() {
    try {
      const response = await sendMessage({ type: "get_queue_for_copy" });
      if (response?.ok && Array.isArray(response.annotations) && response.annotations.length)
        return response.annotations;
    } catch {}
    return Array.isArray(state.queue) ? state.queue : [];
  }

  async function copyUnsent() {
    if (state.copying)
      return;
    const entries = await getCopyEntries();
    if (!entries.length) {
      toast("error", "No queued annotations to copy");
      return;
    }
    state.copying = true;
    render();
    try {
      await copyTextToClipboard(formatUnsentMarkdown(entries));
      toast("success", entries.length === 1 ? "Copied 1 annotation" : `Copied ${entries.length} annotations`);
    } catch (error) {
      toast("error", error?.message ? `Copy failed: ${error.message}` : "Copy failed. Select and copy manually.");
    }
    state.copying = false;
    render();
  }

  async function copySingle(id) {
    if (state.copying)
      return;
    const entries = await getCopyEntries();
    const entry = entries.find((item) => item?.id === id) || entries[0];
    if (!entry) {
      toast("error", "No queued annotations to copy");
      return;
    }
    state.copying = true;
    render();
    try {
      await copyTextToClipboard(formatUnsentMarkdown([entry]));
      toast("success", "Copied 1 annotation");
    } catch (error) {
      toast("error", error?.message ? `Copy failed: ${error.message}` : "Copy failed. Select and copy manually.");
    }
    state.copying = false;
    render();
  }

  return { sendQueue, clearQueue, removeQueued, copyUnsent, copySingle };
}

globalThis.createQueueActions = createQueueActions;
