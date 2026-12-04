function createPanelPermissionPresenter({ state, isHidden, sendToBackground, render, toast }) {
  let permissionRequests = [];
  let permissionScope = "";
  let permissionBusy = false;

  function currentPermissionScope() {
    return state.claim && state.tab ? `${state.tab.id}:${state.claim.sessionId}` : "";
  }
  function snapshot() {
    const scope = currentPermissionScope();
    return {
      request: permissionScope === scope ? permissionRequests[0] || null : null,
      busy: permissionBusy
    };
  }
  function scopeChanged() {
    return permissionScope !== currentPermissionScope();
  }
  async function refreshPermissions() {
    const scope = currentPermissionScope();
    if (!scope || permissionBusy || isHidden())
      return;
    const { id: tabId } = state.tab;
    const { sessionId } = state.claim;
    try {
      const response = await sendToBackground({ type: "panel_permissions", tabId, sessionId });
      if (!response?.ok || scope !== currentPermissionScope() || permissionBusy)
        return;
      const requests = Array.isArray(response.requests) ? response.requests : [];
      if (scope !== permissionScope || JSON.stringify(requests) !== JSON.stringify(permissionRequests)) {
        permissionScope = scope;
        permissionRequests = requests;
        render();
      }
    } catch {}
  }
  async function replyToPermission(requestId, decision) {
    if (permissionBusy || permissionScope !== currentPermissionScope())
      return;
    const { id: tabId } = state.tab;
    const { sessionId } = state.claim;
    permissionBusy = true;
    render();
    try {
      const response = await sendToBackground({
        type: "panel_permission_reply", tabId, sessionId, requestId, decision
      });
      if (!response?.ok)
        throw new Error(response?.error || "Could not send permission reply.");
      permissionRequests = permissionRequests.filter((request) => request.id !== requestId);
    } catch (error) {
      toast("error", error.message);
    } finally {
      permissionBusy = false;
      render();
      void refreshPermissions();
    }
  }
  return Object.freeze({ snapshot, scopeChanged, refreshPermissions, replyToPermission });
}

globalThis.createPanelPermissionPresenter = createPanelPermissionPresenter;
