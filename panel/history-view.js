function createHistoryView({
  h,
  icon,
  state,
  promptView,
  queueView,
  sectionToggleNode,
  motionCardAttrs,
  formatRelative,
  todoEntries,
  donePresenter,
  actions
}) {
  const badges = {
    sent: { label: "Queued" },
    partial: { label: "Partly sent", mark: "~" },
    failed: { label: "Failed", mark: "!" }
  };
  function historyStatus(attempt) {
    return attempt?.status === "sent" || attempt?.status === "partial" ? attempt.status : "failed";
  }
  function historyCountLabel(count) {
    const n = Number(count) || 0;
    return n === 1 ? "1 annotation" : `${n} annotations`;
  }
  function historySummary(snapshots, totalCount) {
    const list = Array.isArray(snapshots) ? snapshots : [];
    const count = list.length || Number(totalCount) || 0;
    const first = list.find((entry) => typeof entry?.comment === "string" && entry.comment.trim());
    if (!first)
      return historyCountLabel(count);
    const text = first.comment.trim();
    if (count > 1)
      return `${text} (+${count - 1} more)`;
    return text;
  }
  function annotationCards(attempt) {
    const snapshots = Array.isArray(attempt.snapshots) ? attempt.snapshots : [];
    if (attempt.status !== "sent" || snapshots.length <= 1)
      return [{ attempt, snapshots, singleRecord: true }];
    return snapshots.map((entry) => ({ attempt, snapshots: [entry], singleRecord: false }));
  }
  function recentDoneRecords(records) {
    return records.slice().sort((a, b) => b.completedAt - a.completedAt).flatMap(annotationCards).slice(0, 10);
  }
  function sentPreviewNode(preview, label = "Enlarge sent screenshot") {
    if (!preview)
      return null;
    return h("button", {
      className: "selection-preview-button",
      attrs: { type: "button", "aria-label": label },
      on: { click: (event) => {
        event.stopPropagation();
        actions.preview(preview);
      } }
    }, [h("img", {
      className: "selection-preview",
      attrs: { src: preview, alt: "Annotation screenshot" }
    })]);
  }
  function sentPromptNode(prompt) {
    return h("div", {
      className: "sent-prompt",
      attrs: { title: prompt }
    }, promptView.promptDisplayNodes(prompt));
  }
  function sentDetailNode(entry) {
    const preview = actions.getSentPreview(entry?.id);
    return h("div", { className: "sent-detail" }, [
      sentPreviewNode(preview),
      sentPromptNode(promptView.entryPromptText(entry))
    ]);
  }
  function sentDetailsNode(snapshots) {
    if (!Array.isArray(snapshots) || !snapshots.length)
      return null;
    return h("div", {
      className: "sent-details",
      attrs: { role: "region", "aria-label": "In-progress annotation details" }
    }, snapshots.map(sentDetailNode));
  }
  function historyMetaText(attempt, status, badge, working) {
    const sentCount = Number(attempt?.sentCount) || 0;
    const totalCount = Number(attempt?.totalCount) || 0;
    const when = formatRelative(attempt?.timestamp);
    let meta = working ? "Working" : badge.label;
    if (status !== "sent")
      meta += ` · ${sentCount} of ${totalCount}`;
    else if (totalCount > 1)
      meta += ` · ${totalCount}`;
    if (when)
      meta += ` · ${when}`;
    return meta;
  }
  function historyMarkNode(status, working, badge) {
    return h("div", {
      className: `history-mark ${working ? "working" : status}`,
      attrs: { "aria-hidden": "true" }
    }, [
      working
        ? h("span", { className: "spinner" }, [icon("spinner")])
        : status === "sent"
          ? icon("clock")
          : h("span", { text: badge.mark })
    ]);
  }
  function historyErrorNode(attempt, status) {
    if (status === "sent" || !attempt?.error)
      return null;
    const message = String(attempt.error);
    return h("div", {
      className: "history-error",
      text: message.length > 160 ? `${message.slice(0, 160)}…` : message,
      attrs: { title: message }
    });
  }
  function historyRetryNode(status) {
    if (status === "sent")
      return null;
    return h("button", {
      className: "btn small",
      attrs: { type: "button", title: "Re-send the still-queued entries" },
      disabled: state.pending || state.copying || !todoEntries().length,
      on: { click: actions.retry }
    }, [icon("send"), h("span", { text: "Retry" })]);
  }
  function historySummaryNode(summary, expandable, expanded, toggle) {
    if (!expandable)
      return h("div", { className: "history-summary", attrs: { title: summary } }, promptView.promptDisplayNodes(summary));
    return h("button", {
      className: "history-summary history-toggle",
      attrs: { type: "button", title: summary, "aria-expanded": String(expanded) },
      on: { click: toggle }
    }, promptView.promptDisplayNodes(summary));
  }
  function historyDismissNode(summary, attempt) {
    return h("div", { className: "history-dismiss" }, [
      h("button", {
        className: "icon-btn",
        text: "×",
        attrs: { type: "button", "aria-label": `Clear sent record for ${summary}`, title: "Clear record" },
        disabled: state.pending,
        on: { click: () => actions.clearHistoryAttempt(attempt) }
      })
    ]);
  }
  function annotationExecutionLabel(attempt, entry, mainSessionId) {
    if (!entry || !mainSessionId)
      return "Queued";
    const mode = queueView.queueTargetModeLabel(entry);
    const target = attempt.targetSessionIds?.find((id) =>
      mode === "Main" ? id === mainSessionId : id !== mainSessionId);
    const execution = attempt.executionStates?.[target];
    const baseline = attempt.targetExecutionIds?.[target];
    if (execution?.state === "done")
      return "Finished";
    if (execution?.state === "failed" || execution?.state === "cancelled")
      return "Awaiting confirmation";
    if (!execution || !baseline || execution.instanceId !== baseline.instanceId)
      return "Queued";
    const activeIndex = execution.executionId - baseline.executionId - 1;
    const entries = attempt.snapshots.filter((snapshot) => queueView.queueTargetModeLabel(snapshot) === mode);
    const index = entries.findIndex((snapshot) => snapshot.id === entry.id);
    if (index < 0 || activeIndex < 0 || activeIndex >= entries.length)
      return "Awaiting confirmation";
    if (execution.state === "working" && index === activeIndex)
      return "Working";
    if (index < activeIndex || (index === activeIndex && execution.state === "between"))
      return "Awaiting confirmation";
    return "Queued";
  }
  function historyItemNode({ attempt, snapshots, singleRecord }) {
    const status = historyStatus(attempt);
    const badge = status === "sent"
      ? { label: annotationExecutionLabel(attempt, snapshots[0], state.claim?.sessionId) }
      : badges[status];
    const working = badge.label === "Working";
    const stamp = Number(attempt?.timestamp) ? new Date(attempt.timestamp).toLocaleString() : "";
    const summary = snapshots.length
      ? snapshots.map((entry) => promptView.entryPromptText(entry)).join("\n")
      : historyCountLabel(attempt?.totalCount);
    const expandable = snapshots.length > 0;
    const rowId = singleRecord ? attempt.attemptId : JSON.stringify([attempt.attemptId, snapshots[0].id]);
    const expanded = expandable && state.openAttemptId === rowId;
    const toggle = () => actions.toggleAttempt(rowId, expanded);
    return h("div", {
      className: `history-item ${status}${expandable ? " expandable" : ""}`,
      attrs: status === "failed" ? undefined : motionCardAttrs("progress", singleRecord ? attempt.entryIds : [snapshots[0].id]),
      on: expandable ? { click: (event) => { if (!event.target.closest("button, a, .sent-details")) toggle(); } } : undefined
    }, [
      historyMarkNode(status, working, badge),
      h("div", { className: "history-content" }, [
        historySummaryNode(summary, expandable, expanded, toggle),
        h("div", {
          className: "history-meta",
          text: historyMetaText(singleRecord ? attempt : { ...attempt, totalCount: 1 }, status, badge, working),
          attrs: { title: stamp || null }
        }),
        historyErrorNode(attempt, status),
        historyRetryNode(status)
      ]),
      singleRecord ? historyDismissNode(summary, attempt) : h("span"),
      expanded ? sentDetailsNode(snapshots) : null
    ]);
  }
  function waitingItemNode(entry, index) {
    const summary = promptView.entryPromptText(entry);
    return h("div", { className: "history-item", attrs: motionCardAttrs("progress", [entry.id]) }, [
      h("div", { className: "history-mark queued" }, [icon("clock")]),
      h("div", { className: "history-content" }, [
        queueView.queueCommentNode(entry, index),
        h("div", { className: "history-meta", text: `Queued · ${queueView.queueTargetModeLabel(entry)}` })
      ]),
      h("div", { className: "history-dismiss" }, [
        h("button", {
          className: "icon-btn",
          text: "×",
          attrs: { type: "button", "aria-label": `Remove queued annotation: ${summary}`, title: "Remove queued annotation" },
          disabled: state.pending,
          on: { click: () => actions.removeQueued(entry.id) }
        })
      ])
    ]);
  }
  function visibleProgressHistory(history, todo) {
    const todoIds = new Set(todo.map((entry) => entry.id));
    return history.filter((attempt) =>
      historyStatus(attempt) !== "failed" ||
      !attempt.entryIds?.length ||
      attempt.entryIds.some((id) => todoIds.has(id))
    );
  }
  function historyNode() {
    const history = visibleProgressHistory(state.history, todoEntries());
    const waiting = state.queue.filter((entry) => entry.waitingToSend);
    const cards = history.flatMap(annotationCards);
    const count = cards.length + waiting.length;
    const root = h("div", { className: "section" });
    root.appendChild(h("div", { className: "section-head" }, [
      sectionToggleNode("sent", state.historyOpen),
      h("div", { className: "title grow" }, [
        h("span", { text: "In progress" }),
        h("span", { className: "count quiet", text: String(count) })
      ]),
      h("button", {
        className: "btn small ghost",
        text: "Clear",
        attrs: {
          type: "button",
          title: "Clear sent history for this tab",
          "aria-label": "Clear sent history",
          disabled: !history.length
        },
        on: { click: () => actions.clearHistory() }
      })
    ]));
    if (!count) {
      root.appendChild(h("div", {
        className: `section-empty${state.historyOpen ? "" : " collapsed"}`,
        text: "We're good",
        attrs: { role: "status" }
      }));
      return root;
    }
    const listContainer = h("div", { className: `list cards${state.historyOpen ? "" : " collapsed"}`, attrs: { "data-task-scroll": "progress", tabindex: 0, role: "region", "aria-label": "In progress tasks" } });
    for (const card of cards)
      listContainer.appendChild(historyItemNode(card));
    waiting.forEach((entry, index) => listContainer.appendChild(waitingItemNode(entry, index)));
    root.appendChild(listContainer);
    return root;
  }
  const doneView = createDoneView({
    h,
    icon,
    state,
    promptView,
    sectionToggleNode,
    motionCardAttrs,
    donePresenter,
    actions,
    recentDoneRecords,
    historySummary,
    historySummaryNode,
    historyMetaText,
    sentPreviewNode
  });
  return {
    doneNode: doneView.doneNode,
    historyNode,
    recentDoneRecords,
    annotationCards,
    historyStatus,
    visibleProgressHistory,
    annotationExecutionLabel
  };
}

globalThis.createHistoryView = createHistoryView;
