function createDoneView({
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
}) {
  function doneEditButton(attempt, entry) {
    return h("button", {
      className: "icon-btn",
      attrs: {
        type: "button",
        "aria-label": `Edit prompt for ${entry.tag || "annotation"}`,
        title: "Edit prompt"
      },
      on: { click: () => donePresenter.startEdit(attempt, entry) }
    }, [icon("pencil")]);
  }
  function donePromptEditor(entry) {
    return h("div", {
      className: "done-prompt",
      attrs: {
        contenteditable: "plaintext-only",
        role: "textbox",
        "aria-multiline": "true",
        "aria-label": `Edit prompt for ${entry.tag || "annotation"}`
      },
      on: {
        input: (event) => { donePresenter.setPrompt(promptView.readDonePrompt(event.currentTarget)); },
        keydown: (event) => { if (event.key === "Escape") donePresenter.cancelEdit(); }
      }
    }, promptView.promptDisplayNodes(state.editDonePrompt, true));
  }
  function doneDismissNode(summary, attempt, editing) {
    return h("div", { className: "history-dismiss" }, [
      h("button", {
        className: "icon-btn",
        text: "×",
        attrs: {
          type: "button",
          "aria-label": editing ? "Cancel prompt edit" : `Clear sent record for ${summary}`,
          title: editing ? "Cancel editing" : "Clear record"
        },
        disabled: state.pending || (editing && state.doneBusy),
        on: { click: () => editing ? donePresenter.cancelEdit() : actions.clearHistoryAttempt(attempt) }
      })
    ]);
  }
  function doneDetailNode(attempt, entry) {
    const key = `${attempt.attemptId}:${entry.id}`;
    const editing = state.editingDoneId === attempt.attemptId && state.editingDoneEntryId === entry.id;
    if (!editing)
      return null;
    return h("div", { className: "sent-detail done-detail" }, [
      state.doneShots[key] ? sentPreviewNode(state.doneShots[key], "Enlarge original screenshot") : null,
      donePromptEditor(entry),
      state.doneShotErrors[key]
        ? h("div", { className: "done-shot-error", text: "Original screenshot unavailable. Resend is disabled.", attrs: { role: "status" } })
        : null,
      h("button", {
        className: "btn full done-resend",
        text: state.doneBusy ? "Resending…" : "Resend",
        attrs: {
          type: "button",
          "aria-label": "Resend edited prompt with original screenshot",
          title: "Resend edited prompt with original screenshot"
        },
        disabled: state.doneBusy || !state.editDonePrompt.trim() || !state.doneShots[key],
        on: { click: donePresenter.resend }
      })
    ]);
  }
  function doneItemNode({ attempt, snapshots, singleRecord }) {
    const editing = state.editingDoneId === attempt.attemptId && snapshots.some((entry) => entry.id === state.editingDoneEntryId);
    const summary = historySummary(snapshots, attempt.totalCount);
    return h("div", { className: "history-item done-item", attrs: motionCardAttrs("done", snapshots.map((entry) => entry.id)) }, [
      !editing && snapshots.length ? doneEditButton(attempt, snapshots[0]) : h("span"),
      h("div", { className: "history-content" }, [
        historySummaryNode(summary, false),
        h("div", { className: "history-meta", text: historyMetaText({ ...attempt, totalCount: snapshots.length }, "sent", { label: "Done", mark: "✓" }, null) })
      ]),
      editing || singleRecord ? doneDismissNode(summary, attempt, editing) : h("span"),
      editing ? h("div", { className: "sent-details", attrs: { role: "region", "aria-label": "Done annotation details" } }, snapshots.map((entry) => doneDetailNode(attempt, entry))) : null
    ]);
  }
  function doneNode() {
    const done = recentDoneRecords(state.done);
    const root = h("div", { className: "section done-section" });
    root.appendChild(h("div", { className: "section-head" }, [
      sectionToggleNode("done", state.doneOpen !== false),
      h("div", { className: "title grow" }, [
        h("span", { text: "Done" }),
        h("span", { className: "count quiet", text: String(done.length) })
      ]),
      h("button", {
        className: "btn small ghost",
        text: "Clear",
        attrs: { type: "button", title: "Clear completed annotations", "aria-label": "Clear completed annotations" },
        disabled: !done.length || state.doneBusy,
        on: { click: () => actions.clearHistory(true) }
      })
    ]));
    if (!done.length) {
      root.appendChild(h("div", {
        className: `section-empty${state.doneOpen === false ? " collapsed" : ""}`,
        text: "We're good",
        attrs: { role: "status" }
      }));
      return root;
    }
    const list = h("div", {
      className: `list cards${state.doneOpen === false ? " collapsed" : ""}`,
      attrs: { "data-task-scroll": "done", tabindex: 0, role: "region", "aria-label": "Done tasks" }
    });
    for (const item of done)
      list.appendChild(doneItemNode(item));
    root.appendChild(list);
    return root;
  }
  return { doneNode };
}
