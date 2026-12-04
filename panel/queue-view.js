function createQueueView({
  h,
  icon,
  state,
  todoEntries,
  sectionToggleNode,
  motionCardAttrs,
  promptDisplayNodes,
  actions
}) {
  function queueEntryLabel(entry) {
    const rect = entry?.element?.rect;
    if (entry?.tag === "viewport")
      return "Full screen";
    if (entry?.tag === "region")
      return rect ? `Area · ${rect.width} × ${rect.height}` : "Area";
    return entry?.tag || entry?.element?.tag || "Element";
  }
  function queueTargetModeLabel(entry) {
    return entry?.targetMode === "subagent" ? "Sub" : "Main";
  }
  function queueShotNode(entry, index) {
    const preview = state.queueShots[entry?.id];
    if (!preview)
      return h("div", { className: "queue-mark", attrs: { "aria-hidden": "true" } });
    return h("button", {
      className: "queue-shot-btn",
      attrs: { type: "button", "aria-label": `Enlarge screenshot for annotation ${index + 1}`, title: "Enlarge" },
      on: { click: () => actions.preview(preview) }
    }, [h("img", {
      className: "queue-shot",
      attrs: { src: preview, alt: "", loading: "lazy" }
    })]);
  }
  function queueCommentNode(entry, index) {
    const rawComment = typeof entry?.comment === "string" ? entry.comment.trim() : "";
    if (state.editingQueueId === entry.id) {
      return h("textarea", {
        className: "queue-edit",
        attrs: {
          "aria-label": "Edit annotation text",
          "data-queue-id": entry.id,
          style: state.editHeight ? `min-height:${state.editHeight}px` : null
        },
        on: {
          input: actions.inputQueueEdit,
          blur: actions.blurQueueEdit,
          keydown: (event) => {
            if (event.key === "Escape") {
              event.preventDefault();
              event.stopPropagation();
              actions.cancelQueueEdit();
            }
            if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
              event.preventDefault();
              actions.saveQueueEdit();
            }
          }
        }
      });
    }
    return h("div", {
      className: `queue-comment${rawComment ? "" : " empty"}`,
      attrs: {
        role: "button",
        tabindex: "0",
        title: "Click to edit",
        "aria-label": `Edit annotation ${index + 1}`,
        "data-queue-id": entry.id
      },
      on: {
        click: () => actions.startQueueEdit(entry),
        keydown: (event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            actions.startQueueEdit(entry);
          }
        }
      }
    }, promptDisplayNodes(rawComment || "No comment"));
  }
  function queueMetaNode(entry) {
    const label = queueEntryLabel(entry);
    const modeLabel = queueTargetModeLabel(entry);
    return h("div", { className: "queue-meta-row" }, [
      h("span", {
        className: `queue-mode queue-mode-${modeLabel.toLowerCase()}`,
        text: modeLabel,
        attrs: { title: `Target: ${modeLabel}` }
      }),
      h("div", {
        className: "queue-meta",
        text: label,
        attrs: { title: entry?.selector || label }
      })
    ]);
  }
  function queueDismissNode(entry, index) {
    return h("div", { className: "queue-dismiss" }, [
      h("button", {
        className: "icon-btn",
        text: "×",
        attrs: {
          type: "button",
          "aria-label": `Remove queued annotation ${index + 1}`,
          title: "Remove"
        },
        disabled: state.pending,
        on: { click: () => actions.removeQueued(entry.id) }
      })
    ]);
  }
  function queueItemNode(entry, index) {
    return h("div", { className: "queue-item", attrs: motionCardAttrs("todo", [entry.id]) }, [
      queueShotNode(entry, index),
      h("div", { className: "queue-content" }, [
        queueCommentNode(entry, index),
        queueMetaNode(entry)
      ]),
      queueDismissNode(entry, index)
    ]);
  }
  function queueNode() {
    const queue = todoEntries();
    const root = h("div", { className: "section" });
    root.appendChild(h("div", { className: "section-head" }, [
      sectionToggleNode("queue", state.queueOpen),
      h("div", { className: "title grow" }, [
        h("span", { text: "To do" }),
        h("span", { className: "count quiet", text: String(queue.length) })
      ]),
      h("button", {
        className: "btn small ghost",
        text: "Clear",
        attrs: {
          type: "button",
          title: "Clear",
          "aria-label": "Clear",
          disabled: state.pending || !queue.length
        },
        on: { click: actions.clearQueue }
      })
    ]));
    if (state.sendFailed) {
      const delivered = state.sendFailed.sent || 0;
      const failed = state.sendFailed.failed || queue.length;
      const total = delivered + failed;
      root.appendChild(h("div", { className: "send-failure", attrs: { role: "alert" } }, [
        h("div", {
          className: "send-failure-text",
          text: total > 0
            ? `Send failed (${delivered} of ${total} delivered): ${state.sendFailed.error}.`
            : `Send failed: ${state.sendFailed.error}.`
        }),
        h("button", {
          className: "btn small",
          attrs: { type: "button" },
          disabled: state.copying || state.pending || !queue.length,
          on: { click: actions.copyUnsent }
        }, [icon("copy"), h("span", { text: queue.length === 1 ? "Copy unsent" : `Copy ${queue.length} unsent` })])
      ]));
    }
    if (!queue.length) {
      root.appendChild(h("div", {
        className: `section-empty${state.queueOpen ? "" : " collapsed"}`,
        text: "We're good",
        attrs: { role: "status" }
      }));
      return root;
    }
    const listContainer = h("div", { className: `list queue-review${state.queueOpen ? "" : " collapsed"}`, attrs: { "data-task-scroll": "todo", tabindex: 0, role: "region", "aria-label": "To do tasks" } });
    queue.forEach((entry, index) => listContainer.appendChild(queueItemNode(entry, index)));
    root.appendChild(listContainer);
    return root;
  }
  return { queueNode, queueCommentNode, queueTargetModeLabel };
}

globalThis.createQueueView = createQueueView;
