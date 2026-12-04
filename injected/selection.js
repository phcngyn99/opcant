(() => {
  function extensionAlive() {
    try {
      return Boolean(chrome?.runtime?.id);
    } catch {
      return false;
    }
  }
  function extensionGone(error) {
    const message = error?.message || String(error || "");
    return /Extension context invalidated|Receiving end does not exist|message port closed|Extension reloaded/i.test(message);
  }
  function swallowInvalidated(event) {
    const reason = event?.reason || event?.error || event;
    if (!extensionGone(reason) && extensionAlive())
      return;
    try {
      event?.preventDefault?.();
      event?.stopImmediatePropagation?.();
    } catch {}
    try {
      globalThis.__opc_selection?.cleanup?.();
    } catch {}
  }
  window.addEventListener("unhandledrejection", swallowInvalidated);
  window.addEventListener("error", swallowInvalidated, true);
  if (!extensionAlive()) {
    window.removeEventListener("unhandledrejection", swallowInvalidated);
    window.removeEventListener("error", swallowInvalidated, true);
    return;
  }
  const selectionDom = globalThis.__opc_selectionDom;
  if (!selectionDom) {
    window.removeEventListener("unhandledrejection", swallowInvalidated);
    window.removeEventListener("error", swallowInvalidated, true);
    return;
  }
  const { cssEscape, buildSelector, describeElement, growSelection, shrinkSelection } = selectionDom;
  if (globalThis.__opc_selection) {
    try {
      globalThis.__opc_selection.cleanup();
    } catch {}
  }
  document.querySelectorAll('[id="__opc_selection_root"]').forEach((node) => node.remove());
  const { root, ui, overlayCss } = globalThis.__opc_createSelectionView();
  const themeRoot = ui.querySelector("[data-astryx-theme]");
  const hint = ui.querySelector(".hint");
  const freeButton = ui.querySelector("button.free");
  const elementButton = ui.querySelector(".element");
  let free = false;
  let pointerController = null;
  function setFree(active) {
    free = active;
    freeButton.setAttribute("aria-pressed", String(active));
    elementButton.setAttribute("aria-pressed", String(!active));
    surface.classList.toggle("free", active);
    hint.textContent = active ? "Drag to select" : "";
    pointerController?.reset();
  }
  const doneButton = ui.querySelector(".done");
  const surface = ui.querySelector(".surface");
  const box = ui.querySelector(".outline");
  const toolbar = ui.querySelector(".toolbar");
  const toolbarGrip = ui.querySelector(".toolbar-grip");
  let toolbarPosition = null;
  let toolbarDrag = null;
  const composer = ui.querySelector("form");
  const target = ui.querySelector(".target");
  const targetLabel = ui.querySelector(".target-label");
  const targetType = ui.querySelector(".target-type");
  const composerHeader = ui.querySelector(".composer-header");
  const elementNavigation = ui.querySelector(".element-navigation");
  const parentButton = ui.querySelector(".element-parent");
  const childButton = ui.querySelector(".element-child");
  const elementToggle = ui.querySelector(".element-toggle");
  const elementList = ui.querySelector(".element-list");
  const cssToggle = ui.querySelector(".css-toggle");
  const cssPanel = ui.querySelector(".element-css");
  const mentionDetail = ui.querySelector(".mention-detail");
  const comment = ui.querySelector("textarea");
  const pastedImages = ui.querySelector(".pasted-images");
  const mentionMirror = ui.querySelector(".mention-mirror");
  const pageMentionStatus = ui.querySelector(".page-mention-status");
  const cancel = ui.querySelector(".cancel");
  const add = ui.querySelector("[type=submit]");
  const addSplit = ui.querySelector(".add-split");
  const modeLabel = ui.querySelector(".add-mode-label");
  const modeToggle = ui.querySelector(".add-mode-toggle");
  const modeMenu = ui.querySelector(".add-mode-menu");
  const modeOptions = Array.from(ui.querySelectorAll(".add-mode-option"));
  const errorText = ui.querySelector(".error");
  const MODE_LABEL = { main: "Main", subagent: "Sub" };
  let targetMode = "main";
  function currentTargetMode() {
    return targetMode === "subagent" ? "subagent" : "main";
  }
  function setTargetMode(mode) {
    targetMode = mode === "subagent" ? "subagent" : "main";
    if (addSplit)
      addSplit.dataset.mode = targetMode;
    const label = MODE_LABEL[targetMode];
    modeLabel.textContent = label;
    modeToggle.setAttribute("aria-label", `Annotation target: ${label}`);
    for (const option of modeOptions) {
      const on = option.dataset.mode === targetMode;
      option.setAttribute("aria-checked", on ? "true" : "false");
    }
  }
  function closeModeMenu() {
    if (!modeMenu || !modeToggle)
      return;
    modeMenu.dataset.open = "false";
    modeMenu.hidden = true;
    modeToggle.setAttribute("aria-expanded", "false");
  }
  function openModeMenu() {
    if (!modeMenu || !modeToggle || modeToggle.disabled)
      return;
    modeMenu.hidden = false;
    modeMenu.dataset.open = "true";
    modeMenu.dataset.flip = "false";
    modeToggle.setAttribute("aria-expanded", "true");
    const mr = modeMenu.getBoundingClientRect();
    if (mr.top < 8)
      modeMenu.dataset.flip = "true";
    const mr2 = modeMenu.getBoundingClientRect();
    if (mr2.right > innerWidth - 8)
      modeMenu.style.right = `${Math.max(0, mr2.right - (innerWidth - 8))}px`;
    else
      modeMenu.style.right = "0px";
  }
  function toggleModeMenu() {
    if (modeMenu?.dataset.open === "true")
      closeModeMenu();
    else
      openModeMenu();
  }
  function resetTargetMode() {
    setTargetMode("main");
    closeModeMenu();
  }
  function syncAddControls() {
    const hasNote = Boolean(comment.value.trim() || attachmentController.entries.size);
    const canMode = !!lockedRect && !saving;
    const canAdd = canMode && hasNote && !attachmentController.pending;
    add.disabled = !canAdd;
    const parent = pickedElement?.parentElement;
    parentButton.disabled = !canMode || !parent || parent === pickedElement.ownerDocument.documentElement;
    childButton.disabled = !canMode || !nextChild();
    if (modeToggle)
      modeToggle.disabled = !canMode;
    if (addSplit) {
      addSplit.classList.toggle("is-disabled", !canMode);
      addSplit.classList.toggle("can-add", canAdd);
    }
    if (!canMode)
      closeModeMenu();
  }
  function eventPath(event) {
    if (typeof event.composedPath === "function")
      return event.composedPath();
    return event.target ? [event.target] : [];
  }
  const pageScrollLock = globalThis.__opc_createSelectionPageLock({
    documentApi: document,
    windowApi: window,
    root,
    eventPath,
    getComputedStyleApi: (element) => getComputedStyle(element)
  });
  modeToggle?.addEventListener("pointerdown", (event) => {
    event.preventDefault();
    event.stopPropagation();
  });
  modeToggle?.addEventListener("click", (event) => {
    event.preventDefault();
    event.stopPropagation();
    toggleModeMenu();
  });
  for (const option of modeOptions) {
    option.addEventListener("pointerdown", (event) => {
      event.preventDefault();
      event.stopPropagation();
    });
    option.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      setTargetMode(option.dataset.mode);
      closeModeMenu();
    });
  }
  ui.addEventListener("pointerdown", (event) => {
    if (!modeMenu || modeMenu.dataset.open !== "true")
      return;
    const path = eventPath(event);
    if (path.includes(addSplit) || path.includes(modeMenu) || path.includes(modeToggle))
      return;
    closeModeMenu();
  }, true);
  document.addEventListener("pointerdown", (event) => {
    if (!modeMenu || modeMenu.dataset.open !== "true")
      return;
    const path = eventPath(event);
    if (path.includes(root) || path.includes(ui) || path.includes(addSplit))
      return;
    closeModeMenu();
  }, true);
  const previousFocus = document.activeElement;
  document.documentElement.appendChild(root);

  function runtimeSend(payload) {
    if (!extensionAlive())
      return Promise.reject(new Error("Extension reloaded. Refresh this page and try again."));
    try {
      return Promise.resolve(chrome.runtime.sendMessage(payload)).catch((error) => {
        if (extensionGone(error) || !extensionAlive())
          throw new Error("Extension reloaded. Refresh this page and try again.");
        throw error;
      });
    } catch (error) {
      return Promise.reject(error);
    }
  }
  function trackPick(promise) {
    const next = Promise.resolve(promise).catch((error) => {
      if (extensionGone(error) || !extensionAlive()) {
        cleanup();
        return { ok: false, error: "Extension reloaded. Refresh this page and try again." };
      }
      return { ok: false, error: error?.message || "Annotation mode ended. Reopen it to try again." };
    });
    pick = next;
    return next;
  }
  function describeViewport() {
    return {
      width: window.innerWidth,
      height: window.innerHeight,
      devicePixelRatio: window.devicePixelRatio || 1
    };
  }

  let lockedRect = null;
  let pickedElement = null;
  let composerPosition = null;
  let selectionStack = [];
  let composerDrag = null;
  let mention = null;
  let activeMentionIndex = -1;
  let hoveredMention = null;

  let pick = null;
  let saving = false;
  let done = false;
  let feedbackTimer;
  let api = null;
  let inputController = null;
  const attachmentController = globalThis.__opc_createSelectionAttachments({
    comment,
    pastedImages,
    documentApi: document,
    isSaving: () => saving,
    syncAddControls,
    placeComposer,
    updateMention,
    renderMentionPills,
    showError
  });
  const { entries: attachments, imageLabel, imageToken } = attachmentController;
  const mentionTokens = globalThis.__opc_createSelectionMentionTokens({
    comment,
    attachments,
    imageToken,
    imageLabel,
    relativeSelector,
    pageSelector,
    getPickedElement: () => pickedElement
  });
  const {
    references: mentionReferences,
    promptPills,
    mentionLabel,
    serialize: serializeNote
  } = mentionTokens;
  const composerService = globalThis.__opc_createSelectionComposerService({
    sendMessage: runtimeSend,
    serializeNote
  });
  const hierarchyView = globalThis.__opc_createSelectionHierarchyView({
    documentApi: document,
    list: elementList,
    toggle: elementToggle,
    pageStatus: pageMentionStatus,
    cssPanel,
    getPickedElement: () => pickedElement,
    getMention: () => mention,
    getHoveredMention: () => hoveredMention,
    onSelectMention: insertMention,
    onPreview: (element) => highlight(element?.isConnected ? element.getBoundingClientRect() : lockedRect),
    relativeSelector,
    placeComposer
  });

  function highlight(rect) {
    box.hidden = !rect;
    box.classList.toggle("area", free && Boolean(rect));
    if (!rect)
      return;
    box.style.left = `${rect.x}px`;
    box.style.top = `${rect.y}px`;
    box.style.width = `${rect.width}px`;
    box.style.height = `${rect.height}px`;
  }
  function elementAt(event, scoped = false) {
    surface.style.pointerEvents = "none";
    const element = document.elementFromPoint(event.clientX, event.clientY);
    surface.style.pointerEvents = "";
    if (!element || element === root)
      return null;
    if (scoped)
      return pickedElement?.contains(element) ? element : null;
    return element.closest("a[href], button, label, [role=button], [role=link]") || element;
  }
  function relativeSelector(element, anchor = pickedElement, prefix = ":scope") {
    const path = [];
    for (let node = element; node !== anchor; node = node.parentElement) {
      let ordinal = 1;
      for (let peer = node.previousElementSibling; peer; peer = peer.previousElementSibling) {
        if (peer.localName === node.localName)
          ordinal++;
      }
      path.unshift(`${cssEscape(node.localName)}:nth-of-type(${ordinal})`);
    }
    return [prefix, ...path].join(" > ");
  }
  function pageSelector(element) {
    const root = element.ownerDocument.documentElement;
    return relativeSelector(element, root, cssEscape(root.localName));
  }
  function readMention() {
    const caret = comment.selectionStart;
    if (!pickedElement || caret !== comment.selectionEnd)
      return null;
    const match = /(?:^|[\s([{])((@{1,2})<?([\w#.:-]*))$/.exec(comment.value.slice(0, caret));
    return match ? { start: caret - match[1].length, end: caret, page: match[2] === "@@", query: match[3].toLowerCase() } : null;
  }
  function showMentionHover(element) {
    if (element === hoveredMention)
      return;
    hoveredMention = element;
    previewMention(element);
    mentionDetail.hidden = !element;
    if (!element)
      return;
    const rect = comment.getBoundingClientRect();
    const selector = pickedElement?.contains(element) ? relativeSelector(element) : pageSelector(element);
    mentionDetail.textContent = `${selector} · ${Math.round(element.getBoundingClientRect().width)} × ${Math.round(element.getBoundingClientRect().height)}`;
    mentionDetail.style.left = `${Math.max(12, Math.min(rect.left, innerWidth - mentionDetail.offsetWidth - 12))}px`;
    const below = rect.bottom + 8;
    mentionDetail.style.top = `${below + mentionDetail.offsetHeight <= innerHeight - 12 ? below : Math.max(12, rect.top - mentionDetail.offsetHeight - 8)}px`;
  }
  function renderMentionPills() {
    mentionMirror.replaceChildren();
    if (!mentionReferences.size && !attachments.size)
      return;
    const style = getComputedStyle(comment);
    for (const property of ["font", "lineHeight", "letterSpacing", "wordSpacing", "tabSize", "textIndent", "textAlign", "direction", "padding"])
      mentionMirror.style[property] = style[property];
    Object.assign(mentionMirror.style, {
      left: `${comment.clientLeft - comment.scrollLeft}px`,
      top: `${comment.clientTop - comment.scrollTop}px`,
      width: `${comment.clientWidth}px`
    });
    let offset = 0;
    for (const { token, imageNumber, start, end } of promptPills()) {
      mentionMirror.append(comment.value.slice(offset, start));
      const pill = document.createElement("mark");
      pill.dataset.token = token;
      pill.dataset.label = imageNumber ? imageLabel(imageNumber) : token.replace(/^@@?/, "");
      pill.toggleAttribute("data-image", Boolean(imageNumber));
      pill.textContent = token;
      mentionMirror.append(pill);
      offset = end;
    }
    mentionMirror.append(comment.value.slice(offset));
  }
  function mentionAtPoint(event) {
    if (!pickedElement?.isConnected || saving || mention)
      return null;
    for (const pill of mentionMirror.querySelectorAll("mark:not([data-image])")) {
      if (!Array.from(pill.getClientRects()).some((line) =>
        event.clientX >= line.left && event.clientX < line.right &&
        event.clientY >= line.top && event.clientY < line.bottom))
        continue;
      const { element } = mentionReferences.get(pill.dataset.token);
      return element.isConnected ? element : null;
    }
    return null;
  }
  function previewMention(element) {
    hierarchyView.preview(element);
  }
  function insertMention(element) {
    if (saving || !mention || !element?.isConnected || (!mention.page && !pickedElement?.contains(element)))
      return;
    const { start, end } = mention;
    const token = mentionLabel(element, start, mention.page);
    comment.setRangeText(`${token} `, start, end, "end");
    mention = null;
    activeMentionIndex = -1;
    previewMention(null);
    hierarchyView.setOpen(false);
    syncAddControls();
    renderMentionPills();
    comment.focus({ preventScroll: true });
  }
  pointerController = globalThis.__opc_createSelectionPointerController({
    surface,
    isAlive: extensionAlive,
    isSaving: () => saving,
    isFree: () => free,
    getLockedRect: () => lockedRect,
    setLockedRect: (rect) => { lockedRect = rect; },
    getMention: () => mention,
    elementAt,
    previewMention,
    describeElement,
    lock,
    insertMention,
    highlight,
    placeComposer,
    getPick: () => pick,
    requestPick,
    trackPick,
    cleanup,
    viewport: () => ({ width: innerWidth, height: innerHeight })
  });
  function placeComposer() {
    if (!lockedRect)
      return;
    const gap = 12;
    const { x, y, width, height } = lockedRect;
    const maxLeft = innerWidth - composer.offsetWidth - gap;
    const maxTop = innerHeight - composer.offsetHeight - gap;
    if (composerPosition) {
      composer.style.left = `${Math.max(gap, Math.min(composerPosition.x, maxLeft))}px`;
      composer.style.top = `${Math.max(gap, Math.min(composerPosition.y, maxTop))}px`;
      return;
    }
    if (composer.dataset.fullScreen === "true") {
      composer.style.left = `${(innerWidth - composer.offsetWidth) / 2}px`;
      composer.style.top = `${Math.max(gap, maxTop)}px`;
      return;
    }
    const below = y + height + gap;
    const above = y - composer.offsetHeight - gap;
    const right = x + width + gap;
    const left = x - composer.offsetWidth - gap;
    const positions = [
      [x, below, below <= maxTop],
      [x, above, above >= gap],
      [right, y, right <= maxLeft],
      [left, y, left >= gap]
    ];
    const [leftEdge, topEdge] = positions.find((position) => position[2]) || [x, below];
    composer.style.left = `${Math.max(gap, Math.min(leftEdge, maxLeft))}px`;
    composer.style.top = `${Math.max(gap, Math.min(topEdge, maxTop))}px`;
  }
  function showError(message) {
    errorText.textContent = message;
    errorText.hidden = !message;
    placeComposer();
  }
  function lock(element, node = null, options = {}) {
    if (!options.keepStack)
      selectionStack.length = 0;
    pickedElement = node;
    elementToggle.hidden = !node;
    elementNavigation.hidden = !node;
    cssToggle.hidden = !node;
    hierarchyView.inspect(node);
    if (options.reposition) {
      if (hierarchyView.isOpen())
        hierarchyView.render();
      if (!cssPanel.hidden)
        hierarchyView.renderCss();
    } else {
      composerPosition = null;
      cssToggle.setAttribute("aria-expanded", "false");
      cssToggle.title = "Show computed CSS";
      cssPanel.hidden = true;
      cssPanel.style.removeProperty("block-size");
      hierarchyView.setOpen(false);
    }
    hint.textContent = "";
    lockedRect = element.rect;
    box.classList.add("locked");
    highlight(lockedRect);
    toolbar.hidden = true;
    composer.hidden = false;
    composer.dataset.fullScreen = String(element.tag === "viewport");
    const isArea = element.tag === "region";
    const label = element.tag === "viewport"
      ? "Full screen"
      : isArea
        ? "Area"
        : (element.tag || "element");
    targetLabel.textContent = label;
    targetType.textContent = isArea ? `${element.rect.width} × ${element.rect.height}` : "";
    target.title = element.selector || label;
    placeComposer();
    syncAddControls();
    comment.focus({ preventScroll: true });
    trackPick(requestPick(element, options.reposition === true));
  }
  function nextChild() {
    const previous = selectionStack.at(-1);
    return previous && previous.parentElement === pickedElement ? previous : pickedElement?.firstElementChild;
  }
  function relock(direction) {
    if (!pickedElement || saving)
      return false;
    const next = direction === "grow"
      ? growSelection(pickedElement, selectionStack)
      : nextChild();
    if (direction === "shrink" && next === selectionStack.at(-1))
      shrinkSelection(selectionStack);
    if (!next)
      return false;
    const { left, top } = composer.getBoundingClientRect();
    composerPosition = { x: left, y: top };
    for (const pane of [elementList, cssPanel]) {
      if (!pane.hidden)
        pane.style.blockSize = `${pane.getBoundingClientRect().height}px`;
    }
    lock(describeElement(next), next, { keepStack: true, reposition: true });
    return true;
  }
  function requestPick(element, reposition = false) {
    return runtimeSend({ type: "selection_pick", element, reposition, viewport: describeViewport() });
  }
  function reset() {
    lockedRect = null;
    pickedElement = null;
    composerPosition = null;
    selectionStack.length = 0;
    mention = null;
    activeMentionIndex = -1;
    hierarchyView.setOpen(false);
    pick = null;
    comment.value = "";
    attachmentController.clear();
    mentionReferences.clear();
    renderMentionPills();
    showError("");
    syncAddControls();
    resetTargetMode();
    composer.hidden = true;
    toolbar.hidden = false;
    placeToolbar();
    setFree(false);
    box.classList.remove("locked");
    doneButton.focus({ preventScroll: true });
  }
  async function cancelDraft() {
    if (saving)
      return;
    const currentPick = pick;
    try {
      const response = await runtimeSend({ type: "panel_reselect_element" });
      if (!response?.ok && currentPick === pick)
        showError(response?.error || "Could not clear the selection.");
    } catch (error) {
      if (extensionGone(error) || !extensionAlive()) {
        cleanup();
        return;
      }
      if (currentPick === pick)
        showError("Could not clear the selection.");
    }
  }
  async function save(event) {
    event.preventDefault();
    if (saving || attachmentController.pending || pointerController?.isMoving() || !pick || (!comment.value.trim() && !attachments.size))
      return;
    saving = true;
    mention = null;
    hierarchyView.setOpen(false);
    previewMention(null);
    cancel.disabled = true;
    syncAddControls();
    const addLabel = add.querySelector(".add-label");
    if (addLabel) addLabel.textContent = "Adding…";
    comment.readOnly = true;
    showError("");
    try {
      await composerService.submit({
        pick,
        comment: comment.value,
        attachments,
        targetMode: currentTargetMode()
      });
      hint.textContent = "Added";
      clearTimeout(feedbackTimer);
      feedbackTimer = setTimeout(() => { if (hint.textContent === "Added") hint.textContent = ""; }, 1800);
    } catch (error) {
      if (extensionGone(error) || !extensionAlive()) {
        cleanup();
        return;
      }
      showError(error.message);
    } finally {
      saving = false;
      cancel.disabled = false;
      syncAddControls();
      if (addLabel) addLabel.textContent = "Add";
      comment.readOnly = false;
      if (lockedRect)
        comment.focus({ preventScroll: true });
    }
  }
  function pageFocusTarget() {
    const element = document.activeElement;
    return element !== root && element !== document.body && element !== document.documentElement ? element : null;
  }
  function onFocus() {
    if (lockedRect)
      return;
    const element = pageFocusTarget();
    if (free) return;
    hint.textContent = element ? "Enter to pick" : "";
    highlight(element?.getBoundingClientRect());
  }
  function onKeyDown(event) {
    if (event.isComposing || done)
      return;
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopImmediatePropagation();
      if (hierarchyView.isOpen() || mention) {
        mention = null;
        activeMentionIndex = -1;
        previewMention(null);
        hierarchyView.setOpen(false);
        comment.focus({ preventScroll: true });
      } else if (lockedRect)
        void cancelDraft();
      else if (free)
        setFree(false);
      else
        exit();
      return;
    }
    if (lockedRect && (event.key === "ArrowUp" || event.key === "ArrowDown")
      && !event.ctrlKey
      && !event.metaKey
      && !event.shiftKey) {
      event.preventDefault();
      event.stopImmediatePropagation();
      if (mention && !event.altKey) {
        const matches = hierarchyView.getMatches();
        if (!mention.page && hierarchyView.isOpen() && matches.length) {
          const count = matches.length;
          const step = event.key === "ArrowDown" ? 1 : -1;
          activeMentionIndex = activeMentionIndex === -1
            ? (step === 1 ? 0 : count - 1)
            : (activeMentionIndex + step + count) % count;
          const element = matches[activeMentionIndex];
          previewMention(element);
        }
        return;
      }
      relock(event.key === "ArrowUp" ? "grow" : "shrink");
      return;
    }
    if (lockedRect || event.key !== "Enter" || event.altKey || event.metaKey || event.ctrlKey || event.shiftKey)
      return;
    if (free) return;
    const element = pageFocusTarget();
    if (!element)
      return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (!event.repeat)
      lock(describeElement(element), element);
  }
  function onScroll() {
    if (!lockedRect)
      highlight(null);
  }
  function onMessage(message, sender, sendResponse) {
    if (!message || done)
      return;
    if (message.type === "opc_selection_reenter") {
      root.style.removeProperty("opacity");
      reset();
      sendResponse({ ok: true });
      return;
    }
    if (message.type === "opc_selection_hide_highlight" && lockedRect) {
      root.style.setProperty("opacity", "0", "important");
      sendResponse({ ok: true });
      return;
    }
    if (message.type === "opc_selection_show_highlight") {
      root.style.removeProperty("opacity");
      sendResponse({ ok: true });
      return;
    }
    if (message.type === "opc_selection_grow" || message.type === "opc_selection_shrink") {
      const moved = relock(message.type === "opc_selection_grow" ? "grow" : "shrink");
      sendResponse({ ok: moved });
      return;
    }
    if (message.type === "opc_selection_exit") {
      cleanup();
      sendResponse({ ok: true, exited: true });
    }
  }
  function placeToolbar() {
    if (!toolbarPosition || toolbar.hidden)
      return;
    const gap = 8;
    toolbar.dataset.moved = "";
    toolbar.style.left = `${Math.max(gap, Math.min(toolbarPosition.x, innerWidth - toolbar.offsetWidth - gap))}px`;
    toolbar.style.top = `${Math.max(gap, Math.min(toolbarPosition.y, innerHeight - toolbar.offsetHeight - gap))}px`;
  }
  function cleanup() {
    if (done)
      return;
    done = true;
    clearTimeout(feedbackTimer);
    pageScrollLock.restore();
    selectionStack.length = 0;
    document.removeEventListener("keydown", onKeyDown, true);
    document.removeEventListener("focusin", onFocus, true);
    window.removeEventListener("scroll", onScroll, true);
    window.removeEventListener("resize", placeComposer);
    window.removeEventListener("resize", placeToolbar);
    inputController?.unmount();
    pointerController?.unmount();
    mentionResizeObserver.disconnect();
    window.removeEventListener("unhandledrejection", swallowInvalidated);
    window.removeEventListener("error", swallowInvalidated, true);
    try {
      chrome.runtime.onMessage.removeListener(onMessage);
    } catch {}
    const restoreFocus = document.activeElement === root;
    try {
      root.remove();
    } catch {}
    if (restoreFocus)
      previousFocus?.focus?.({ preventScroll: true });
    if (api && globalThis.__opc_selection === api)
      globalThis.__opc_selection = null;
  }
  function exit() {
    cleanup();
    if (!extensionAlive())
      return;
    runtimeSend({ type: "selection_cancel" }).catch(() => {});
  }

  pointerController.mount();
  ui.addEventListener("click", (event) => event.stopPropagation());
  ui.addEventListener("keydown", (event) => event.stopPropagation());
  ui.querySelector(".viewport").addEventListener("click", () => {
    setFree(false);
    const { width, height } = describeViewport();
    lock({ tag: "viewport", rect: { x: 0, y: 0, width, height } });
  });
  elementButton.addEventListener("click", () => setFree(false));
  freeButton.addEventListener("click", () => setFree(!free));
  doneButton.addEventListener("click", exit);
  cancel.addEventListener("click", cancelDraft);
  composer.addEventListener("submit", save);
  cssToggle.addEventListener("click", () => {
    cssPanel.style.removeProperty("block-size");
    cssPanel.hidden = !cssPanel.hidden;
    cssToggle.title = cssPanel.hidden ? "Show computed CSS" : "Hide computed CSS";
    cssToggle.setAttribute("aria-expanded", String(!cssPanel.hidden));
    if (!cssPanel.hidden)
      hierarchyView.renderCss();
    else
      placeComposer();
  });
  elementToggle.addEventListener("click", () => {
    if (hierarchyView.isOpen()) {
      mention = null;
      previewMention(null);
    }
    hierarchyView.setOpen(!hierarchyView.isOpen());
  });
  elementList.addEventListener("pointerleave", () => hierarchyView.preview(null));
  elementList.addEventListener("focusout", (event) => {
    if (!elementList.contains(event.relatedTarget))
      hierarchyView.preview(null);
  });
  toolbarGrip.addEventListener("pointerdown", (event) => {
    if (!event.isPrimary || event.button !== 0)
      return;
    const rect = toolbar.getBoundingClientRect();
    toolbarDrag = { x: event.clientX - rect.left, y: event.clientY - rect.top };
    toolbar.dataset.dragging = "";
    toolbarGrip.setPointerCapture(event.pointerId);
  });
  toolbarGrip.addEventListener("pointermove", (event) => {
    if (!toolbarDrag || !toolbarGrip.hasPointerCapture(event.pointerId))
      return;
    toolbarPosition = { x: event.clientX - toolbarDrag.x, y: event.clientY - toolbarDrag.y };
    placeToolbar();
  });
  toolbarGrip.addEventListener("lostpointercapture", () => {
    toolbarDrag = null;
    delete toolbar.dataset.dragging;
  });
  toolbarGrip.addEventListener("keydown", (event) => {
    const step = { ArrowLeft: [-12, 0], ArrowRight: [12, 0], ArrowUp: [0, -12], ArrowDown: [0, 12] }[event.key];
    if (!step || event.altKey || event.ctrlKey || event.metaKey)
      return;
    event.preventDefault();
    const rect = toolbar.getBoundingClientRect();
    toolbarPosition = { x: rect.left + step[0], y: rect.top + step[1] };
    placeToolbar();
  });
  composerHeader.addEventListener("pointerdown", (event) => {
    if (!event.isPrimary || event.button !== 0 || event.target.closest("button"))
      return;
    event.preventDefault();
    const rect = composer.getBoundingClientRect();
    composerDrag = { x: event.clientX - rect.left, y: event.clientY - rect.top };
    composerHeader.dataset.dragging = "";
    composerHeader.setPointerCapture(event.pointerId);
  });
  composerHeader.addEventListener("pointermove", (event) => {
    if (!composerHeader.hasPointerCapture(event.pointerId) || !composerDrag)
      return;
    composerPosition = { x: event.clientX - composerDrag.x, y: event.clientY - composerDrag.y };
    placeComposer();
  });
  composerHeader.addEventListener("lostpointercapture", () => {
    composerDrag = null;
    delete composerHeader.dataset.dragging;
  });
  parentButton.addEventListener("click", () => relock("grow"));
  childButton.addEventListener("click", () => relock("shrink"));
  function updateMention() {
    const wasMentioning = Boolean(mention);
    if (activeMentionIndex !== -1)
      previewMention(null);
    activeMentionIndex = -1;
    mention = readMention();
    if (mention || wasMentioning)
      hierarchyView.setOpen(Boolean(mention && !mention.page));
  }
  inputController = globalThis.__opc_createSelectionInputController({
    comment,
    promptPills,
    getMention: () => mention,
    getTreeOpen: () => hierarchyView.isOpen(),
    getMentionMatches: () => hierarchyView.getMatches(),
    getActiveMentionIndex: () => activeMentionIndex,
    insertMention,
    updateMention,
    requestSubmit: () => composer.requestSubmit(),
    onPaste: attachmentController.onPaste,
    onPointerMove: (event) => showMentionHover(mentionAtPoint(event)),
    onPointerLeave: () => showMentionHover(null),
    onScroll: () => {
      showMentionHover(null);
      renderMentionPills();
    },
    onInput: () => {
      if (attachmentController.reconcile())
        attachmentController.render();
      showMentionHover(null);
      updateMention();
      syncAddControls();
      placeComposer();
      renderMentionPills();
    }
  });
  inputController.mount();
  const mentionResizeObserver = new ResizeObserver(renderMentionPills);
  mentionResizeObserver.observe(comment);
  try {
    chrome.runtime.onMessage.addListener(onMessage);
  } catch {
    cleanup();
  }
  document.addEventListener("keydown", onKeyDown, true);
  document.addEventListener("focusin", onFocus, true);
  window.addEventListener("scroll", onScroll, true);
  window.addEventListener("resize", placeComposer);
  window.addEventListener("resize", placeToolbar);
  function mount(css) {
    const theme = new CSSStyleSheet();
    theme.replaceSync(css);
    const overlay = new CSSStyleSheet();
    overlay.replaceSync(overlayCss);
    ui.adoptedStyleSheets = [theme, overlay];
    pageScrollLock.lock();
    themeRoot.hidden = false;
  }
  api = { cleanup, mount };
  globalThis.__opc_selection = api;
})();
