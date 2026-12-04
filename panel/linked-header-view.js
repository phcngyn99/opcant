function createLinkedHeaderView({
  state,
  h,
  icon,
  splitSessionTitleParts,
  brainPlaybackRate,
  documentApi,
  reloadPage,
  disconnectTab,
  now = () => Date.now()
}) {
  const activityLabels = {
    queued: "Queued",
    working: "Working",
    done: "Finished",
    failed: "Failed",
    cancelled: "Stopped"
  };
  const activityIcons = { done: "check", failed: "alert", cancelled: "dash", queued: "clock" };

  function activityStale(activity) {
    if (!activity?.state)
      return true;
    if (!["done", "failed", "cancelled"].includes(activity.state))
      return false;
    const since = activity.since ? Date.parse(activity.since) : NaN;
    return Number.isFinite(since) && now() - since > 600000;
  }

  function workingGlyphNode() {
    return h("span", {
      className: "status-glyph working-glyph",
      attrs: { "aria-hidden": "true" }
    });
  }

  function activityNode() {
    const activity = state.activity;
    if (activityStale(activity))
      return null;
    const label = activityLabels[activity.state] || activity.state;
    const attrs = {
      "data-state": activity.state,
      role: "status",
      "aria-label": label,
      "aria-live": "polite",
      "aria-atomic": "false",
      title: activity.detail || label
    };
    if (state.activityFresh)
      attrs["data-fresh"] = "true";
    const glyph = activity.state === "working"
      ? workingGlyphNode()
      : h("span", { className: "status-glyph", attrs: { "aria-hidden": "true" } }, [icon(activityIcons[activity.state] || "dot", 13)]);
    return h("span", { className: "status", attrs }, [glyph]);
  }

  function syncActivityTitle() {
    const suffix = state.claim
      ? ({ working: " · working", done: " · finished", failed: " · failed" }[state.activity?.state] || "")
      : "";
    const next = `Anno Pro Max${suffix}`;
    if (documentApi.title !== next)
      documentApi.title = next;
  }

  function updateActivityClock() {
    const status = documentApi.querySelector(".status");
    if (!status)
      return;
    if (activityStale(state.activity)) {
      status.remove();
      return;
    }
    const brain = status.querySelector(".working-glyph");
    const turn = brain?.getAnimations().find((animation) => animation.animationName === "brain-turn");
    const rate = brainPlaybackRate(state.activity);
    if (turn && turn.playbackRate !== rate)
      turn.updatePlaybackRate(rate);
  }

  function headerSlotNode(child) {
    return h("div", { className: "header-slot" }, child ? [child] : []);
  }

  function panelHeaderNode({ titleChildren, startAction = null, endAction = null }) {
    return h("div", { className: "chat-header" }, [
      h("div", { className: "header panel-header" }, [
        h("div", { className: "row header-title" }, titleChildren || []),
        h("div", { className: "header-actions", attrs: { role: "group", "aria-label": "Panel actions" } }, [
          headerSlotNode(startAction),
          headerSlotNode(endAction)
        ])
      ])
    ]);
  }

  function linkedTitleNode(label) {
    const text = String(label || "").trim() || "Connected";
    const parts = splitSessionTitleParts(text);
    const children = [];
    parts.forEach((part, index) => {
      children.push(h("span", { className: "linked-title-part", text: part.text }));
      if (index < parts.length - 1) {
        const separator = part.sep && part.sep.trim() ? part.sep.trim() : "·";
        children.push(h("span", {
          className: "linked-title-sep",
          text: separator,
          attrs: { "aria-hidden": "true" }
        }));
      }
    });
    return h("span", { className: "linked-title", attrs: { title: text } }, children);
  }

  function linkedChatNode() {
    const claim = state.claim;
    const label = claim?.sessionLabel || claim?.sessionId || "Connected";
    const reload = state.activity?.state === "done"
      ? h("button", {
        className: "icon-btn",
        attrs: { type: "button", title: "Reload the page to see the changes", "aria-label": "Reload the page" },
        on: { click: reloadPage }
      }, [icon("refresh")])
      : null;
    const back = h("button", {
      className: "icon-btn",
      attrs: { type: "button", title: "Back to chats", "aria-label": "Back to chats" },
      on: { click: disconnectTab }
    }, [icon("back")]);
    return panelHeaderNode({
      titleChildren: [h("div", { className: "linked-label" }, [linkedTitleNode(label), activityNode()])],
      startAction: reload,
      endAction: back
    });
  }

  return { activityNode, syncActivityTitle, updateActivityClock, panelHeaderNode, linkedChatNode };
}

globalThis.createLinkedHeaderView = createLinkedHeaderView;
