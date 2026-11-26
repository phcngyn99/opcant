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
      .toolbar {
        padding: var(--spacing-1);
        gap: var(--spacing-1);
        pointer-events: auto;
        max-width: calc(100vw - 2 * var(--spacing-3));
        flex-wrap: wrap;
        justify-content: center;
      }
      .toolbar[data-moved] { transform: none; }
      .toolbar .toolbar-grip {
        width: 28px;
        padding: 0;
        cursor: grab;
        touch-action: none;
      }
      .toolbar[data-dragging] .toolbar-grip { cursor: grabbing; }
      .toolbar-grip svg { width: 14px; height: 14px; }
      .toolbar button {
        min-height: 36px;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: var(--spacing-1);
        padding-inline: var(--spacing-2);
        white-space: nowrap;
      }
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
        width: min(520px, calc(100vw - 2 * var(--spacing-3)));
        max-width: calc(100vw - 2 * var(--spacing-3));
        max-height: calc(100dvh - 2 * var(--spacing-3));
        overflow: auto;
        overscroll-behavior: contain;
        padding: var(--spacing-3);
        background: var(--color-background-surface);
        box-sizing: border-box;
      }
      .composer-header {
        display: flex;
        align-items: center;
        gap: var(--spacing-2);
        cursor: grab;
        touch-action: none;
        user-select: none;
        margin-block-end: var(--spacing-2);
      }
      .composer-header[data-dragging] { cursor: grabbing; }
      .element-toggle {
        display: grid;
        place-items: center;
        width: 28px;
        padding: 0;
      }
      .element-navigation { display: flex; gap: 0; }
      .composer-header .element-step {
        width: 28px;
        padding: 0;
        display: grid;
        place-items: center;
      }
      .element-step svg { width: 14px; height: 14px; }
      .element-toggle svg { width: 14px; height: 14px; transform: rotate(-90deg); }
      .element-toggle[aria-expanded="true"] svg { transform: none; }
      .element-list {
        max-height: min(24dvh, 10rem);
        overflow: auto;
        overscroll-behavior: contain;
        margin-block-end: var(--spacing-2);
        padding: var(--spacing-1);
        border-radius: var(--radius-element);
        background: var(--color-background-muted);
      }
      .element-css, .mention-detail {
        padding: var(--spacing-2);
        background: var(--color-background-muted);
        border-radius: var(--radius-element);
        color: var(--color-text-primary);
        font-size: var(--font-size-sm);
        white-space: pre-wrap;
        overflow-wrap: anywhere;
      }
      .element-css { max-height: 9rem; overflow: auto; margin: 0 0 var(--spacing-2); }
      .mention-detail {
        position: fixed;
        z-index: 3;
        max-width: min(24rem, calc(100vw - 24px));
        box-shadow: var(--shadow-med);
        pointer-events: none;
      }
      .element-list button {
        display: block;
        width: 100%;
        min-height: 28px;
        padding-inline-start: calc(var(--spacing-2) + var(--depth) * var(--spacing-3));
        text-align: start;
        font: var(--font-size-sm)/1.4 var(--font-family-mono, monospace);
      }
      .element-list button::before {
        content: "";
        display: inline-block;
        inline-size: var(--spacing-2);
        block-size: 1px;
        margin-inline-end: var(--spacing-2);
        vertical-align: middle;
        background: currentColor;
        opacity: 0.6;
      }
      .element-list button[data-branch] {
        background-image: linear-gradient(var(--color-text-secondary), var(--color-text-secondary));
        background-size: 1px var(--spacing-2);
        background-position: calc(var(--spacing-2) + var(--spacing-2) / 2 + var(--depth) * var(--spacing-3)) center;
        background-repeat: no-repeat;
      }
      .element-list button:hover, .element-list button:focus-visible {
        background-color: var(--color-background-surface);
      }
      .element-list button[data-ancestor] { color: var(--color-text-orange); }
      .element-list button[data-current] {
        background-color: var(--color-background-orange);
        box-shadow: inset 0 0 0 1px var(--color-icon-orange);
      }
      .element-list button:focus-visible { outline-offset: -2px; }
      .element-list p { margin: var(--spacing-2); color: var(--color-text-secondary); }
      .target {
        flex: 1;
        overflow: hidden;
        min-width: 0;
        font-weight: var(--font-weight-semibold, 600);
        display: flex;
        flex-wrap: wrap;
        align-items: baseline;
        gap: 2px var(--spacing-2);
      }
      .target-label {
        min-width: 0;
        max-width: 100%;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .target-type {
        color: var(--color-text-secondary);
        font-weight: normal;
        min-width: 0;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      textarea, button { font: inherit; color: inherit; border: 0; }
      textarea, .element-list, .element-css { overscroll-behavior: contain; }
      textarea {
        display: block;
        width: 100%;
        min-height: 6em;
        max-height: min(35dvh, 12em);
        field-sizing: content;
        resize: none;
        padding: var(--spacing-2) var(--spacing-3);
        border-radius: var(--radius-element);
        background: var(--color-background-muted);
      }
      .pasted-image {
        display: inline-flex;
        align-items: center;
        gap: var(--spacing-1);
        margin-block-start: var(--spacing-2);
        padding: var(--spacing-1) var(--spacing-2);
        border-radius: var(--radius-element);
        background: var(--color-background-purple);
        color: var(--color-text-purple);
        font-size: var(--font-size-sm);
      }
      .pasted-images { display: flex; flex-wrap: wrap; gap: var(--spacing-1); }
      .pasted-image img {
        width: 1.25rem;
        height: 1.25rem;
        object-fit: cover;
        border-radius: var(--radius-inner);
      }
      .pasted-image button {
        min-height: 24px;
        min-width: 24px;
        padding: 0;
        background: transparent;
        color: inherit;
      }
      .pasted-image button:focus-visible {
        outline: 2px solid var(--color-icon-purple);
        outline-offset: -2px;
      }
      .note-field { position: relative; }
      .page-mention-status { color: var(--color-text-secondary); font-size: var(--font-size-sm); margin-block-start: var(--spacing-1); }
      .mention-layer {
        position: absolute;
        inset: 0;
        overflow: hidden;
        border-radius: var(--radius-element);
        pointer-events: none;
      }
      .mention-mirror {
        position: absolute;
        box-sizing: border-box;
        white-space: pre-wrap;
        overflow-wrap: break-word;
        color: transparent;
      }
      .mention-mirror mark {
        position: relative;
        color: transparent;
        background: var(--color-icon-orange);
        border-radius: var(--radius-inner);
        box-shadow: 0 0 0 1px var(--color-icon-orange);
        box-decoration-break: clone;
      }
      .mention-mirror mark::after {
        content: attr(data-label);
        position: absolute;
        inset: 0;
        color: var(--color-on-accent);
        font-size: 0.85em;
        text-align: center;
        white-space: nowrap;
      }
      .mention-mirror mark[data-image] {
        --image-pill-fill: color-mix(in srgb, var(--color-icon-purple) 25%, var(--color-background-muted));
        background: var(--image-pill-fill);
        box-shadow: 0 0 0 1px var(--image-pill-fill);
      }
      .mention-mirror mark[data-image]::after { color: var(--color-text-purple); }
      textarea::placeholder { color: var(--color-text-secondary); }
      textarea:focus-visible {
        outline: none;
        box-shadow: inset 0 0 0 1px var(--color-icon-orange);
      }
      form { position: fixed; }
      .actions {
        display: flex;
        align-items: center;
        justify-content: flex-end;
        gap: var(--spacing-2);
        margin-block-start: var(--spacing-3);
      }
      .cancel {
        width: 28px;
        min-height: 28px;
        padding: 0;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        border-radius: 999px;
      }
      .cancel:hover:not(:disabled) { background: var(--color-background-muted); }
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
        position: relative;
        display: flex;
        flex: 1 1 auto;
        min-width: 0;
        align-items: stretch;
        border-radius: var(--radius-element);
        overflow: visible;
        background: color-mix(in srgb, var(--color-icon-orange) 78%, var(--color-background-surface));
        color: var(--color-on-accent);
      }
      .add-split.is-disabled {
        background: var(--color-background-muted);
        color: var(--color-text-secondary);
      }
      /* Empty note: keep orange so mode toggle stays inviting; dim only the Add face */
      .add-split:not(.is-disabled):not(.can-add) button[type="submit"] {
        opacity: 0.55;
        cursor: default;
      }
      .add-split button[type="submit"] {
        position: relative;
        border-radius: var(--radius-element) 0 0 var(--radius-element);
        flex: 1 1 auto;
        min-width: 0;
        justify-content: center;
        align-items: center;
        padding: 6px 8px 4px;
        background: transparent;
        color: inherit;
        gap: 0;
        box-sizing: border-box;
      }
      .add-label {
        position: relative;
        display: inline-block;
        line-height: 1.1;
        padding: 0;
        font-weight: var(--font-weight-semibold, 600);
      }
      .add-split:not(.is-disabled) button[type="submit"]:hover:not(:disabled) {
        background: color-mix(in srgb, var(--color-icon-orange) 88%, var(--color-background-surface));
        filter: none;
      }
      .add-split button[type="submit"]:disabled {
        background: transparent;
        color: inherit;
      }
      .add-mode-toggle {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: var(--spacing-1);
        min-height: 32px;
        min-inline-size: 5rem;
        padding: 0 var(--spacing-2);
        white-space: nowrap;
        border: 0;
        border-radius: 0 var(--radius-element) var(--radius-element) 0;
        background: color-mix(in srgb, var(--color-on-accent) 12%, transparent);
        color: inherit;
        cursor: pointer;
      }
      .add-split:not(.is-disabled) .add-mode-toggle:hover:not(:disabled) {
        background: color-mix(in srgb, var(--color-on-accent) 22%, transparent);
      }
      .add-mode-toggle:disabled { cursor: default; opacity: 0.7; }
      .add-mode-toggle svg { width: 12px; height: 12px; display: block; }
      .add-mode-menu {
        position: absolute;
        right: 0;
        bottom: calc(100% + 6px);
        z-index: 5;
        min-width: 7.5rem;
        max-width: min(12rem, calc(100vw - 2 * var(--spacing-3)));
        padding: 4px;
        border-radius: var(--radius-element);
        background: var(--color-background-surface);
        color: var(--color-text);
        box-shadow: var(--shadow-med), 0 0 0 1px var(--color-border-emphasized);
        display: none;
      }
      .add-mode-menu[data-flip="true"] {
        bottom: auto;
        top: calc(100% + 6px);
      }
      .add-mode-menu[data-open="true"] { display: grid; gap: 2px; }
      .add-mode-option {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        width: 100%;
        border: 0;
        border-radius: calc(var(--radius-element) - 2px);
        background: transparent;
        color: var(--color-on-accent);
        padding: 7px 10px;
        font: inherit;
        font-size: 12px;
        font-weight: var(--font-weight-semibold, 600);
        text-align: left;
        cursor: pointer;
      }
      .add-mode-option:hover {
        background: color-mix(in srgb, #000 55%, transparent);
        color: #fff;
      }
      .add-mode-option:hover .check { color: #fff; }
      .add-mode-option[aria-checked="true"] {
        background: color-mix(in srgb, #000 35%, transparent);
        color: #fff;
      }
      .add-mode-option[aria-checked="true"] .check { color: #fff; }
      .add-mode-option .check { width: 12px; opacity: 0; color: var(--color-on-accent); }
      .add-mode-option[aria-checked="true"] .check { opacity: 1; }
      .cancel svg { display: block; width: 16px; height: 16px; }
      button:disabled { color: var(--color-text-secondary); background: var(--color-background-muted); cursor: default; }
      :focus-visible { outline: 2px solid var(--color-icon-orange); outline-offset: 2px; }
      .error { color: var(--color-text-red); margin: var(--spacing-2) 0 0; overflow-wrap: anywhere; }
      @media (max-width: 420px) {
        form {
          width: calc(100vw - 2 * var(--spacing-2));
          max-width: calc(100vw - 2 * var(--spacing-2));
          padding: var(--spacing-2);
        }
        .toolbar {
          max-width: calc(100vw - 2 * var(--spacing-2));
        }
        .toolbar button { padding-inline: var(--spacing-1); min-height: 34px; }
        .toolbar .done { min-width: 44px; }
        textarea { min-height: 5em; max-height: min(30dvh, 10em); }
      }
      @media (max-height: 480px) {
        textarea { min-height: 4em; max-height: min(28dvh, 8em); }
        form { max-height: calc(100dvh - var(--spacing-2)); }
      }
  `;
  function glyph(path) {
    return `<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${path}"/></svg>`;
  }
  ui.innerHTML = `
    <div data-astryx-theme="neutral" hidden>
      <div class="surface"></div>
      <div class="outline" hidden></div>
      <div class="toolbar" role="group" aria-label="Capture tools">
        <button type="button" class="toolbar-grip" aria-label="Move Pick toolbar" title="Drag to move, or use arrow keys">${glyph("M9 5h.1m5.9 0h.1M9 12h.1m5.9 0h.1M9 19h.1m5.9 0h.1")}</button>
        <button type="button" class="element" aria-pressed="true" title="Pick an element">${glyph("m5 3 14 9-7 1-3 7z")}Pick</button>
        <button type="button" class="viewport" title="Capture the visible tab">${glyph("M8 4H4v4m12-4h4v4M4 16v4h4m8 0h4v-4")}Full screen</button>
        <button type="button" class="free" aria-pressed="false" title="Drag to select an area">${glyph("M4 7V4h3m10 0h3v3m0 10v3h-3M7 20H4v-3")}Free form</button>
        <button type="button" class="done" aria-label="Done" title="Done (Esc)">Done</button>
        <div class="hint" role="status"></div>
      </div>
      <form aria-label="Add annotation" hidden>
        <div class="composer-header">
          <div class="target">
            <span class="target-label"></span>
            <span class="target-type"></span>
          </div>
          <div class="element-navigation" role="group" aria-label="Element navigation" hidden>
            <button type="button" class="element-step element-parent" aria-label="Select parent element" title="Select parent element">${glyph("M12 19V5m-5 5 5-5 5 5")}</button>
            <button type="button" class="element-step element-child" aria-label="Select child element" title="Select child element">${glyph("M12 5v14m-5-5 5 5 5-5")}</button>
          </div>
          <button type="button" class="element-toggle" aria-label="Selected element tree" title="Expand element hierarchy" aria-controls="opc-element-list" aria-expanded="false" hidden>${glyph("m6 9 6 6 6-6")}</button>
          <button type="button" class="css-toggle" aria-controls="opc-element-css" aria-expanded="false" title="Show computed CSS" hidden>CSS</button>
          <button type="button" class="cancel" aria-label="Discard draft" title="Discard draft (Esc)">${glyph("m6 6 12 12M18 6 6 18")}</button>
        </div>
        <div class="element-list" id="opc-element-list" role="group" aria-label="Selected element descendants" hidden></div>
        <pre class="element-css" id="opc-element-css" aria-label="Computed CSS" tabindex="0" hidden></pre>
        <div class="mention-detail" aria-hidden="true" hidden></div>
        <div class="note-field">
          <textarea rows="4" aria-label="Annotation comment" placeholder="Add a note…"></textarea>
          <div class="mention-layer" aria-hidden="true"><div class="mention-mirror"></div></div>
        </div>
        <div class="page-mention-status" role="status" hidden>Click an element on the page</div>
        <div class="pasted-images" hidden></div>
        <p class="error" role="alert" hidden></p>
        <div class="actions">
          <div class="add-split is-disabled" data-mode="main">
            <button type="submit" title="Add annotation (Enter)" disabled>
              <span class="add-label">Add</span>
            </button>
            <button type="button" class="add-mode-toggle" aria-label="Annotation target: Main" aria-haspopup="menu" aria-expanded="false" title="Choose target" disabled>
              <span class="add-mode-label">Main</span>
              ${glyph("m6 9 6 6 6-6")}
            </button>
            <div class="add-mode-menu" role="menu" aria-label="Annotation target" data-open="false" hidden>
              <button type="button" class="add-mode-option" role="menuitemradio" title="Send to the main chat" data-mode="main" aria-checked="true"><span>Main</span><span class="check" aria-hidden="true">✓</span></button>
              <button type="button" class="add-mode-option" role="menuitemradio" title="Send to a subagent" data-mode="subagent" aria-checked="false"><span>Sub</span><span class="check" aria-hidden="true">✓</span></button>
            </div>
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
  let inspectedElement = null;
  const comment = ui.querySelector("textarea");
  const pastedImages = ui.querySelector(".pasted-images");
  const attachments = new Map();
  const imageLabel = (number) => `IMG #${number}`;
  const imageToken = (number) => `[${imageLabel(number)}]`;
  let nextImageNumber = 1;
  let pendingImage = null;
  function renderAttachments() {
    for (const number of attachments.keys()) {
      if (!comment.value.includes(imageToken(number)))
        attachments.delete(number);
    }
    pastedImages.replaceChildren();
    pastedImages.hidden = !attachments.size;
    for (const [number, dataUrl] of attachments) {
      const label = imageLabel(number);
      const pill = document.createElement("div");
      pill.className = "pasted-image";
      const image = document.createElement("img");
      image.alt = "";
      image.src = dataUrl;
      const remove = document.createElement("button");
      remove.type = "button";
      remove.title = `Remove ${label}`;
      remove.setAttribute("aria-label", remove.title);
      remove.textContent = "×";
      remove.addEventListener("click", () => {
        if (saving)
          return;
        const token = imageToken(number);
        const start = comment.value.indexOf(token);
        if (start !== -1)
          comment.setRangeText("", start, start + token.length, "preserve");
        attachments.delete(number);
        renderAttachments();
        updateMention();
        renderMentionPills();
        comment.focus({ preventScroll: true });
      });
      pill.append(image, label, remove);
      pastedImages.append(pill);
    }
    syncAddControls();
    placeComposer();
  }
  const mentionMirror = ui.querySelector(".mention-mirror");
  const pageMentionStatus = ui.querySelector(".page-mention-status");
  const mentionReferences = new Map();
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
    const hasNote = Boolean(comment.value.trim() || attachments.size);
    const canMode = !!lockedRect && !saving;
    const canAdd = canMode && hasNote && !pendingImage;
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
    const path = [];
    let node = el;
    for (; node && path.length < 16; node = node.parentElement)
      path.unshift(node.localName);
    if (node)
      path.unshift("…");
    return {
      selector: buildSelector(el),
      domPath: path.join(" > "),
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
  function growSelection(node, stack) {
    if (!node || node.nodeType !== Node.ELEMENT_NODE)
      return null;
    const parent = node.parentElement;
    if (!parent || parent === node.ownerDocument?.documentElement)
      return null;
    stack.push(node);
    return parent;
  }
  function shrinkSelection(stack) {
    return stack.length ? stack.pop() : null;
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
  let mentionMatches = [];
  let activeMentionIndex = -1;
  let treeOpen = false;
  let hoveredMention = null;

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
  function setTreeOpen(open) {
    if (hoveredMention)
      showMentionHover(null);
    pageMentionStatus.hidden = !mention?.page;
    treeOpen = open && Boolean(pickedElement);
    elementList.hidden = !treeOpen;
    elementToggle.setAttribute("aria-expanded", String(treeOpen));
    elementToggle.title = treeOpen ? "Collapse element hierarchy" : "Expand element hierarchy";
    if (treeOpen)
      renderElementList();
    else
      elementList.replaceChildren();
    placeComposer();
  }
  function renderElementList() {
    mentionMatches = [];
    const rows = document.createDocumentFragment();
    const query = mention?.query || "";
    const visited = new Set();
    const walker = document.createTreeWalker(pickedElement, NodeFilter.SHOW_ELEMENT);
    for (let child = walker.nextNode(); child && mentionMatches.length < 150; child = walker.nextNode()) {
      if (query && ![child.localName, child.id, ...child.classList].some((name) => name.toLowerCase().includes(query.replace(/^[#.]/, ""))))
        continue;
      appendRow(child);
    }
    if (hoveredMention && hoveredMention !== pickedElement && pickedElement.contains(hoveredMention)) {
      const missing = [];
      for (let node = hoveredMention; node !== pickedElement && !visited.has(node); node = node.parentElement)
        missing.unshift(node);
      missing.forEach(appendRow);
    }
    function appendRow(child) {
      visited.add(child);
      let depth = 0;
      for (let parent = child.parentElement; parent !== pickedElement && depth < 5; parent = parent.parentElement)
        depth++;
      const button = document.createElement("button");
      button.type = "button";
      const siblings = Array.from(child.parentElement.children).filter((element) => element.localName === child.localName);
      const label = siblings.length > 1 ? `${child.localName} #${siblings.indexOf(child) + 1}` : child.localName;
      button.textContent = label;
      button.title = mention ? `Mention ${label}` : `Inspect ${label}`;
      button.toggleAttribute("data-branch", child.childElementCount > 0);
      button.style.setProperty("--depth", depth);
      button.addEventListener("click", () => {
        if (mention) {
          insertMention(child);
          return;
        }
        inspectedElement = child;
        previewTreeRow(child);
        if (!cssPanel.hidden)
          renderElementCss();
      });
      button.addEventListener("pointerenter", () => previewTreeRow(child));
      button.addEventListener("focus", () => previewTreeRow(child));
      mentionMatches.push(child);
      rows.appendChild(button);
    }
    if (!mentionMatches.length) {
      const empty = document.createElement("p");
      empty.textContent = query ? "No matching elements" : "No child elements";
      rows.appendChild(empty);
    }
    elementList.replaceChildren(rows);
    elementList.scrollTop = 0;
  }
  function previewTreeRow(element) {
    previewMention(element);
    markMentionBranch(element, false);
  }
  function markMentionBranch(element, reveal = true) {
    mentionMatches.forEach((child, index) => {
      const row = elementList.children[index];
      row?.toggleAttribute("data-current", child === element);
      row?.toggleAttribute("data-ancestor", Boolean(element && child !== element && child.contains(element)));
    });
    const current = reveal && elementList.querySelector("[data-current]");
    if (current) {
      const listRect = elementList.getBoundingClientRect();
      const rowRect = current.getBoundingClientRect();
      if (rowRect.bottom > listRect.bottom)
        elementList.scrollTop += rowRect.bottom - listRect.bottom;
      else if (rowRect.top < listRect.top)
        elementList.scrollTop -= listRect.top - rowRect.top;
    }
  }
  function renderElementCss() {
    const element = pickedElement?.contains(inspectedElement) ? inspectedElement : pickedElement;
    if (!element)
      return;
    const style = getComputedStyle(element);
    const properties = ["display", "position", "width", "height", "margin", "padding", "gap", "color", "background-color", "font-family", "font-size", "line-height", "border", "border-radius"];
    cssPanel.textContent = `${relativeSelector(element)} {\n${properties.map((name) => `  ${name}: ${style.getPropertyValue(name)};`).join("\n")}\n}`;
    placeComposer();
  }
  function showMentionHover(element) {
    if (element === hoveredMention)
      return;
    hoveredMention = element;
    previewMention(element);
    if (treeOpen)
      markMentionBranch(element);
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
  const mentionToken = /(^|[\s([{])(@{1,2}[a-z][a-z0-9-]*)(?![\w-])/g;
  function* promptPills() {
    const tokens = new RegExp(`${mentionToken.source}|\\[IMG #(\\d+)\\]`, "g");
    for (const match of comment.value.matchAll(tokens)) {
      const imageNumber = match[3];
      const token = imageNumber ? match[0] : match[2];
      if (imageNumber ? !attachments.has(Number(imageNumber)) : !mentionReferences.has(token))
        continue;
      const start = match.index + (match[1]?.length || 0);
      yield { token, imageNumber, start, end: start + token.length };
    }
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
  function mentionLabel(element, start, page) {
    for (const [token, reference] of mentionReferences) {
      if (reference.element === element && reference.page === page)
        return token;
    }
    const base = `${page ? "@@" : "@"}${element.localName.toLowerCase().replace(/[^a-z0-9-]/g, "-")}`;
    const used = new Set(Array.from(comment.value.matchAll(mentionToken))
      .filter((match) => match.index + match[1].length !== start)
      .map((match) => match[2]));
    let token = base;
    for (let index = 2; mentionReferences.has(token) || used.has(token); index++)
      token = `${base}-${index}`;
    mentionReferences.set(token, { element, page, selector: pageSelector(element) });
    return token;
  }
  function serializeNote() {
    return comment.value.replace(mentionToken, (match, prefix, token) => {
      const reference = mentionReferences.get(token);
      if (!reference)
        return match;
      const selector = !reference.element.isConnected ? reference.selector
        : !reference.page && pickedElement?.contains(reference.element) ? relativeSelector(reference.element)
        : pageSelector(reference.element);
      return `${prefix}@<${selector}>`;
    });
  }
  function previewMention(element) {
    highlight(element?.isConnected ? element.getBoundingClientRect() : lockedRect);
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
    setTreeOpen(false);
    syncAddControls();
    renderMentionPills();
    comment.focus({ preventScroll: true });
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
    if (lockedRect && !moving && !mention)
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
    if (mention && !pointer)
      previewMention(elementAt(event, !mention.page));
    else if (!lockedRect && !free)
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
    if (mention) {
      const element = !moved && elementAt(event, !mention.page);
      if (element)
        insertMention(element);
      return;
    }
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
        lock(describeElement(element), element);
    }
  }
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
    composerPosition = null;
    elementToggle.hidden = !node;
    elementNavigation.hidden = !node;
    cssToggle.hidden = !node;
    cssToggle.setAttribute("aria-expanded", "false");
    cssToggle.title = "Show computed CSS";
    cssPanel.hidden = true;
    inspectedElement = node;
    setTreeOpen(false);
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
    const previous = composer.getBoundingClientRect();
    const noteTop = comment.getBoundingClientRect().top;
    const keepTreeOpen = treeOpen;
    const keepCssOpen = !cssPanel.hidden;
    lock(describeElement(next), next, { keepStack: true, reposition: true });
    composerPosition = { x: previous.left, y: previous.top };
    if (keepTreeOpen)
      setTreeOpen(true);
    if (keepCssOpen) {
      cssPanel.hidden = false;
      cssToggle.title = "Hide computed CSS";
      cssToggle.setAttribute("aria-expanded", "true");
      renderElementCss();
    }
    const noteOffset = comment.getBoundingClientRect().top - composer.getBoundingClientRect().top;
    composerPosition.y = noteTop - noteOffset;
    placeComposer();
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
    setTreeOpen(false);
    pick = null;
    comment.value = "";
    pendingImage = null;
    attachments.clear();
    nextImageNumber = 1;
    renderAttachments();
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
    if (saving || pendingImage || pointer?.moving || !pick || (!comment.value.trim() && !attachments.size))
      return;
    saving = true;
    mention = null;
    setTreeOpen(false);
    previewMention(null);
    cancel.disabled = true;
    syncAddControls();
    const addLabel = add.querySelector(".add-label");
    if (addLabel) addLabel.textContent = "Adding…";
    comment.readOnly = true;
    showError("");
    try {
      const selected = await pick;
      if (!selected?.ok)
        throw new Error(selected?.error || "Could not select this target.");
      const response = await runtimeSend({
        type: "panel_submit_annotation",
        comment: serializeNote(),
        attachment: attachments.size ? Array.from(attachments, ([number, dataUrl]) => ({ number, dataUrl })) : null,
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
      if (treeOpen || mention) {
        mention = null;
        activeMentionIndex = -1;
        previewMention(null);
        setTreeOpen(false);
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
        if (!mention.page && treeOpen && mentionMatches.length) {
          const count = mentionMatches.length;
          const step = event.key === "ArrowDown" ? 1 : -1;
          activeMentionIndex = activeMentionIndex === -1
            ? (step === 1 ? 0 : count - 1)
            : (activeMentionIndex + step + count) % count;
          const element = mentionMatches[activeMentionIndex];
          previewMention(element);
          markMentionBranch(element);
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
  let restorePageScroll = null;
  function preventPageScroll(event) {
    if (event.ctrlKey || eventPath(event).includes(root))
      return;
    event.preventDefault();
  }

  function lockPageScroll() {
    if (restorePageScroll)
      return;
    const html = document.documentElement;
    const style = html.style;
    const previous = new Map();
    const lock = (name, value) => {
      previous.set(name, [style.getPropertyValue(name), style.getPropertyPriority(name)]);
      style.setProperty(name, value, "important");
    };
    if (innerWidth > html.clientWidth && getComputedStyle(html).scrollbarGutter === "auto")
      lock("scrollbar-gutter", "stable");
    lock("overflow-x", "hidden");
    lock("overflow-y", "hidden");
    window.addEventListener("wheel", preventPageScroll, { capture: true, passive: false });
    window.addEventListener("touchmove", preventPageScroll, { capture: true, passive: false });
    restorePageScroll = () => {
      for (const [name, [value, priority]] of previous) {
        if (value)
          style.setProperty(name, value, priority);
        else
          style.removeProperty(name);
      }
      window.removeEventListener("wheel", preventPageScroll, true);
      window.removeEventListener("touchmove", preventPageScroll, true);
    };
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
    restorePageScroll?.();
    selectionStack.length = 0;
    document.removeEventListener("keydown", onKeyDown, true);
    document.removeEventListener("focusin", onFocus, true);
    window.removeEventListener("scroll", onScroll, true);
    window.removeEventListener("resize", placeComposer);
    window.removeEventListener("resize", placeToolbar);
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

  surface.addEventListener("pointerdown", onPointerDown);
  surface.addEventListener("pointermove", onPointerMove);
  surface.addEventListener("pointerup", onPointerUp);
  surface.addEventListener("lostpointercapture", () => { if (pointer) resetPointer(); });
  surface.addEventListener("pointerleave", () => { if (!pointer) highlight(lockedRect); });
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
  cssToggle.addEventListener("click", () => {
    cssPanel.hidden = !cssPanel.hidden;
    cssToggle.title = cssPanel.hidden ? "Show computed CSS" : "Hide computed CSS";
    cssToggle.setAttribute("aria-expanded", String(!cssPanel.hidden));
    if (!cssPanel.hidden)
      renderElementCss();
    else
      placeComposer();
  });
  elementToggle.addEventListener("click", () => {
    if (treeOpen) {
      mention = null;
      previewMention(null);
    }
    setTreeOpen(!treeOpen);
  });
  elementList.addEventListener("pointerleave", () => previewTreeRow(null));
  elementList.addEventListener("focusout", (event) => {
    if (!elementList.contains(event.relatedTarget))
      previewTreeRow(null);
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
      setTreeOpen(Boolean(mention && !mention.page));
  }
  comment.addEventListener("pointermove", (event) => showMentionHover(mentionAtPoint(event)));
  comment.addEventListener("pointerleave", () => showMentionHover(null));
  comment.addEventListener("scroll", () => {
    showMentionHover(null);
    renderMentionPills();
  });
  comment.addEventListener("paste", (event) => {
    const file = Array.from(event.clipboardData?.files || []).find((item) => item.type.startsWith("image/"));
    if (!file || saving)
      return;
    event.preventDefault();
    if (pendingImage)
      return;
    if (attachments.size >= 3) {
      showError("You can paste up to 3 images per note.");
      return;
    }
    if (!["image/png", "image/jpeg", "image/webp"].includes(file.type) || file.size > 2 * 1024 * 1024) {
      showError("Paste a PNG, JPEG, or WebP image up to 2 MB.");
      return;
    }
    const reader = new FileReader();
    const originalNote = comment.value;
    const pasteStart = comment.selectionStart;
    const pasteEnd = comment.selectionEnd;
    pendingImage = reader;
    syncAddControls();
    const finish = (dataUrl) => {
      if (pendingImage !== reader)
        return;
      pendingImage = null;
      if (dataUrl) {
        while (comment.value.includes(imageToken(nextImageNumber)))
          nextImageNumber++;
        const number = nextImageNumber++;
        const unchanged = comment.value === originalNote;
        comment.setRangeText(imageToken(number), unchanged ? pasteStart : comment.selectionStart,
          unchanged ? pasteEnd : comment.selectionEnd, unchanged ? "end" : "preserve");
        attachments.set(number, dataUrl);
        renderAttachments();
        updateMention();
        renderMentionPills();
        showError("");
      } else {
        syncAddControls();
        showError("Could not read the pasted image.");
      }
    };
    reader.addEventListener("load", () => finish(reader.result));
    reader.addEventListener("error", () => finish(null));
    reader.readAsDataURL(file);
  });
  comment.addEventListener("input", () => {
    if (Array.from(attachments.keys()).some((number) => !comment.value.includes(imageToken(number))))
      renderAttachments();
    showMentionHover(null);
    updateMention();
    syncAddControls();
    placeComposer();
    renderMentionPills();
  });
  comment.addEventListener("beforeinput", (event) => {
    if (event.inputType !== "deleteContentBackward" || event.isComposing || !event.cancelable)
      return;
    const { selectionStart, selectionEnd } = comment;
    let start = selectionStart;
    let end = selectionEnd;
    let touchesPill = false;
    for (const pill of promptPills()) {
      const overlaps = selectionStart === selectionEnd
        ? pill.start < selectionStart && selectionStart <= pill.end
        : pill.start < selectionEnd && selectionStart < pill.end;
      if (overlaps) {
        touchesPill = true;
        start = Math.min(start, pill.start);
        end = Math.max(end, pill.end);
      }
    }
    if (!touchesPill)
      return;
    event.preventDefault();
    comment.setRangeText("", start, end, "start");
    comment.dispatchEvent(new Event("input", { bubbles: true }));
  });
  comment.addEventListener("click", updateMention);
  comment.addEventListener("keyup", (event) => {
    if (["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key))
      updateMention();
  });
  comment.addEventListener("keydown", (event) => {
    if (event.isComposing)
      return;
    if (event.key !== "Enter" || event.shiftKey)
      return;
    event.preventDefault();
    if (mention) {
      if (!mention.page && treeOpen && mentionMatches.length)
        insertMention(mentionMatches[Math.max(0, activeMentionIndex)]);
      return;
    }
    composer.requestSubmit();
  });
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
    lockPageScroll();
    themeRoot.hidden = false;
  }
  api = { cleanup, mount };
  globalThis.__opc_selection = api;
})();
