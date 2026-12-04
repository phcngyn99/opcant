"use strict";

function createDonePresenter({ state, sendMessage, render, toast, refreshState }) {
  function setPrompt(value) {
    state.editDonePrompt = value;
  }

  async function startEdit(attempt, entry) {
    state.editingDoneId = attempt.attemptId;
    state.editingDoneEntryId = entry.id;
    state.editDonePrompt = entry.comment || "";
    state.focusDoneEdit = true;
    const key = `${attempt.attemptId}:${entry.id}`;
    if (!state.doneShots[key]) {
      try {
        const response = await sendMessage({ type: "done_shots", attemptId: attempt.attemptId });
        if (response?.ok && response.shots?.[entry.id]) {
          state.doneShots[key] = response.shots[entry.id];
          render();
        } else {
          state.doneShotErrors[key] = true;
          render();
          toast("error", "Original screenshot is unavailable");
        }
      } catch {
        state.doneShotErrors[key] = true;
        render();
        toast("error", "Original screenshot is unavailable");
      }
    }
    render();
  }

  function cancelEdit() {
    if (state.doneBusy)
      return;
    state.editingDoneId = null;
    state.editingDoneEntryId = null;
    state.editDonePrompt = "";
    render();
  }

  async function resend() {
    if (state.doneBusy || !state.editDonePrompt.trim())
      return;
    state.doneBusy = true;
    render();
    try {
      const response = await sendMessage({
        type: "resend_done_annotation",
        attemptId: state.editingDoneId,
        entryId: state.editingDoneEntryId,
        comment: state.editDonePrompt
      });
      if (!response?.ok)
        throw new Error(response?.error || "Could not resend annotation");
      state.editingDoneId = null;
      state.editingDoneEntryId = null;
      state.editDonePrompt = "";
      toast("success", response.waiting ? "Annotation queued" : "Annotation resent");
    } catch (error) {
      toast("error", error instanceof Error ? error.message : "Could not resend annotation");
    } finally {
      state.doneBusy = false;
      await refreshState();
    }
  }

  return Object.freeze({ setPrompt, startEdit, cancelEdit, resend });
}
