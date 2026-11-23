(() => {
  if (globalThis.__opc_selection) {
    try {
      globalThis.__opc_selection.cleanup();
    } catch {}
  }
  document.querySelectorAll('[id="__opc_selection_root"]').forEach((node) => node.remove());
  const root = document.createElement("div");
  root.id = "__opc_selection_root";
  root.style.cssText = "all:initial!important;position:fixed!important;inset:0!important;z-index:2147483647!important;pointer-events:none!important;color-scheme:light dark!important";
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
      .surface.dragging { cursor: crosshair; }
      .outline {
        position: fixed;
        border-radius: var(--radius-inner);
        background: color-mix(in srgb, var(--color-background-teal) 40%, transparent);
        box-shadow: inset 0 0 0 2px var(--color-icon-teal), 0 0 0 1px var(--color-border);
      }
      .outline.locked { background: transparent; }
      .toolbar, form {
        position: fixed;
        pointer-events: auto;
        background: var(--color-background-surface);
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
      .toolbar svg { flex: none; color: var(--color-icon-teal); }
      .toolbar button { margin-inline-start: var(--spacing-1); pointer-events: auto; }
      .shortcut {
        color: var(--color-text-secondary);
        background: var(--color-background-muted);
        border-radius: var(--radius-inner);
        padding: 0 var(--spacing-1);
        font: var(--font-size-sm)/1.5 var(--font-family-body);
      }
      .feedback { color: var(--color-text-green); }
      .feedback:empty { position: absolute; }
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
        box-shadow: inset 0 0 0 1px var(--color-icon-teal);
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
      button[type="submit"]:not(:disabled) { background: var(--color-accent); color: var(--color-on-accent); }
      button[type="submit"]:hover:not(:disabled) { filter: brightness(1.12); }
      button:disabled { color: var(--color-text-secondary); background: var(--color-background-muted); cursor: default; }
      :focus-visible { outline: 2px solid var(--color-icon-teal); outline-offset: 2px; }
      .error { color: var(--color-text-red); margin: var(--spacing-2) 0 0; }
  `;
  ui.innerHTML = `
    <div data-astryx-theme="neutral" hidden>
      <div class="surface"></div>
      <div class="outline" hidden></div>
      <div class="toolbar">
        <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7">
          <circle cx="12" cy="12" r="7"/><path d="M12 2v5m0 10v5M2 12h5m10 0h5"/>
        </svg>
        <span class="pick-instruction">Click an element or drag an area</span>
        <span class="feedback" role="status"></span>
        <button type="button" class="done" title="Exit annotation mode (Esc)">Done</button>
      </div>
      <form aria-label="Add annotation" hidden>
        <div class="target">
          <span class="target-label"></span>
          <span class="target-type"></span>
        </div>
        <textarea rows="2" aria-label="Annotation comment" placeholder="Describe the change"></textarea>
        <p class="error" role="alert" hidden></p>
        <div class="actions">
          <button type="button" class="cancel" title="Discard draft (Esc)">Cancel</button>
          <button type="submit" title="Add annotation (Enter)" disabled><span>Add</span> <kbd class="shortcut" aria-hidden="true">↵</kbd></button>
        </div>
      </form>
    </div>
  `;
  const themeRoot = ui.querySelector("[data-astryx-theme]");
  const feedback = ui.querySelector(".feedback");
  const doneButton = ui.querySelector(".done");
  const surface = ui.querySelector(".surface");
  const box = ui.querySelector(".outline");
  const toolbar = ui.querySelector(".toolbar");
  const instruction = ui.querySelector(".pick-instruction");
  const composer = ui.querySelector("form");
  const target = ui.querySelector(".target");
  const targetLabel = ui.querySelector(".target-label");
  const targetType = ui.querySelector(".target-type");
  const comment = ui.querySelector("textarea");
  const cancel = ui.querySelector(".cancel");
  const add = ui.querySelector("[type=submit]");
  const errorText = ui.querySelector(".error");
  const previousFocus = document.activeElement;
  document.documentElement.appendChild(root);

  function setTheme(theme) {
    root.style.setProperty("color-scheme", theme === "light" || theme === "dark" ? theme : "light dark", "important");
  }
  function onThemeChanged(changes, area) {
    if (area === "local" && changes.theme)
      setTheme(changes.theme.newValue);
  }
  chrome.storage.local.get("theme").then(({ theme }) => setTheme(theme)).catch(() => {});
  chrome.storage.onChanged.addListener(onThemeChanged);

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

  function highlight(rect) {
    box.hidden = !rect;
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
  function dragRect(event) {
    const x = Math.round(Math.max(0, Math.min(innerWidth, event.clientX)));
    const y = Math.round(Math.max(0, Math.min(innerHeight, event.clientY)));
    return {
      x: Math.min(pointer.x, x),
      y: Math.min(pointer.y, y),
      width: Math.abs(pointer.x - x),
      height: Math.abs(pointer.y - y)
    };
  }
  function onPointerDown(event) {
    if (lockedRect || !event.isPrimary || event.button !== 0)
      return;
    event.preventDefault();
    pointer = { id: event.pointerId, x: Math.round(event.clientX), y: Math.round(event.clientY) };
    surface.setPointerCapture(event.pointerId);
  }
  function onPointerMove(event) {
    if (lockedRect || !event.isPrimary)
      return;
    instruction.textContent = "Click an element or drag an area";
    if (pointer) {
      const rect = dragRect(event);
      if (Math.max(rect.width, rect.height) >= 5)
        surface.classList.add("dragging");
      if (surface.classList.contains("dragging"))
        highlight(rect);
      return;
    }
    highlight(elementAt(event)?.getBoundingClientRect());
  }
  function resetPointer() {
    pointer = null;
    surface.classList.remove("dragging");
    highlight(null);
  }
  function onPointerUp(event) {
    if (pointer?.id !== event.pointerId)
      return;
    const rect = dragRect(event);
    const dragged = surface.classList.contains("dragging") || Math.max(rect.width, rect.height) >= 5;
    resetPointer();
    if (dragged) {
      if (rect.width >= 5 && rect.height >= 5)
        lock({ tag: "region", rect });
      return;
    }
    const element = elementAt(event);
    if (element)
      lock(describeElement(element));
  }
  function placeComposer() {
    if (!lockedRect)
      return;
    const gap = 12;
    const { x, y, width, height } = lockedRect;
    const maxLeft = innerWidth - composer.offsetWidth - gap;
    const maxTop = innerHeight - composer.offsetHeight - gap;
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
    feedback.textContent = "";
    lockedRect = element.rect;
    box.classList.add("locked");
    highlight(lockedRect);
    toolbar.hidden = true;
    composer.hidden = false;
    const isArea = element.tag === "region";
    const label = isArea ? "Area" : element.ariaLabel || element.text || element.selector || element.tag;
    const kind = element.role || element.tag;
    targetLabel.textContent = label.slice(0, 100);
    targetType.textContent = isArea ? `${element.rect.width} × ${element.rect.height}` : kind === label ? "" : kind;
    target.title = element.selector || label;
    placeComposer();
    comment.focus({ preventScroll: true });
    pick = chrome.runtime.sendMessage({ type: "selection_pick", element, viewport: describeViewport() })
      .catch(() => ({ ok: false, error: "Annotation mode ended. Reopen it to try again." }));
  }
  function reset() {
    lockedRect = null;
    pick = null;
    comment.value = "";
    showError("");
    add.disabled = true;
    composer.hidden = true;
    toolbar.hidden = false;
    instruction.textContent = "Click an element or drag an area";
    box.classList.remove("locked");
    resetPointer();
    doneButton.focus({ preventScroll: true });
  }
  async function cancelDraft() {
    if (saving)
      return;
    const currentPick = pick;
    try {
      const response = await chrome.runtime.sendMessage({ type: "panel_reselect_element" });
      if (!response?.ok && currentPick === pick)
        showError(response?.error || "Could not clear the selection.");
    } catch {
      if (currentPick === pick)
        showError("Could not clear the selection.");
    }
  }
  async function save(event) {
    event.preventDefault();
    if (saving || !pick || !comment.value.trim())
      return;
    saving = true;
    cancel.disabled = true;
    add.disabled = true;
    add.firstElementChild.textContent = "Adding…";
    add.lastElementChild.hidden = true;
    comment.readOnly = true;
    showError("");
    try {
      const selected = await pick;
      if (!selected?.ok)
        throw new Error(selected?.error || "Could not select this target.");
      const response = await chrome.runtime.sendMessage({
        type: "panel_submit_annotation",
        comment: comment.value
      });
      if (!response?.ok)
        throw new Error(response?.error || "Could not add the annotation.");
      feedback.textContent = "Added";
      clearTimeout(feedbackTimer);
      feedbackTimer = setTimeout(() => { feedback.textContent = ""; }, 1800);
    } catch (error) {
      showError(error.message);
    } finally {
      saving = false;
      cancel.disabled = false;
      add.disabled = !comment.value.trim();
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
    instruction.textContent = element ? "Press Enter to annotate" : "Click an element or drag an area";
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
      else
        exit();
      return;
    }
    if (lockedRect || event.key !== "Enter" || event.altKey || event.metaKey || event.ctrlKey || event.shiftKey)
      return;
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
    try {
      chrome.runtime.onMessage.removeListener(onMessage);
      chrome.storage.onChanged.removeListener(onThemeChanged);
    } catch {}
    const restoreFocus = document.activeElement === root;
    root.remove();
    if (restoreFocus)
      previousFocus?.focus?.({ preventScroll: true });
    if (globalThis.__opc_selection === api)
      globalThis.__opc_selection = null;
  }
  function exit() {
    cleanup();
    try {
      chrome.runtime.sendMessage({ type: "selection_cancel" }).catch(() => {});
    } catch {}
  }

  surface.addEventListener("pointerdown", onPointerDown);
  surface.addEventListener("pointermove", onPointerMove);
  surface.addEventListener("pointerup", onPointerUp);
  surface.addEventListener("lostpointercapture", () => { if (pointer) resetPointer(); });
  surface.addEventListener("pointerleave", () => { if (!pointer && !lockedRect) highlight(null); });
  surface.addEventListener("wheel", (event) => { if (lockedRect) event.preventDefault(); }, { passive: false });
  surface.addEventListener("contextmenu", (event) => event.preventDefault());
  ui.addEventListener("click", (event) => event.stopPropagation());
  ui.addEventListener("keydown", (event) => event.stopPropagation());
  doneButton.addEventListener("click", exit);
  cancel.addEventListener("click", cancelDraft);
  composer.addEventListener("submit", save);
  comment.addEventListener("input", () => {
    add.disabled = saving || !comment.value.trim();
    placeComposer();
  });
  comment.addEventListener("keydown", (event) => {
    if (event.key !== "Enter" || event.shiftKey || event.isComposing)
      return;
    event.preventDefault();
    composer.requestSubmit();
  });
  chrome.runtime.onMessage.addListener(onMessage);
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
  const api = { cleanup, mount };
  globalThis.__opc_selection = api;
})();
