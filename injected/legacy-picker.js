"use strict";

function sessionPickerScript(items, context, currentSessionId) {
  const h = globalThis.__opc_h;
  const makeDockable = globalThis.__opc_makeDockable;
  if (typeof h !== "function" || typeof makeDockable !== "function") {
    throw new Error("OpenCode UI helpers are unavailable");
  }
  if (typeof globalThis.__opc_cleanupSessionPicker === "function") {
    globalThis.__opc_cleanupSessionPicker();
  }
  const STYLE = {
    collapsed: [
      "position:fixed",
      "left:50%",
      "z-index:2147483647",
      "transform:translateX(-50%)",
      "display:flex",
      "align-items:center",
      "gap:8px",
      "padding:6px 8px 6px 10px",
      "border-radius:999px",
      "background:rgba(255,255,255,0.97)",
      "color:#111111",
      "border:1px solid rgba(0,0,0,0.12)",
      "box-shadow:0 8px 24px rgba(0,0,0,0.22)",
      "font:12px/1.2 ui-sans-serif,system-ui,sans-serif",
      "pointer-events:auto",
      "backdrop-filter:blur(8px)",
      "cursor:grab",
      "user-select:none",
      "-webkit-user-select:none"
    ].join(";"),
    expanded: [
      "position:fixed",
      "left:50%",
      "z-index:2147483647",
      "transform:translateX(-50%)",
      "display:flex",
      "flex-direction:column",
      "max-height:min(560px,calc(100vh - 64px))",
      "width:min(420px,calc(100vw - 20px))",
      "padding:10px",
      "border-radius:14px",
      "background:rgba(255,255,255,0.97)",
      "color:#111111",
      "border:1px solid rgba(0,0,0,0.12)",
      "box-shadow:0 14px 40px rgba(0,0,0,0.35)",
      "font:12px/1.35 ui-sans-serif,system-ui,sans-serif",
      "pointer-events:auto",
      "backdrop-filter:blur(8px)",
      "cursor:grab",
      "user-select:none",
      "-webkit-user-select:none"
    ].join(";"),
    row: "display:flex;align-items:center;gap:8px;",
    label: "font-weight:600;",
    annotate: "border:0;border-radius:999px;padding:4px 8px;background:#111111;color:#ffffff;font:600 11px/1 ui-sans-serif,system-ui,sans-serif;cursor:pointer;",
    title: "font-weight:700;margin:2px 4px 8px;color:#111111;",
    header: "display:flex;align-items:center;justify-content:space-between;gap:8px;margin:2px 2px 8px;",
    empty: "padding:8px 4px 2px;color:#111111;",
    emptyTitle: "font-weight:700;margin-bottom:6px;",
    emptyText: "margin:0 0 8px;color:#6b7280;line-height:1.45;",
    emptyList: "margin:0;padding-left:18px;color:#6b7280;line-height:1.5;",
    retry: "margin-top:10px;border:0;border-radius:999px;padding:6px 10px;background:#111111;color:#ffffff;font:600 11px/1 ui-sans-serif,system-ui,sans-serif;cursor:pointer;",
    itemButton: [
      "display:block",
      "width:100%",
      "text-align:left",
      "padding:7px 2px 7px 4px",
      "margin:0",
      "border:0",
      "border-radius:0",
      "border-bottom:1px solid rgba(0,0,0,0.08)",
      "background:transparent",
      "color:#111111",
      "cursor:pointer"
    ].join(";"),
    itemButtonFocused: [
      "background:#f3f4f6"
    ].join(";"),
    name: "font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;",
    groupHeader: "display:flex;align-items:baseline;gap:6px;margin:10px 2px 2px;padding-top:6px;border-top:1px solid rgba(0,0,0,0.08);overflow:hidden;",
    groupName: "font-weight:700;color:#111111;font-size:11px;flex:none;max-width:45%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;",
    groupPath: "color:#6b7280;font-size:10px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;",
    meta: "margin-top:2px;color:#6b7280;font-size:11px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;opacity:0.92;",
    chipsRow: "display:flex;flex-wrap:wrap;align-items:center;gap:6px;margin:0 2px 8px;flex:none;",
    chip: "padding:4px 10px;border-radius:999px;border:1px solid rgba(0,0,0,0.12);background:transparent;color:#111111;cursor:pointer;font:600 11px/1 ui-sans-serif,system-ui,sans-serif;white-space:nowrap;max-width:150px;overflow:hidden;text-overflow:ellipsis;",
    chipActive: "background:#111111;color:#ffffff;border-color:#111111;",
    list: "flex:1 1 auto;min-height:0;overflow-y:auto;overflow-x:hidden;margin:0 2px;",
    close: "display:inline-flex;align-items:center;justify-content:center;border:0;background:transparent;color:#111111;cursor:pointer;font:700 14px/1 ui-sans-serif,system-ui,sans-serif;padding:0 2px;"
  };
  function ensureOverlay() {
    let overlay2 = document.getElementById("__opc_connection_overlay");
    const existed2 = !!overlay2;
    if (!overlay2) {
      overlay2 = h("div", { attrs: { id: "__opc_connection_overlay" } });
      document.documentElement.appendChild(overlay2);
    }
    return { overlay: overlay2, existed: existed2 };
  }
  function renderCollapsed(overlay2, labelText) {
    overlay2.innerHTML = "";
    overlay2.style.cssText = STYLE.collapsed;
    const dockable2 = makeDockable(overlay2, { blockDragSelector: "button", snapThreshold: 10 });
    dockable2.applyDockPosition(overlay2.dataset.dock);
    const label = h("span", {
      text: labelText,
      style: STYLE.label,
      attrs: { "data-role": "label" }
    });
    const annotate = h("button", {
      text: "Anno Pro Max",
      style: STYLE.annotate,
      attrs: { type: "button" },
      on: {
        click: (event) => {
          event.preventDefault();
          event.stopPropagation();
          try {
            chrome.runtime.sendMessage({ type: "start_annotation_from_overlay" });
          } catch {}
        }
      }
    });
    overlay2.appendChild(h("div", { style: STYLE.row, attrs: { "data-role": "row" } }, [label, annotate]));
    const queueCount = Number(globalThis.__opc_lastQueueCount) || 0;
    if (queueCount > 0) {
      const queueButton = h("button", {
        text: `Queue (${queueCount})`,
        style: "margin-left:8px;border:1px solid rgba(0,0,0,0.12);border-radius:999px;padding:4px 8px;background:transparent;color:#111111;font:600 11px/1 ui-sans-serif,system-ui,sans-serif;cursor:pointer;",
        attrs: { type: "button", "aria-label": "Queued annotations" },
        on: {
          click: (event) => {
            event.preventDefault();
            event.stopPropagation();
            try {
              chrome.runtime.sendMessage({ type: "show_annotation_queue" });
            } catch {}
          }
        }
      });
      const row = overlay2.querySelector("[data-role='row']");
      if (row)
        row.appendChild(queueButton);
      else
        overlay2.appendChild(queueButton);
    }
  }
  function sessionButton(onSelect, item) {
    const isLinked = Boolean(currentSessionId) && item.id === currentSessionId;
    return h("button", {
      style: STYLE.itemButton,
      attrs: { type: "button", "data-role": "session-item", "data-session-id": item.id },
      on: {
        click: () => {
          try {
            chrome.runtime.sendMessage({ type: "connect_tab_to_session", session: item });
          } catch {}
          onSelect();
        }
      }
    }, [
      h("div", { style: "display:flex;align-items:center;gap:6px;" }, [
        h("span", { text: item.title || item.id, style: STYLE.name }),
        isLinked ? h("span", {
          text: "Linked",
          style: "flex:none;padding:1px 6px;border-radius:999px;background:#bfdbfe;color:#111111;font:700 10px/1.4 ui-sans-serif,system-ui,sans-serif;"
        }) : null
      ]),
      h("div", {
        text: item.directory || item.id,
        style: STYLE.meta
      })
    ]);
  }
  function emptyStateContent() {
    if (context.reason === "no-sessions") {
      return {
        title: "No OpenCode session available",
        text: "The local plugin responded, but it did not report an active OpenCode session for this project.",
        steps: [
          "Open OpenCode in the project you want to edit",
          "Make sure the annotation plugin is enabled in that OpenCode config",
          "Restart OpenCode if you just changed the config"
        ]
      };
    }
    return {
      title: "OpenCode plugin not found",
      text: "The extension could not find a local OpenCode annotation server on ports 39240-39260.",
      steps: [
        "Install npm package: opencode-chrome-annotation",
        "Add it to your OpenCode config",
        "Restart OpenCode in your project"
      ]
    };
  }
  function renderEmptyState() {
    const content = emptyStateContent();
    return h("div", { style: STYLE.empty }, [
      h("div", { text: content.title, style: STYLE.emptyTitle }),
      h("p", {
        text: content.text,
        style: STYLE.emptyText
      }),
      h("ol", { style: STYLE.emptyList }, content.steps.map((step) => h("li", { text: step }))),
      h("button", {
        text: "Try again",
        style: STYLE.retry,
        attrs: { type: "button" },
        on: {
          click: () => {
            try {
              chrome.runtime.sendMessage({ type: "refresh_sessions" });
            } catch {}
          }
        }
      })
    ]);
  }
  function createCloseIcon() {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 12 12");
    svg.setAttribute("width", "12");
    svg.setAttribute("height", "12");
    svg.setAttribute("aria-hidden", "true");
    const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    path.setAttribute("d", "M2 2 L10 10 M10 2 L2 10");
    path.setAttribute("stroke", "currentColor");
    path.setAttribute("stroke-width", "1.8");
    path.setAttribute("stroke-linecap", "round");
    svg.appendChild(path);
    return svg;
  }
  function createRefreshIcon() {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 12 12");
    svg.setAttribute("width", "12");
    svg.setAttribute("height", "12");
    svg.setAttribute("aria-hidden", "true");
    const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    path.setAttribute("d", "M10 6a4 4 0 1 1-1.17-2.83M10 1.5V3.5H8");
    path.setAttribute("stroke", "currentColor");
    path.setAttribute("stroke-width", "1.4");
    path.setAttribute("stroke-linecap", "round");
    path.setAttribute("stroke-linejoin", "round");
    path.setAttribute("fill", "none");
    svg.appendChild(path);
    return svg;
  }
  const { overlay, existed } = ensureOverlay();
  const dockable = makeDockable(overlay, { blockDragSelector: "button", snapThreshold: 10 });
  const priorLabel = overlay.querySelector("[data-role='label']")?.textContent || "Connected";
  overlay.style.cssText = STYLE.expanded;
  dockable.applyDockPosition(overlay.dataset.dock);
  overlay.innerHTML = "";
  const close = () => {
    cleanupKeyboard();
    if (!existed) {
      overlay.remove();
      return;
    }
    renderCollapsed(overlay, priorLabel);
  };
  overlay.appendChild(h("div", { style: STYLE.header }, [
    h("div", { text: "Connect this tab to OpenCode", style: STYLE.title }),
    h("div", { style: "display:flex;align-items:center;gap:2px;" }, [
      h("button", {
        style: STYLE.close,
        attrs: { type: "button", "aria-label": "Refresh chat list" },
        on: {
          click: (event) => {
            event.preventDefault();
            event.stopPropagation();
            try {
              chrome.runtime.sendMessage({ type: "refresh_sessions" });
            } catch {}
          }
        }
      }, [createRefreshIcon()]),
      h("button", {
        style: STYLE.close,
        attrs: { type: "button", "aria-label": "Close session picker" },
        on: { click: close }
      }, [createCloseIcon()])
    ])
  ]));
  let sessionButtons = [];
  let focusedIndex = -1;
  function setFocusedIndex(nextIndex, scroll = true) {
    if (!sessionButtons.length) {
      focusedIndex = -1;
      return;
    }
    const count = sessionButtons.length;
    focusedIndex = (nextIndex % count + count) % count;
    sessionButtons.forEach((button, index) => {
      button.style.cssText = STYLE.itemButton + (index === focusedIndex ? `;${STYLE.itemButtonFocused}` : "");
    });
    sessionButtons[focusedIndex].focus({ preventScroll: true });
    if (scroll)
      sessionButtons[focusedIndex].scrollIntoView({ block: "nearest" });
  }
  if (items.length) {
    const groups = [];
    const byDirectory = new Map();
    for (const item of items) {
      const dir = item.directory || "";
      let group = byDirectory.get(dir);
      if (!group) {
        group = { directory: dir, items: [] };
        byDirectory.set(dir, group);
        groups.push(group);
      }
      group.items.push(item);
    }
    function projectNameFor(directory) {
      const segments = directory.split("/").filter(Boolean);
      return segments.length ? segments[segments.length - 1] : directory || "Unknown project";
    }
    let activeProject = "";
    if (groups.length > 1) {
      const chipsRow = h("div", { style: STYLE.chipsRow });
      const chipDefs = [{ label: `All (${items.length})`, value: "" }].concat(groups.map((group) => ({
        label: `${projectNameFor(group.directory)} (${group.items.length})`,
        value: group.directory
      })));
      function syncChips() {
        for (const chipEl of chipsRow.querySelectorAll("[data-role='project-chip']")) {
          const isActive = (chipEl.getAttribute("data-value") || "") === activeProject;
          chipEl.style.cssText = STYLE.chip + (isActive ? `;${STYLE.chipActive}` : "");
          chipEl.setAttribute("aria-pressed", isActive ? "true" : "false");
        }
      }
      for (const def of chipDefs) {
        chipsRow.appendChild(h("button", {
          text: def.label,
          style: STYLE.chip,
          attrs: { type: "button", "data-role": "project-chip", "data-value": def.value },
          on: {
            click: (event) => {
              event.preventDefault();
              event.stopPropagation();
              activeProject = def.value;
              syncChips();
              renderList();
            }
          }
        }));
      }
      syncChips();
      overlay.appendChild(chipsRow);
    }
    const listContainer = h("div", { style: STYLE.list, attrs: { "data-role": "session-list" } });
    overlay.appendChild(listContainer);
    function appendSessionButtons() {
      const visibleGroups = activeProject ? groups.filter((group) => group.directory === activeProject) : groups;
      for (const group of visibleGroups) {
        if (!activeProject && visibleGroups.length > 1) {
          listContainer.appendChild(h("div", { style: STYLE.groupHeader }, [
            h("span", { text: projectNameFor(group.directory), style: STYLE.groupName }),
            h("span", { text: group.directory, style: STYLE.groupPath })
          ]));
        }
        for (const item of group.items) {
          listContainer.appendChild(sessionButton(close, item));
        }
      }
    }
    function renderList() {
      listContainer.innerHTML = "";
      appendSessionButtons();
      sessionButtons = Array.from(listContainer.querySelectorAll("[data-role='session-item']"));
      const linkedIndex = currentSessionId ? sessionButtons.findIndex((button) => button.dataset.sessionId === currentSessionId) : -1;
      listContainer.scrollTop = 0;
      setFocusedIndex(linkedIndex >= 0 ? linkedIndex : 0, false);
    }
    renderList();
  } else {
    overlay.appendChild(renderEmptyState());
  }
  function onKeyDown(event) {
    if (!overlay.isConnected)
      return;
    if (event.key === "Escape") {
      event.preventDefault();
      close();
      return;
    }
    if (!sessionButtons.length)
      return;
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setFocusedIndex(focusedIndex + 1);
      return;
    }
    if (event.key === "ArrowUp") {
      event.preventDefault();
      setFocusedIndex(focusedIndex - 1);
      return;
    }
    if (event.key === "Enter") {
      event.preventDefault();
      if (focusedIndex >= 0)
        sessionButtons[focusedIndex].click();
    }
  }
  function cleanupKeyboard() {
    document.removeEventListener("keydown", onKeyDown, true);
    if (globalThis.__opc_cleanupSessionPicker === cleanupKeyboard) {
      delete globalThis.__opc_cleanupSessionPicker;
    }
  }
  document.addEventListener("keydown", onKeyDown, true);
  globalThis.__opc_cleanupSessionPicker = cleanupKeyboard;
  if (focusedIndex >= 0)
    setFocusedIndex(focusedIndex, false);
}

function annotationPickerScript() {
  const h = globalThis.__opc_h;
  if (typeof h !== "function") {
    throw new Error("OpenCode UI helper is unavailable");
  }
  const selectionDom = globalThis.__opc_selectionDom;
  if (!selectionDom)
    throw new Error("OpenCode selection helpers are unavailable");
  const { cssEscape, buildSelector, growSelection, shrinkSelection } = selectionDom;
  const describeElement = (element) => selectionDom.describeElement(element, false);
  const STYLE = {
    root: "position:fixed;inset:0;z-index:2147483647;pointer-events:none;",
    box: "position:fixed;border:2px solid rgba(165,180,252,0.95);background:rgba(165,180,252,0.18);box-shadow:0 0 0 1px rgba(0,0,0,0.12);pointer-events:none;",
    panel: "position:fixed;right:16px;bottom:16px;width:320px;padding:12px;background:rgba(255,255,255,0.97);color:#111111;border:1px solid rgba(0,0,0,0.12);border-radius:12px;box-shadow:0 10px 30px rgba(0,0,0,0.35);font:12px/1.4 ui-sans-serif,system-ui,sans-serif;pointer-events:auto;display:none;backdrop-filter:blur(8px);",
    title: "font-weight:600;margin-bottom:8px;",
    targetInfo: "margin-bottom:8px;color:#6b7280;word-break:break-word;",
    textarea: "width:100%;min-height:96px;resize:vertical;border-radius:10px;border:1px solid rgba(0,0,0,0.12);background:#ffffff;color:#111111;padding:10px;box-sizing:border-box;",
    actions: "display:flex;gap:8px;justify-content:flex-end;margin-top:10px;",
    cancel: "padding:8px 10px;border-radius:999px;border:1px solid rgba(0,0,0,0.12);background:transparent;color:#111111;cursor:pointer;",
    submit: "padding:8px 12px;border-radius:999px;border:0;background:#111111;color:#ffffff;font-weight:600;cursor:pointer;",
    finish: "padding:8px 12px;border-radius:999px;border:1px solid rgba(0,0,0,0.12);background:#e9e4ff;color:#111111;font-weight:600;cursor:pointer;"
  };
  function removeExistingRoot() {
    document.getElementById("__opc_annotation_root")?.remove();
  }
  function describeViewport() {
    return {
      width: window.innerWidth,
      height: window.innerHeight,
      devicePixelRatio: window.devicePixelRatio || 1
    };
  }
  function createUI() {
    const root = h("div", { style: STYLE.root, attrs: { id: "__opc_annotation_root" } });
    root.id = "__opc_annotation_root";
    const box = h("div", { style: STYLE.box });
    const targetInfo = h("div", { style: STYLE.targetInfo });
    const textarea = h("textarea", { style: STYLE.textarea });
    textarea.placeholder = "What should OpenCode change here?";
    const cancelButton = h("button", {
      text: "Cancel",
      style: STYLE.cancel,
      attrs: { type: "button" }
    });
    const queueButton = h("button", {
      text: "Add to queue",
      style: STYLE.submit,
      attrs: { type: "button" }
    });
    const finishButton = h("button", {
      text: "Add & finish",
      style: STYLE.finish,
      attrs: { type: "button" }
    });
    const panel = h("div", { style: STYLE.panel }, [
      h("div", { text: "Annotate selection", style: STYLE.title }),
      targetInfo,
      textarea,
      h("div", { style: STYLE.actions }, [cancelButton, queueButton, finishButton])
    ]);
    root.appendChild(box);
    root.appendChild(panel);
    document.documentElement.appendChild(root);
    return { root, box, panel, targetInfo, textarea, cancelButton, queueButton, finishButton };
  }
  function updateHighlight(box, el) {
    if (!el) {
      box.style.display = "none";
      return;
    }
    const rect = el.getBoundingClientRect();
    box.style.display = "block";
    box.style.top = `${rect.top}px`;
    box.style.left = `${rect.left}px`;
    box.style.width = `${rect.width}px`;
    box.style.height = `${rect.height}px`;
  }
  return new Promise((resolve) => {
    removeExistingRoot();
    const ui = createUI();
    const state = {
      selected: null,
      stack: [],
      locked: false,
      finished: false
    };
    function removeListeners() {
      document.removeEventListener("mousemove", onMouseMove, true);
      document.removeEventListener("click", onClick, true);
      document.removeEventListener("keydown", onKeyDown, true);
    }
    function finish(resultPayload) {
      if (state.finished)
        return;
      state.finished = true;
      removeListeners();
      ui.root.remove();
      resolve(resultPayload);
    }
    function finishWithQueuedAnimation(resultPayload) {
      if (state.finished)
        return;
      state.finished = true;
      removeListeners();
      ui.queueButton.disabled = true;
      ui.finishButton.disabled = true;
      ui.cancelButton.disabled = true;
      ui.textarea.disabled = true;
      ui.queueButton.textContent = "Queued";
      ui.panel.style.transition = "transform 220ms cubic-bezier(.2,.8,.2,1), opacity 180ms ease";
      ui.box.style.transition = "opacity 160ms ease";
      requestAnimationFrame(() => {
        ui.panel.style.transform = "translateX(calc(100% + 40px))";
        ui.panel.style.opacity = "0";
        ui.box.style.opacity = "0";
      });
      setTimeout(() => {
        ui.root.remove();
        resolve(resultPayload);
      }, 240);
    }
    function submitAnnotation(finishMode) {
      if (!state.selected) {
        finish({ cancelled: true });
        return;
      }
      finishWithQueuedAnimation({
        cancelled: false,
        finish: finishMode === true,
        comment: ui.textarea.value.trim(),
        element: describeElement(state.selected),
        viewport: describeViewport()
      });
    }
    function onMouseMove(event) {
      if (state.locked)
        return;
      const el = document.elementFromPoint(event.clientX, event.clientY);
      if (!el || ui.root.contains(el))
        return;
      state.selected = el;
      updateHighlight(ui.box, el);
    }
    function onClick(event) {
      if (event.target instanceof Node && ui.panel.contains(event.target))
        return;
      if (state.locked)
        return;
      const el = document.elementFromPoint(event.clientX, event.clientY);
      if (!el || ui.root.contains(el))
        return;
      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation();
      state.locked = true;
      state.selected = el;
      applySelection();
      ui.panel.style.display = "block";
      ui.textarea.focus();
    }
    function applySelection() {
      updateHighlight(ui.box, state.selected);
      ui.targetInfo.textContent = `${state.selected.tagName.toLowerCase()} ${buildSelector(state.selected)}`.trim();
    }
    function onKeyDown(event) {
      if (event.key === "Escape") {
        event.preventDefault();
        finish({ cancelled: true });
        return;
      }
      if (state.locked && (event.key === "ArrowUp" || event.key === "ArrowDown")
        && (event.altKey || event.target !== ui.textarea)
        && !event.ctrlKey
        && !event.metaKey) {
        event.preventDefault();
        event.stopPropagation();
        const next = event.key === "ArrowUp"
          ? growSelection(state.selected, state.stack)
          : shrinkSelection(state.stack);
        if (next) {
          state.selected = next;
          applySelection();
        }
      }
      if (state.locked && event.key === "Enter" && !event.shiftKey) {
        event.preventDefault();
        event.stopPropagation();
        submitAnnotation(false);
      }
    }
    ui.cancelButton.addEventListener("click", () => finish({ cancelled: true }));
    ui.queueButton.addEventListener("click", () => submitAnnotation(false));
    ui.finishButton.addEventListener("click", () => submitAnnotation(true));
    document.addEventListener("mousemove", onMouseMove, true);
    document.addEventListener("click", onClick, true);
    document.addEventListener("keydown", onKeyDown, true);
  });
}

globalThis.__opc_legacyPicker = Object.freeze({
  showSessions: sessionPickerScript,
  runAnnotationPicker: annotationPickerScript
});
