function createQueuePresenter({
  state,
  sendUpdate,
  render,
  toast,
  documentApi,
  setTimeoutApi,
  clearTimeoutApi
}) {
  let saves = Promise.resolve();
  async function saveEdit(finish = true) {
    const id = state.editingQueueId;
    const comment = state.editComment;
    const tabId = state.tab?.id;
    const entry = state.queue.find((item) => item.id === id);
    if (!id || !entry)
      return true;
    const save = async () => {
      if (comment !== entry.comment) {
        const response = await sendUpdate({ type: "update_queue", tabId, id, comment });
        if (!response?.ok || response.updated === false)
          throw new Error(response?.error || "Could not save");
        entry.comment = comment;
      }
    };
    saves = saves.catch(() => {}).then(save);
    try {
      await saves;
      if (state.editingQueueId !== id || state.editComment !== comment)
        return true;
      if (finish) {
        state.editingQueueId = null;
        state.editComment = "";
        render();
      }
      return true;
    } catch (error) {
      toast("error", error instanceof Error ? error.message : "Could not save");
      return false;
    }
  }
  function startEdit(entry) {
    const node = documentApi.querySelector(`[data-queue-id="${entry.id}"]`);
    const height = node ? Math.round(node.getBoundingClientRect().height) : 0;
    state.editingQueueId = entry.id;
    state.editComment = typeof entry.comment === "string" ? entry.comment : "";
    state.editHeight = height;
    state.focusEdit = true;
    render();
  }
  function cancelEdit() {
    if (state.editTimer)
      clearTimeoutApi(state.editTimer);
    state.editTimer = null;
    state.editingQueueId = null;
    state.editComment = "";
    render();
  }
  function input(event) {
    state.editComment = event.target.value;
    if (state.editTimer)
      clearTimeoutApi(state.editTimer);
    state.editTimer = setTimeoutApi(() => {
      state.editTimer = null;
      return saveEdit(false);
    }, 700);
  }
  function blur(event) {
    if (!event.target.isConnected)
      return;
    if (state.editTimer)
      clearTimeoutApi(state.editTimer);
    state.editTimer = null;
    return saveEdit();
  }
  function saveNow() {
    if (state.editTimer)
      clearTimeoutApi(state.editTimer);
    state.editTimer = null;
    return saveEdit();
  }
  return { startEdit, cancelEdit, input, blur, saveEdit, saveNow };
}

globalThis.createQueuePresenter = createQueuePresenter;
