function createPanelSelectionActions({
  state,
  sendMessage,
  sendToBackground,
  ensureOriginAccess,
  currentTab,
  render,
  toast
}) {
  async function startAnnotationOnTab(tabId) {
    const response = await sendToBackground({ type: "panel_start_annotation", tabId });
    if (!response?.ok)
      throw new Error(response?.error || "Failed to start selection");
  }

  async function startAnnotation() {
    try {
      await ensureOriginAccess();
      const tab = await currentTab();
      await startAnnotationOnTab(tab?.id);
    } catch (error) {
      toast("error", error?.message || String(error));
    }
    render();
  }

  async function cancelSelection() {
    try {
      const response = await sendMessage({ type: "panel_cancel_selection" });
      if (!response?.ok) {
        toast("error", response?.error || "Failed to cancel selection");
        return;
      }
      state.selection = null;
      render();
    } catch (error) {
      toast("error", error?.message || String(error));
    }
  }

  async function reselectElement() {
    if (state.pending)
      return;
    try {
      const response = await sendMessage({ type: "panel_reselect_element" });
      if (!response?.ok) {
        toast("error", response?.error || "Failed to reselect");
        return;
      }
      if (state.selection)
        state.selection = { phase: "hover", element: null, viewport: null };
      render();
    } catch (error) {
      toast("error", error?.message || String(error));
    }
  }

  return { startAnnotationOnTab, startAnnotation, cancelSelection, reselectElement };
}

globalThis.createPanelSelectionActions = createPanelSelectionActions;
