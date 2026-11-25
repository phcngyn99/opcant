# Hierarchy Selection Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** After picking an element, the user can grow the selection to its parent and shrink back down a visited stack — both while picking (keyboard, live) and from the composer / queued entries (re-locate + re-crop).

**Architecture:** Both pick flows keep a selection root plus a stack of visited ancestors. `Alt`+`↑`/`ArrowUp` grows to `parentElement`, `Alt`+`↓`/`ArrowDown` pops the stack; plain `↑`/`↓` also work when focus is outside the comment field; the floor is the originally clicked element and the ceiling is `document.documentElement`. All element metadata is described on demand from the current root. While locked, grow/shrink re-posts the existing `selection_pick` message with `reposition: true` (guard extended from region-only to element picks), so the panel preview and details refresh through the existing pipeline. Queued entries gain a persisted `elementStack`; a new `update_queue_element` message re-locates the element in the page by selector, re-describes, re-captures + re-crops, and replaces the entry's element and screenshot bytes atomically (bytes first, matching the durable-storage contract).

**Tech Stack:** Chrome MV3 (background service worker), injected content scripts (`injected/selection.js`, `annotationPickerScript` string in `background.js`), side panel (`sidepanel.js`), fake-DOM verify harness (`scripts/verify-selection-hierarchy.mjs`), vm sandbox harness (`scripts/verify-send-loss-proof.mjs`).

---

## Design summary (user-confirmed during brainstorming)

- Trigger points: keyboard while locked in BOTH pick flows, plus composer controls; queued entries re-crop through the same background path.
- Shrink semantics: stack — grow pushes, shrink pops, never below the originally clicked element.
- Metadata (selector, domPath, tag, role, text, aria-label, rect) recomputes from the current selection root.
- Screenshot: pick-time crop re-captured once at confirm of the current root; composer re-crop re-captures live. No stored full-page screenshots.
- Bounds: ceiling `document.documentElement`; region/viewport picks unaffected.
- Element gone / URL mismatch on re-crop: toast, entry untouched.

## Decision log

| Decision | Alternatives | Why |
|---|---|---|
| Reuse `selection_pick` with `reposition: true` for locked grow/shrink | New message type | The reposition pipeline (background capture + `broadcastPanelChanged`) already exists for region re-drag; element re-pick is the same shape |
| `elementStack` persisted on the queue entry for composer re-crop | Recompute from origin only; no stack | Stack gives one-level-at-a-time shrink everywhere; a few hundred bytes per entry |
| Re-locate queued element by `document.querySelector(selector)` + tag check | domPath walk | `buildSelector` emits valid unique-enough CSS (`#id`, classes, `:nth-of-type`); domPath carries no sibling indexes |
| Duplicate the small hierarchy logic across the two injected scripts | Shared module | Injected scripts have no shared-module mechanism; the logic is ~15 lines |
| Bytes saved before metadata on re-crop | Metadata first | Same contract as durable storage Tasks 3-4; no entry without its image |
| Keyboard `ArrowUp`/`ArrowDown` only while locked | Global hover-time growth | Hover-time growth fights `elementFromPoint` picking; locked growth is unambiguous |
| Canonical hierarchy keys: Alt+↑/↓ (works while editing the comment); plain ↑/↓ only outside the comment field | arrows-only | textarea focus makes plain arrows unreachable while locked |

## Key facts about the current code (verify before editing)

- **Overlay picker** (`annotationPickerScript`, background.js ≈1030-1265): `onClick` locks (`state.locked = true`, `state.selected = el`), shows the panel, `updateHighlight(ui.box, el)` + `ui.targetInfo.textContent = \`${tag} ${selector}\``. `onKeyDown` (1247): `Escape` cancels; `Enter` (locked, no shift) submits. `submitAnnotation` (1207) calls `describeElement(state.selected)`. `↑`/`↓` are unused while locked.
- **Side-panel flow** (`injected/selection.js`): `lock(element, node)` (1195) sets `pickedElement`, `lockedRect = element.rect`, highlight, labels, and `trackPick(requestPick(element))`. `requestPick` (1225) posts `{ type: "selection_pick", element, reposition, viewport }`. `onKeyDown` (1320): `Escape` handling, `Enter` picks focused element; arrow keys are NOT consumed while locked. `onMessage` (1354) handles `opc_selection_reenter`, `opc_selection_hide_highlight`, `opc_selection_show_highlight` — the command pattern to follow.
- **Background `selection_pick` handler** (background.js:2900): guard allows `reposition` only when `session.phase === "locked"` and BOTH old and new element are `tag === "region"`. On accept: `session.element = message.element`, `session.previewUrl = null`, re-captures via `captureSelection`, `broadcastPanelChanged()`, returns `{ ok: true, preview }`.
- **`describeElement` / `buildSelector`** (injected/selection.js:759-812, duplicated inside `annotationPickerScript`): already covered by `scripts/verify-selection-hierarchy.mjs`, which extracts the source block between `const ROLE_BY_TAG = {` and `function describeViewport` and runs it against a fake DOM.
- **Queue entries** (`normalizeEntry`, background.js ≈1826): `element: entry.element || null` is stored raw (no deep normalization) — `elementStack` can be persisted the same way. `add()` saves bytes before enqueue; `update_queue` message (≈2685) is the existing per-entry edit path (comment only).
- **`sendSelectionCommand`** (background.js:1297) posts a command message to the tab's selection script and returns a boolean.
- **`MESSAGE_TYPE`** (background.js ≈2284): every new panel message must be added there or it is silently ignored; `sidepanel-dev.js` needs a matching stub for the preview.
- **`captureSelection`** crops from a fresh `captureVisibleTab` — the same function the locked pick and area crops use.
- **`cropScreenshot`** (background.js ≈2940) crops a dataUrl to a rect via `__opc_cropDataUrl` injected by `injected/dom.js`.

## Convention reminders for the implementer

- **No comments in code files.** Decisions go in commit messages / this plan.
- The side panel uses `h()` (attributes with `false`/`null`/`undefined` are dropped; `true` becomes empty string). Every new control needs an accessible name and a visible focus ring. Styles use Astryx tokens only; edges are box-shadow rings; one palette via `light-dark()`.
- New panel messages: add to `MESSAGE_TYPE` (background.js) AND the dev stub in `sidepanel-dev.js`.
- Checks after every task:

```bash
for file in background.js sidepanel.js sidepanel-picker.js sidepanel-dev.js injected/*.js plugin/v2/index.js; do node --check "$file" || exit 1; done
node scripts/verify-selection-hierarchy.mjs
node scripts/verify-send-loss-proof.mjs
node scripts/verify-done-replay.mjs
node scripts/verify-done-ui.mjs
```

- Work happens on branch `feature/durable-annotation-storage` (user decision: both features share this branch; other fixes may follow on it too). Commit after every task.

---

### Task 1: Pure hierarchy helpers + proofs

**Files:**
- Modify: `injected/selection.js` (add two pure functions next to `describeElement`, inside the IIFE, zero closure dependencies)
- Modify: `background.js` (`annotationPickerScript` — same two functions inside the picker script body)
- Test: `scripts/verify-selection-hierarchy.mjs`

**Step 1: Write the failing tests.** Extend the extraction window in the verify script so the new functions are included (the slice already spans `ROLE_BY_TAG` → `describeViewport`; place the new functions between `describeElement` and `describeViewport` and they are picked up automatically). New cases:

```js
{
  const grand = new FakeElement("div", { id: "card" }, [
    new FakeElement("ul", {}, [new FakeElement("li", { text: "item" })]),
  ]);
  const li = grand.children[0].children[0];
  const stack = [];
  const grown = growSelection(li, stack);
  assert.equal(grown, grand, "grow returns the parent");
  assert.equal(stack.length, 1, "grow pushes the previous root");
  assert.equal(shrinkSelection(stack), li, "shrink pops back to the original");
  assert.equal(shrinkSelection(stack), null, "shrinking below the original is a no-op (null)");
  assert.equal(growSelection(document_root_like, []), null, "growing at documentElement is a no-op");
}
```

The fake DOM needs a `documentElement` stand-in: use a `FakeElement("html")` node and a sentinel constant `HIERARCHY_ROOT` the helpers treat as the ceiling — see Step 3 for the exact contract.

**Step 2: Run.** Expected: FAIL (`growSelection is not defined`).

**Step 3: Implement** (identical function bodies in both scripts):

```js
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
```

Ceiling contract: callers pass the live `document.documentElement` comparison via `node.ownerDocument?.documentElement`; the fake DOM supplies `ownerDocument: { documentElement: <html sentinel> }` on the root node so the same code is testable. A node whose parent is the sentinel returns null (ceiling reached). Shrink returns null on an empty stack (floor reached). Callers treat null as "no-op".

In the overlay picker (`annotationPickerScript`) the same two functions go inside the script body next to its `describeElement`.

**Step 4: Run.** All hierarchy proofs PASS (existing 10 + new).

**Step 5: Commit** `feat: pure grow and shrink selection helpers`

---

### Task 2: Overlay picker — keyboard grow/shrink while locked

**Files:**
- Modify: `background.js` `annotationPickerScript` (`onKeyDown`, `onClick`, add `applySelection`)

**Step 1: Implement.**

- Add `state.stack = []` alongside `selected`/`locked`/`finished`.
- Extract the lock-time UI update into `applySelection()`:

```js
    function applySelection() {
      updateHighlight(ui.box, state.selected);
      ui.targetInfo.textContent = `${state.selected.tagName.toLowerCase()} ${buildSelector(state.selected)}`.trim();
    }
```

- `onClick` locked branch calls `applySelection()` after setting `state.selected`.
- `onKeyDown` gains, after the `Escape` branch and before/alongside the `Enter` branch. Amended binding: Alt+ArrowUp/Alt+ArrowDown work regardless of focus (including inside the comment textarea); plain arrows only when `event.target !== ui.textarea`; Ctrl/Meta combos ignored:

```js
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
```

- `submitAnnotation` already describes `state.selected` — unchanged, now describes the current root.

**Step 2: Run** all checks (hierarchy proofs unchanged; syntax clean). Manual coverage is Task 6.

**Step 3: Commit** `feat: arrow keys grow and shrink the overlay picker selection`

---

### Task 3: Side-panel flow — keyboard grow/shrink + live panel refresh

**Files:**
- Modify: `injected/selection.js` (`onKeyDown`, `onMessage`, add `relock`)
- Modify: `background.js` (`selection_pick` handler guard)

**Step 1: Implement the background guard change.** In the `selection_pick` handler (background.js:2900), extend the reposition predicate from region-only to also allow element→element re-picks in a locked session:

```js
    const sameKindReposition = message.reposition === true && session?.phase === "locked" && session.scope === scope
      && !session.saving
      && ((session.element.tag === "region" && message.element?.tag === "region")
        || (session.element.tag !== "region" && session.element.tag !== "viewport"
          && message.element?.tag !== "region" && message.element?.tag !== "viewport"));
    const reposition = sameKindReposition;
```

(Reproduce the existing variable name/structure; do not change the capture/`broadcastPanelChanged` body.)

**Step 2: Implement the page side.** In `injected/selection.js`:

- Module-level (inside the IIFE) `selectionStack = []`, reset in `reset()` and `exit()`.
- `lock(element, node)`: when `node` is a fresh element pick (not a re-entry), clear `selectionStack`. Distinguish: add an optional third parameter `options = {}`; internal relocks pass `{ keepStack: true }`. Public lock calls (from click at 1156 and Enter at 1348) do not pass it.
- New `relock()`:

```js
  function relock(direction) {
    if (!pickedElement)
      return false;
    const next = direction === "grow"
      ? growSelection(pickedElement, selectionStack)
      : shrinkSelection(selectionStack);
    if (!next)
      return false;
    const previousPosition = composerPosition;
    lock(describeElement(next), next, { keepStack: true });
    composerPosition = previousPosition;
    placeComposer();
    return true;
  }
```

(`lock` resets `composerPosition` and refocuses the comment — preserving the drag position avoids the composer jumping; refocus is acceptable since lock already focuses the comment. Verify `lock`'s `trackPick(requestPick(element))` — with `reposition` defaulting false, the panel flow must pass reposition: add an options flag `reposition` on lock, passed through to `requestPick(element, options.reposition === true)`; relock passes `reposition: true`. Adapt the signature as needed; keep public calls unchanged.)

- `onKeyDown`: while `lockedRect` and the key is `ArrowUp`/`ArrowDown` (and not composing, not `event.altKey/metaKey/ctrlKey/shiftKey`), `preventDefault` + `stopImmediatePropagation` + `relock(key === "ArrowUp" ? "grow" : "shrink")`. Place BEFORE the existing `lockedRect` early-return at 1339 (that line currently returns for any key while locked).
- `onMessage` gains:

```js
    if (message.type === "opc_selection_grow" || message.type === "opc_selection_shrink") {
      const ok = relock(message.type === "opc_selection_grow" ? "grow" : "shrink");
      sendResponse({ ok });
      return;
    }
```

- `reset()` and `exit()` clear `selectionStack.length = 0`.

**Step 3: Run** all checks.

**Step 4: Commit** `feat: arrow keys and commands grow or shrink the panel pick`

---

### Task 4: Composer controls + `selection_navigate` message

**Files:**
- Modify: `background.js` (`MESSAGE_TYPE` + handler for `selection_navigate`)
- Modify: `sidepanel.js` (Selection details controls)
- Modify: `sidepanel-dev.js` (stub)
- Test: existing suites must stay green

**Step 1: Background.** Add `SELECTION_NAVIGATE: "selection_navigate"` to `MESSAGE_TYPE`. Handler (in `runMessageAction`, near `panel_reselect_element`):

```js
  if (message.type === "selection_navigate") {
    if (!tab.id)
      throw new Error("No active tab found");
    const direction = message.direction === "grow" ? "grow" : "shrink";
    const delivered = await sendSelectionCommand(tab.id, direction === "grow" ? "opc_selection_grow" : "opc_selection_shrink");
    if (!delivered)
      throw new Error("Selection is not active on the page.");
    return { ok: true };
  }
```

**Step 2: Side panel.** In the Selection details block (`selectionNode`, sidepanel.js ≈908-930): when `info.selector` exists (element pick — region/viewport have none), render a small control row with two buttons:

- `h("button", { className: "btn small ghost", text: "Grow", attrs: { type: "button", "aria-label": "Grow selection to parent element" }, disabled: state.pending, on: { click: () => navigateSelection("grow") } })`
- Same for `Shrink` (`"Shrink selection back"`).
- `navigateSelection(direction)`: `sendPanelMessage({ type: "selection_navigate", direction })`, catch → `toast("error", error.message)`. After success the panel re-renders from `broadcastPanelChanged` (driven by the repositioned `selection_pick`) — no manual state poke.
- Style: reuse existing `btn small ghost` pattern; visible focus ring comes from the shared button styles. No new CSS beyond what exists unless a row wrapper is needed (prefer existing classes; only add CSS if the buttons need a container, using tokens only).

**Step 3: Dev stub.** `sidepanel-dev.js`: add a no-op stub responding ok to `selection_navigate` so the preview keeps working (mirror how other panel messages are stubbed).

**Step 4: Run** all checks + preview smoke test (`python3 -m http.server 4180`, open `sidepanel.html?activity=working`).

**Step 5: Commit** `feat: grow and shrink controls in the selection details`

---

### Task 5: Queued-entry re-crop (`update_queue_element`)

**Files:**
- Modify: `background.js` (`MESSAGE_TYPE`, `update_queue_element` handler, `normalizeEntry` stack persistence)
- Modify: `injected/dom.js` or a serialized function in `background.js` (page-side describe helper)
- Modify: `sidepanel.js` (expanded to-do row controls)
- Modify: `sidepanel-dev.js` (stub)
- Test: `scripts/verify-send-loss-proof.mjs`

**Step 1: Failing tests** (follow existing case style; the vm sandbox can run `runMessageAction` directly as case 30 does; for the executeScript step, stub `chrome.scripting.executeScript` in the harness — it currently returns `[]`):

- Case A (happy): queue an entry with `element.selector` matching a stubbed "page" (the executeScript stub returns a described parent element payload for direction "grow"), assert: entry's `element` replaced (tag/selector/rect from the payload), `elementStack` gained the old element, screenshot bytes overwritten at the SAME queued key (`["scope","queued",entryId]` dataUrl changed), comment untouched, history untouched.
- Case B (shrink): entry with a pre-seeded `elementStack` of one element → shrink restores it, stack empties.
- Case C (element gone): executeScript stub returns `{ found: false }` → message throws the not-found error; entry + bytes untouched; `elementStack` untouched.
- Case D (URL mismatch): entry `page.url` differs from the message's tab URL → same untouched outcome.
- Case E (boundary): grow payload reports no parent (`found: false` with reason boundary) → no-op success `{ ok: true, moved: false }`, entry untouched.

**Step 2: Implement.**

- `normalizeEntry`: persist `elementStack`: `Array.isArray(entry.elementStack) ? entry.elementStack.filter((item) => item && typeof item === "object") : []`.
- `MESSAGE_TYPE`: `UPDATE_QUEUE_ELEMENT: "update_queue_element"`.
- Handler (near `update_queue`, ≈2685): validate `tab.id`, `message.id`, `direction` ("grow"|"shrink"); look up scope + entry via `annotationQueues.list(scope)`; compare `entry.page?.url` origin against `tab.url` origin (use `toOriginPattern` or a plain `new URL` origin compare) → mismatch throws `Original element is gone from the page`.
- Compute the target element info WITHOUT the page for direction==="shrink": pop `elementStack` → that info IS the new element (no page round-trip needed for metadata, but the screenshot still needs re-capture at the restored rect). For direction==="grow": executeScript in the tab (ISOLATED world, serialized func, self-contained):

```js
    func: (selector) => {
      const el = document.querySelector(selector);
      if (!el)
        return { found: false };
      const parent = el.parentElement;
      if (!parent || parent === document.documentElement)
        return { found: false, boundary: true };
      ... build info: tag, selector (reuse the same buildSelector algorithm inline), domPath, role, text, ariaLabel, id, className, rect ...
      return { found: true, element: info };
    },
    args: [entry.element.selector]
```

(The describe logic duplicates `describeElement` — accepted, consistent with the picker scripts; keep it minimal: tag, selector, domPath, role, text, ariaLabel, id, className, rect.)
- Boundary (`found: false, boundary: true`) → return `{ ok: true, moved: false }`.
- Capture + crop: `const shot = await captureVisibleTabWithTimeout(tab.windowId); const dataUrl = await cropScreenshot(tab.id, shot, info.rect, entry.viewport) || shot;`
- Write order: `await doneReplayStore.saveQueued(scope, entry.id, dataUrl)` FIRST, then replace the entry's element + stack. The queue store needs a new method (extend, do not refactor):

```js
    async replaceElement(tabId, id, patch) {
      ...find entry; entry.element = patch.element; entry.elementStack = patch.elementStack; await save(); return true;
    },
```

On `save()` failure, mirror `add()`'s rollback (restore prior element/stack, rethrow). Bytes were already overwritten — an overwrite failure leaves the old bytes intact (put is atomic per row), which is the correct degradation.
- Return `{ ok: true, moved: true, element: <new info>, previewUrl: dataUrl }`.
- `selectionSessions`-independent: works whether or not a pick session is active.

**Step 3: Side panel.** Expanded to-do row (find the queue row rendering; rows currently support comment editing): add the same Grow/Shrink pair, visible only for entries with `hasScreenshot`-style element info (`entry.element?.selector`), wired to `sendPanelMessage({ type: "update_queue_element", id, direction })`; on success update the row's cached preview + details from the response; on throw, `toast("error", ...)`. Keep controls behind the existing progressive-disclosure pattern (visible only when the row is expanded).

**Step 4: Dev stub** for `update_queue_element` in `sidepanel-dev.js` (echo a moved response).

**Step 5: Run** all checks.

**Step 6: Commit** `feat: re-crop queued annotations to a parent or earlier element`

---

### Task 6: Docs, version, memory

**Files:**
- Modify: `manifest.json` — `version`/`version_name` `1.12.0` → `1.13.0` (minor feature bump)
- Modify: `README.md` — document the feature under the picking section: `↑`/`↓` grow/shrink while a target is locked; Grow/Shrink in Selection details; queued entries can be re-cropped to a parent or earlier element
- Modify: `MEMORY.md` — append the design decisions (stack semantics, reposition reuse, elementStack persistence, selector re-locate)
- Run the full check suite.

**Commit** `feat: hierarchy selection for picked elements (1.13.0)`

---

## Completion checklist

- [ ] All four verify scripts pass
- [ ] `node --check` clean on all JS files
- [ ] No comments added to code files
- [ ] Grow stops at `documentElement`; shrink stops at the clicked element (both proven by tests)
- [ ] Queued re-crop never corrupts an entry (bytes-first, rollback on metadata failure)
- [ ] `selection_pick` reposition guard still admits region re-drag exactly as before
- [ ] Dev preview still works (`sidepanel.html` with stubs)
- [ ] README + MEMORY.md updated, version bumped

---

## Final review addenda

- To-do rows have no expand/collapse mechanism, so the queued re-crop
  controls render on every element-pick row rather than only when the row is
  expanded. Intended deviation from the "visible only when expanded" wording.
- The origin guard treats two `null` origins (non-http(s) URLs) as a match
  only when the raw URL strings are identical; otherwise the re-crop is
  rejected, so `file://`/`chrome://` navigations cannot pass a vacuous
  `null !== null` comparison.
- `recropQueueElement` re-verifies `tab.active` and the page origin after
  capture and before any write, mirroring `captureSelection`'s post-capture
  check, and fails the message when `replaceElement` reports the entry was
  removed mid-flight (an overwritten byte row is an orphan until the startup
  sweep, which is the designed backstop).
