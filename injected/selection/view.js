"use strict";

globalThis.__opc_createSelectionView = function createSelectionView() {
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
  return { root, ui, overlayCss };
};
