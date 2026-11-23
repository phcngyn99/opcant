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
  if (globalThis.__opc_selection) {
    try {
      globalThis.__opc_selection.cleanup();
    } catch {}
  }
  document.querySelectorAll('[id="__opc_selection_root"]').forEach((node) => node.remove());
  const root = document.createElement("div");
  root.id = "__opc_selection_root";
  root.style.cssText = "all:initial!important;position:fixed!important;inset:0!important;z-index:2147483647!important;pointer-events:none!important;color-scheme:dark!important";
  const ui = root.attachShadow({ mode: "open" });
  const overlayCss = `
      * { box-sizing: border-box; }
      [hidden] { display: none !important; }
      [data-astryx-theme] {
        --spacing-1: 4px;
        --spacing-2: 8px;
        --spacing-3: 12px;
        --spacing-4: 16px;
        color: var(--color-text-primary);
        font: var(--font-size-base)/1.4 var(--font-family-body);
      }
      .surface { position: fixed; inset: 0; pointer-events: auto; touch-action: none; }
      .outline {
        position: fixed;
        border-radius: var(--radius-inner);
        background: transparent;
        box-shadow:
          inset 0 0 0 2px var(--color-icon-orange),
          0 0 0 1px color-mix(in srgb, var(--color-icon-orange) 55%, transparent),
          0 0 18px 2px color-mix(in srgb, var(--color-icon-orange) 45%, transparent),
          0 0 42px 8px color-mix(in srgb, var(--color-icon-orange) 22%, transparent),
          0 0 0 100vmax var(--color-overlay-scrim, rgb(0 0 0 / 52%));
        animation: opc-energy 900ms ease-in-out infinite;
      }
      .outline.locked {
        animation: none;
        box-shadow:
          inset 0 0 0 2px var(--color-icon-orange),
          0 0 0 1px color-mix(in srgb, var(--color-icon-orange) 40%, transparent),
          0 0 0 100vmax var(--color-overlay-scrim, rgb(0 0 0 / 52%));
      }
      .outline.area {
        animation: opc-energy 900ms ease-in-out infinite;
        box-shadow:
          inset 0 0 0 2px var(--color-icon-orange),
          0 0 0 1px color-mix(in srgb, var(--color-icon-orange) 55%, transparent),
          0 0 18px 2px color-mix(in srgb, var(--color-icon-orange) 45%, transparent),
          0 0 42px 8px color-mix(in srgb, var(--color-icon-orange) 22%, transparent),
          0 0 0 100vmax var(--color-overlay-scrim, rgb(0 0 0 / 52%));
      }
      @keyframes opc-energy {
        0%, 100% {
          box-shadow:
            inset 0 0 0 2px var(--color-icon-orange),
            0 0 0 1px color-mix(in srgb, var(--color-icon-orange) 50%, transparent),
            0 0 14px 1px color-mix(in srgb, var(--color-icon-orange) 35%, transparent),
            0 0 28px 4px color-mix(in srgb, var(--color-icon-orange) 16%, transparent),
            0 0 0 100vmax var(--color-overlay-scrim, rgb(0 0 0 / 52%));
        }
        50% {
          box-shadow:
            inset 0 0 0 2px var(--color-icon-orange),
            0 0 0 1px color-mix(in srgb, var(--color-icon-orange) 80%, transparent),
            0 0 24px 4px color-mix(in srgb, var(--color-icon-orange) 55%, transparent),
            0 0 56px 12px color-mix(in srgb, var(--color-icon-orange) 28%, transparent),
            0 0 0 100vmax var(--color-overlay-scrim, rgb(0 0 0 / 52%));
        }
      }
      @media (prefers-reduced-motion: reduce) {
        .outline, .outline.area { animation: none; }
      }
      .toolbar, form {
        position: fixed;
        pointer-events: auto;
        background: color-mix(in srgb, var(--color-background-orange) 9%, var(--color-background-surface));
        box-shadow: 0 0 0 1px var(--color-border), var(--shadow-med);
        border-radius: var(--radius-container);
      }
      .toolbar {
        left: 50%;
        top: var(--spacing-3);
        transform: translateX(-50%);
        pointer-events: none;
        width: max-content;
        max-width: calc(100vw - 2 * var(--spacing-3));
        display: flex;
        gap: var(--spacing-2);
        align-items: center;
        padding: var(--spacing-1) var(--spacing-1) var(--spacing-1) var(--spacing-3);
      }
      .toolbar { padding: var(--spacing-1); gap: var(--spacing-1); pointer-events: auto; }
      .toolbar button { min-height: 36px; display: inline-flex; align-items: center; justify-content: center; gap: var(--spacing-1); padding-inline: var(--spacing-2); white-space: nowrap; }
      .toolbar svg { flex: none; width: 16px; height: 16px; }
      .toolbar button[aria-pressed="true"] { background: var(--color-background-orange); color: var(--color-text-orange); }
      .toolbar .done {
        min-width: 52px;
        justify-content: center;
        text-align: center;
        box-shadow: -1px 0 var(--color-border);
        border-radius: 0 var(--radius-element) var(--radius-element) 0;
        font-weight: var(--font-weight-semibold, 600);
      }
      .hint { position: absolute; top: calc(100% + var(--spacing-2)); left: 50%; transform: translateX(-50%); padding: var(--spacing-1) var(--spacing-2); background: var(--color-background-surface); border-radius: var(--radius-inner); box-shadow: 0 0 0 1px var(--color-border); white-space: nowrap; }
      .hint:empty { display: none; }
      .surface.free { cursor: crosshair; }
      .shortcut {
        color: var(--color-text-secondary);
        background: var(--color-background-muted);
        border-radius: var(--radius-inner);
        padding: 0 var(--spacing-1);
        font: var(--font-size-sm)/1.5 var(--font-family-body);
      }
      form {
        width: min(320px, calc(100vw - 2 * var(--spacing-3)));
        max-height: calc(100dvh - 2 * var(--spacing-3));
        overflow: auto;
        padding: var(--spacing-3);
      }
      .target {
        overflow: hidden;
        white-space: nowrap;
        text-overflow: ellipsis;
        font-weight: var(--font-weight-semibold, 600);
        margin-block-end: var(--spacing-2);
        display: flex;
        align-items: baseline;
        gap: var(--spacing-2);
      }
      .target-label { min-width: 0; overflow: hidden; text-overflow: ellipsis; }
      .target-type { color: var(--color-text-secondary); font-weight: normal; }
      textarea, button { font: inherit; color: inherit; border: 0; }
      textarea {
        display: block;
        width: 100%;
        min-height: 4em;
        max-height: min(35dvh, 12em);
        field-sizing: content;
        resize: none;
        padding: var(--spacing-2) var(--spacing-3);
        border-radius: var(--radius-element);
        background: var(--color-background-muted);
      }
      textarea::placeholder { color: var(--color-text-secondary); }
      textarea:focus-visible {
        outline: none;
        box-shadow: inset 0 0 0 1px var(--color-icon-orange);
      }
      .actions {
        display: flex;
        justify-content: flex-end;
        gap: var(--spacing-2);
        margin-block-start: var(--spacing-3);
      }
      button {
        flex: none;
        border-radius: var(--radius-element);
        background: transparent;
        padding: var(--spacing-1) var(--spacing-3);
        min-height: 32px;
        font-weight: var(--font-weight-semibold, 600);
        cursor: pointer;
      }
      button:hover:not(:disabled) { background: var(--color-background-muted); }
      button[type="submit"]:not(:disabled) { background: color-mix(in srgb, var(--color-icon-orange) 78%, var(--color-background-surface)); color: var(--color-on-accent); }
      button[type="submit"]:hover:not(:disabled) { filter: brightness(1.12); }
      .add-split {
        display: inline-flex;
        align-items: stretch;
        border-radius: var(--radius-element);
        overflow: hidden;
      }
      .add-split button[type="submit"] { border-radius: 0; min-width: 4.5rem; }
      .add-target {
        appearance: none;
        border: 0;
        margin: 0;
        padding: var(--spacing-1) var(--spacing-2);
        min-height: 32px;
        background: color-mix(in srgb, var(--color-icon-orange) 55%, var(--color-background-surface));
        color: var(--color-on-accent);
        font: inherit;
        font-weight: var(--font-weight-semibold, 600);
        cursor: pointer;
      }
      .add-target:disabled { color: var(--color-text-secondary); background: var(--color-background-muted); cursor: default; }
      .cancel svg { display: block; width: 16px; height: 16px; }
      button:disabled { color: var(--color-text-secondary); background: var(--color-background-muted); cursor: default; }
      :focus-visible { outline: 2px solid var(--color-icon-orange); outline-offset: 2px; }
      .error { color: var(--color-text-red); margin: var(--spacing-2) 0 0; }
  `;
  function glyph(path) {
    return `<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${path}"/></svg>`;
  }
  ui.innerHTML = `
    <div data-astryx-theme="neutral" hidden>
      <div class="surface"></div>
      <div class="outline" hidden></div>
      <div class="toolbar" role="group" aria-label="Capture tools">
        <button type="button" class="element" aria-pressed="true" title="Pick an element">${glyph("m5 3 14 9-7 1-3 7z")}Pick</button>
        <button type="button" class="viewport" title="Capture the visible tab">${glyph("M8 4H4v4m12-4h4v4M4 16v4h4m8 0h4v-4")}Full screen</button>
        <button type="button" class="free" aria-pressed="false" title="Drag to select an area">${glyph("M4 7V4h3m10 0h3v3m0 10v3h-3M7 20H4v-3")}Free form</button>
        <button type="button" class="done" aria-label="Done" title="Done (Esc)">Done</button>
        <div class="hint" role="status"></div>
      </div>
      <form aria-label="Add annotation" hidden>
        <div class="target">
          <span class="target-label"></span>
          <span class="target-type"></span>
        </div>
        <textarea rows="2" aria-label="Annotation comment" placeholder="Add a note…"></textarea>
        <p class="error" role="alert" hidden></p>
        <div class="actions">
          <button type="button" class="cancel" aria-label="Discard draft" title="Discard draft (Esc)">${glyph("m6 6 12 12M18 6 6 18")}</button>
          <div class="add-split">
            <button type="submit" title="Add annotation (Enter)" disabled><span>Add</span> <kbd class="shortcut" aria-hidden="true">↵</kbd></button>
            <select class="add-target" aria-label="Annotation target" title="Annotation target">
              <option value="main" selected>Main</option>
              <option value="fork">Fork</option>
              <option value="subagent">Sub</option>
            </select>
          </div>
        </div>
      </form>
    </div>
  `;
  const themeRoot = ui.querySelector("[data-astryx-theme]");
  const hint = ui.querySelector(".hint");
  const freeButton = ui.querySelector("button.free");
  const elementButton = ui.querySelector(".element");
  let free = false;
  function setFree(active) {
    free = active;
    freeButton.setAttribute("aria-pressed", String(active));
    elementButton.setAttribute("aria-pressed", String(!active));
    surface.classList.toggle("free", active);
    hint.textContent = active ? "Drag to select" : "";
    resetPointer();
  }
  function rectangleBetween(corner, point) {
    return {
      x: Math.min(corner.x, point.x),
      y: Math.min(corner.y, point.y),
      width: Math.abs(point.x - corner.x),
      height: Math.abs(point.y - corner.y)
    };
  }
  const doneButton = ui.querySelector(".done");
  const surface = ui.querySelector(".surface");
  const box = ui.querySelector(".outline");
  const toolbar = ui.querySelector(".toolbar");
  const composer = ui.querySelector("form");
  const target = ui.querySelector(".target");
  const targetLabel = ui.querySelector(".target-label");
  const targetType = ui.querySelector(".target-type");
  const comment = ui.querySelector("textarea");
  const cancel = ui.querySelector(".cancel");
  const add = ui.querySelector("[type=submit]");
  const targetModeSelect = ui.querySelector(".add-target");
  const errorText = ui.querySelector(".error");
  function currentTargetMode() {
    const value = targetModeSelect?.value;
    return value === "fork" || value === "subagent" ? value : "main";
  }
  function resetTargetMode() {
    if (targetModeSelect)
      targetModeSelect.value = "main";
  }
  const previousFocus = document.activeElement;
  document.documentElement.appendChild(root);

  function setTheme(theme) {
    root.style.setProperty("color-scheme", theme === "light" || theme === "dark" ? theme : "dark", "important");
  }
  function onThemeChanged(changes, area) {
    if (area === "local" && changes.theme)
      setTheme(changes.theme.newValue);
  }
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
  async function loadTheme() {
    if (!extensionAlive())
      return;
    try {
      const { theme } = await chrome.storage.local.get("theme");
      setTheme(theme);
    } catch {}
  }
  try {
    void loadTheme();
    chrome.storage.onChanged.addListener(onThemeChanged);
  } catch {}

  const ROLE_BY_TAG = {
    A: "link",
    BUTTON: "button",
    INPUT: "textbox",
    SELECT: "combobox",
    TEXTAREA: "textbox"
  };
  function cssEscape(value) {
    if (window.CSS && typeof window.CSS.escape === "function")
      return window.CSS.escape(value);
    return String(value).replace(/[^a-zA-Z0-9_-]/g, "\\$&");
  }
  function inferRole(el) {
    return el.getAttribute("role") || ROLE_BY_TAG[el.tagName] || "";
  }
  function buildSelector(el) {
    if (!el || el.nodeType !== Node.ELEMENT_NODE)
      return "";
    if (el.id)
      return `#${cssEscape(el.id)}`;
    const parts = [];
    let current = el;
    while (current && current.nodeType === Node.ELEMENT_NODE && parts.length < 5) {
      let part = current.tagName.toLowerCase();
      if (current.classList && current.classList.length) {
        part += "." + Array.from(current.classList).slice(0, 2).map(cssEscape).join(".");
      }
      const parent = current.parentElement;
      if (parent) {
        const currentTag = current.tagName;
        const siblings = Array.from(parent.children).filter((child) => child.tagName === currentTag);
        if (siblings.length > 1) {
          part += `:nth-of-type(${siblings.indexOf(current) + 1})`;
        }
      }
      parts.unshift(part);
      if (current.parentElement?.id) {
        parts.unshift(`#${cssEscape(current.parentElement.id)}`);
        break;
      }
      current = current.parentElement;
    }
    return parts.join(" > ");
  }
  function describeElement(el) {
    const rect = el.getBoundingClientRect();
    return {
      selector: buildSelector(el),
      tag: el.tagName.toLowerCase(),
      role: inferRole(el),
      text: (el.innerText || el.textContent || "").trim().replace(/\s+/g, " ").slice(0, 500),
      ariaLabel: el.getAttribute("aria-label"),
      id: el.id || null,
      className: typeof el.className === "string" ? el.className : "",
      rect: {
        x: Math.round(rect.left),
        y: Math.round(rect.top),
        width: Math.round(rect.width),
        height: Math.round(rect.height)
      }
    };
  }
  function describeViewport() {
    return {
      width: window.innerWidth,
      height: window.innerHeight,
      devicePixelRatio: window.devicePixelRatio || 1
    };
  }

  let lockedRect = null;
  let pointer = null;
  let pick = null;
  let saving = false;
  let done = false;
  let feedbackTimer;
  let api = null;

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
  function elementAt(event) {
    surface.style.pointerEvents = "none";
    const element = document.elementFromPoint(event.clientX, event.clientY);
    surface.style.pointerEvents = "";
    if (!element || element === root)
      return null;
    return element.closest("a[href], button, label, [role=button], [role=link]") || element;
  }
  function onPointerDown(event) {
    if (!extensionAlive()) {
      cleanup();
      return;
    }
    if (saving || !event.isPrimary || event.button !== 0)
      return;
    const point = eventPoint(event);
    const moving = lockedRect && free && point.x >= lockedRect.x && point.y >= lockedRect.y
      && point.x < lockedRect.x + lockedRect.width && point.y < lockedRect.y + lockedRect.height;
    if (lockedRect && !moving)
      return;
    event.preventDefault();
    pointer = { id: event.pointerId, ...point, moving };
    surface.setPointerCapture(event.pointerId);
  }
  function onPointerMove(event) {
    if (!extensionAlive()) {
      cleanup();
      return;
    }
    if (!event.isPrimary)
      return;
    if (pointer) {
      if (pointer.id !== event.pointerId)
        return;
      pointer.moved ||= movedFromPress(event);
      if (free && pointer.moved)
        highlight(draggedRect(event));
      return;
    }
    if (!lockedRect && !free)
      highlight(elementAt(event)?.getBoundingClientRect());
  }
  function eventPoint(event) {
    return {
      x: Math.max(0, Math.min(innerWidth, Math.round(event.clientX))),
      y: Math.max(0, Math.min(innerHeight, Math.round(event.clientY)))
    };
  }
  function draggedRect(event) {
    const point = eventPoint(event);
    if (!pointer.moving)
      return rectangleBetween(pointer, point);
    return {
      ...lockedRect,
      x: Math.max(0, Math.min(innerWidth - lockedRect.width, lockedRect.x + point.x - pointer.x)),
      y: Math.max(0, Math.min(innerHeight - lockedRect.height, lockedRect.y + point.y - pointer.y))
    };
  }
  function movedFromPress(event) {
    return Math.max(Math.abs(event.clientX - pointer.x), Math.abs(event.clientY - pointer.y)) >= 5;
  }
  function resetPointer() {
    pointer = null;
    highlight(lockedRect);
  }
  function onPointerUp(event) {
    if (pointer?.id !== event.pointerId)
      return;
    if (!extensionAlive()) {
      resetPointer();
      cleanup();
      return;
    }
    const moved = pointer.moved || movedFromPress(event);
    const moving = pointer.moving;
    const rect = free ? draggedRect(event) : null;
    resetPointer();
    if (free) {
      if (!moved || rect.width < 4 || rect.height < 4)
        return;
      if (moving) {
        lockedRect = rect;
        highlight(rect);
        placeComposer();
        trackPick(Promise.resolve(pick).then((result) => (
          result?.ok ? requestPick({ tag: "region", rect }, true) : result
        )));
      } else {
        lock({ tag: "region", rect });
      }
      return;
    }
    if (!moved) {
      const element = elementAt(event);
      if (element)
        lock(describeElement(element));
    }
  }
  function placeComposer() {
    if (!lockedRect)
      return;
    const gap = 12;
    const { x, y, width, height } = lockedRect;
    const maxLeft = innerWidth - composer.offsetWidth - gap;
    const maxTop = innerHeight - composer.offsetHeight - gap;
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
  function lock(element) {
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
    const kind = element.role && element.role !== element.tag ? element.role : "";
    targetLabel.textContent = label;
    targetType.textContent = isArea ? `${element.rect.width} × ${element.rect.height}` : kind;
    target.title = element.selector || label;
    placeComposer();
    comment.focus({ preventScroll: true });
    trackPick(requestPick(element));
  }
  function requestPick(element, reposition = false) {
    return runtimeSend({ type: "selection_pick", element, reposition, viewport: describeViewport() });
  }
  function reset() {
    lockedRect = null;
    pick = null;
    comment.value = "";
    showError("");
    add.disabled = true;
    resetTargetMode();
    if (targetModeSelect)
      targetModeSelect.disabled = false;
    composer.hidden = true;
    toolbar.hidden = false;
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
    if (saving || pointer?.moving || !pick || !comment.value.trim())
      return;
    saving = true;
    cancel.disabled = true;
    add.disabled = true;
    if (targetModeSelect)
      targetModeSelect.disabled = true;
    add.firstElementChild.textContent = "Adding…";
    add.lastElementChild.hidden = true;
    comment.readOnly = true;
    showError("");
    try {
      const selected = await pick;
      if (!selected?.ok)
        throw new Error(selected?.error || "Could not select this target.");
      const response = await runtimeSend({
        type: "panel_submit_annotation",
        comment: comment.value,
        targetMode: currentTargetMode()
      });
      if (!response?.ok)
        throw new Error(response?.error || "Could not add the annotation.");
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
      add.disabled = !comment.value.trim();
      if (targetModeSelect)
        targetModeSelect.disabled = false;
      add.firstElementChild.textContent = "Add";
      add.lastElementChild.hidden = false;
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
      if (lockedRect)
        void cancelDraft();
      else if (free)
        setFree(false);
      else
        exit();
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
      lock(describeElement(element));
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
    if (message.type === "opc_selection_exit") {
      cleanup();
      sendResponse({ ok: true, exited: true });
    }
  }
  function cleanup() {
    if (done)
      return;
    done = true;
    clearTimeout(feedbackTimer);
    document.removeEventListener("keydown", onKeyDown, true);
    document.removeEventListener("focusin", onFocus, true);
    window.removeEventListener("scroll", onScroll, true);
    window.removeEventListener("resize", placeComposer);
    window.removeEventListener("unhandledrejection", swallowInvalidated);
    window.removeEventListener("error", swallowInvalidated, true);
    try {
      chrome.runtime.onMessage.removeListener(onMessage);
      chrome.storage.onChanged.removeListener(onThemeChanged);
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

  surface.addEventListener("pointerdown", onPointerDown);
  surface.addEventListener("pointermove", onPointerMove);
  surface.addEventListener("pointerup", onPointerUp);
  surface.addEventListener("lostpointercapture", () => { if (pointer) resetPointer(); });
  surface.addEventListener("pointerleave", () => { if (!pointer && !lockedRect) highlight(null); });
  surface.addEventListener("wheel", (event) => { if (lockedRect || pointer) event.preventDefault(); }, { passive: false });
  surface.addEventListener("contextmenu", (event) => event.preventDefault());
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
  comment.addEventListener("input", () => {
    add.disabled = saving || !comment.value.trim();
    if (targetModeSelect)
      targetModeSelect.disabled = saving;
    placeComposer();
  });
  comment.addEventListener("keydown", (event) => {
    if (event.key !== "Enter" || event.shiftKey || event.isComposing)
      return;
    event.preventDefault();
    composer.requestSubmit();
  });
  try {
    chrome.runtime.onMessage.addListener(onMessage);
  } catch {
    cleanup();
  }
  document.addEventListener("keydown", onKeyDown, true);
  document.addEventListener("focusin", onFocus, true);
  window.addEventListener("scroll", onScroll, true);
  window.addEventListener("resize", placeComposer);
  function mount(css) {
    const theme = new CSSStyleSheet();
    theme.replaceSync(css);
    const overlay = new CSSStyleSheet();
    overlay.replaceSync(overlayCss);
    ui.adoptedStyleSheets = [theme, overlay];
    themeRoot.hidden = false;
  }
  api = { cleanup, mount };
  globalThis.__opc_selection = api;
})();
