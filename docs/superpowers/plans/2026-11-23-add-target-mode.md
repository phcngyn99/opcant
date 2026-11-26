# Add Target Mode (Main / Fork / Subagent) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let each on-page Add choose Main, Fork, or Subagent; create one shared fork and one shared subagent per Send; never silently post non-Main items to Main.

**Architecture:** Store `targetMode` on each queue entry at Add. At Send, partition the queue, call new plugin HTTP endpoints to ensure one fork and one subagent under the claimed main session, then deliver annotations to the resolved session ids. UI is a split Add control in `injected/selection.js` plus a queue badge in the panel.

**Tech Stack:** Chrome MV3 extension (vanilla JS), OpenCode plugin `plugin/v2/index.js` (Node HTTP on 39240–39260), existing `annotationQueues` store, `scripts/verify-send-loss-proof.mjs`.

**Spec:** `docs/superpowers/specs/2026-11-23-add-target-mode-design.md`

## Global Constraints

- No React, no bundler, no remote assets/fonts.
- Panel styles: Astryx tokens only; no new hex in `sidepanel.html`.
- Concise copy: `Add`, `Main`, `Fork`, `Sub`.
- Send-loss proofs must stay green; failed partitions keep their queue items.
- No silent fallback of fork/sub → main.
- Subagents stay hidden from picker (`parentID` filter remains).
- Version bump to **1.8.0** on shippable feature merge.
- Work in a linked worktree on a non-protected branch; merge to `develop` only.
- Restart OpenCode after plugin changes; reload extension after browser changes.

## File map

| File | Responsibility |
|---|---|
| `plugin/v2/index.js` | Ensure fork/sub sessions; accept target session on annotate; list still filters children |
| `background.js` | Persist `targetMode`; Send partitions + ensure endpoints; pass target session id on deliver |
| `injected/selection.js` | Add split control + send `targetMode` on submit |
| `sidepanel.js` / `sidepanel.html` | Queue row mode badge |
| `sidepanel-dev.js` | Fake queue entries include `targetMode` for preview |
| `scripts/verify-send-loss-proof.mjs` | Mixed-mode + create-fail cases |
| `README.md` / `docs/install-guide.md` / `MEMORY.md` | User-facing + agent memory |
| `manifest.json` | `1.8.0` |

---

### Task 1: Queue field + summary + legacy default

**Files:**
- Modify: `background.js` (`toQueueSummary`, queue `add` sites ~1393 and ~2520, any normalize helpers ~1668)
- Test: `scripts/verify-send-loss-proof.mjs` (new small cases or extend seed helper)

**Interfaces:**
- Produces: queue entry field `targetMode: "main" | "fork" | "subagent"` (default `"main"`)
- Produces: `toQueueSummary` includes `targetMode`
- Consumes: existing `annotationQueues.add/update/list`

- [ ] **Step 1: Write failing proof helper expectation**

In `scripts/verify-send-loss-proof.mjs`, extend `seed` (or add) so an entry can pass `targetMode`, and assert `list` summaries expose it. Add:

```js
// after existing seed usage in a new PASS block or inside an early probe
const id = await seed(tab, { comment: "fork me", targetMode: "fork" });
const row = annotationQueues.list(scopeOf(tab)).find((e) => e.id === id);
assert.equal(row.targetMode, "fork");
// legacy
const id2 = await seed(tab, { comment: "legacy" }); // no targetMode
assert.equal(normalizeTargetMode(annotationQueues.list(scopeOf(tab)).find((e) => e.id === id2)?.targetMode), "main");
```

Export or duplicate a one-liner normalizer the proof can call if it lives on the sandbox — prefer implementing `normalizeTargetMode` on `background.js` and reading it from the vm sandbox like other helpers if already patterned; else assert via `toQueueSummary` after wiring.

- [ ] **Step 2: Run proof — expect fail or skip until wired**

```bash
node scripts/verify-send-loss-proof.mjs
```

- [ ] **Step 3: Implement minimal queue wiring**

```js
function normalizeTargetMode(value) {
  return value === "fork" || value === "subagent" ? value : "main";
}
```

- On every `annotationQueues.add(...)`, set `targetMode: normalizeTargetMode(message.targetMode)` (or picked payload).
- `toQueueSummary`: add `targetMode: normalizeTargetMode(entry.targetMode)`.
- `update` path: do not clear `targetMode` when only comment changes.
- History `recordAttempt` payloads: include `targetMode` when present (optional but do it if the record builder is one place).

- [ ] **Step 4: Re-run proofs — all prior PASS; new field asserts green**

```bash
node scripts/verify-send-loss-proof.mjs
node --check background.js
```

- [ ] **Step 5: Commit**

```bash
git add background.js scripts/verify-send-loss-proof.mjs
git commit -m "feat(queue): store targetMode on annotations"
```

---

### Task 2: Plugin ensure-fork / ensure-subagent + annotate target

**Files:**
- Modify: `plugin/v2/index.js`
- Manual/API check against live OpenCode: `ctx.session` methods

**Interfaces:**
- Produces: `POST /session/ensure-target` body `{ parentSessionId, mode: "fork"|"subagent" }` → `{ ok, sessionId, mode, title? }`
- Produces: annotate path accepts explicit `sessionId` only if live (already) — keep claim check for tab
- Consumes: `ctx.session.get/create/fork/remove/prompt` as available

- [ ] **Step 1: Probe OpenCode session APIs on this machine**

```bash
# From a short node snippet inside plugin context is hard; instead read SDK/types if present
rg -n "session\.(create|fork|update)|parentID" node_modules 2>/dev/null | head
# or inspect ctx shape via temporary log in setup (remove after)
```

Document findings in the commit message body: which methods exist.

- [ ] **Step 2: Add failing contract comment + unit-ish handler test if none** — plugin has no jest; add a tiny pure helper test file only if you extract pure functions. Prefer extract:

```js
// pure helpers in plugin/v2/index.js or plugin/v2/target-mode.js
export function assertEnsureTargetBody(body) { /* throws */ }
```

If no test runner for plugin, skip automated fail and use manual curl after server boot.

- [ ] **Step 3: Implement `ensureTargetSession(parentSessionId, mode)`**

Behavior:

1. `refreshSession(parent)` — must exist and not be a child.
2. `mode === "fork"`: create full session in same directory; title like `Anno Pro Max fork · <short parent>`; if fork-with-transcript API exists use it; else create empty + caller posts annotations.
3. `mode === "subagent"`: create child with `parentID = parent`; title like `Anno Pro Max sub · <short parent>`.
4. `remember` new session only if it should appear in picker (fork yes, subagent no — subagent has parentID so existing remember() already skips children… **verify** `remember` skips `parentID`; do not force-add children into `sessions` map used by `/sessions`).
5. Return `{ sessionId }`.

HTTP:

```js
if (req.method === "POST" && url.pathname === "/session/ensure-target") {
  const body = await readJson(req)
  // validate parentSessionId, mode
  const sessionId = await ensureTargetSession(body.parentSessionId, body.mode)
  return sendJson(res, 200, { ok: true, sessionId, mode: body.mode }, origin)
}
```

Errors: 404 parent missing/closed; 501 API missing — message must say which mode failed.

- [ ] **Step 4: Manual curl against running OpenCode**

```bash
# replace ids
curl -sS -X POST http://127.0.0.1:39240/session/ensure-target \
  -H 'content-type: application/json' \
  -H 'origin: chrome-extension://local' \
  -d '{"parentSessionId":"ses_…","mode":"fork"}'
```

Restart OpenCode first so plugin reloads.

- [ ] **Step 5: Commit**

```bash
git add plugin/v2/index.js
git commit -m "feat(plugin): ensure fork/subagent target sessions"
```

---

### Task 3: Send partitioning + delivery to targets

**Files:**
- Modify: `background.js` (`sendQueuedAnnotations` ~2007+)
- Modify: `scripts/verify-send-loss-proof.mjs`

**Interfaces:**
- Consumes: `POST ${baseUrl}/session/ensure-target`
- Consumes: existing annotate `POST /annotation` with session id
- Produces: partial success by partition

- [ ] **Step 1: Write failing proofs**

Add cases:

1. **Mixed queue:** 1 main + 1 fork. Stub/mock ensure-target if proofs use real fetch — today proofs mock OpenCode via sandbox. Extend sandbox HTTP mock (find how annotation POST is mocked in the proof harness) to:
   - fail `ensure-target` fork → fork item remains, main can complete.
2. **Sub fail:** sub ensure throws → sub remains, not delivered as main.
3. **Happy shared:** 2 fork items → single ensure-target fork call, both delivered to returned id.

Read top of `verify-send-loss-proof.mjs` for mock server patterns before writing.

- [ ] **Step 2: Run — fail**

```bash
node scripts/verify-send-loss-proof.mjs
```

- [ ] **Step 3: Implement `sendQueuedAnnotations` partition**

Pseudo:

```js
const entries = annotationQueues.list(scope);
const groups = {
  main: entries.filter((e) => normalizeTargetMode(e.targetMode) === "main"),
  fork: entries.filter((e) => normalizeTargetMode(e.targetMode) === "fork"),
  subagent: entries.filter((e) => normalizeTargetMode(e.targetMode) === "subagent"),
};
let forkId = null, subId = null;
if (groups.fork.length) {
  try { forkId = (await postJson(claim.baseUrl, "/session/ensure-target", { parentSessionId: claim.sessionId, mode: "fork" })).sessionId; }
  catch (e) { /* mark fork group failed later */ }
}
// same for subagent
// deliver each group with resolved session id (main uses claim.sessionId)
```

Delivery helper must pass the target session id into `/annotation` body (`sessionId` field already supported in plugin).

Partial: record attempt with per-group counts; remove only confirmed-sent ids.

- [ ] **Step 4: Proofs green**

```bash
node scripts/verify-send-loss-proof.mjs
node --check background.js
```

- [ ] **Step 5: Commit**

```bash
git add background.js scripts/verify-send-loss-proof.mjs
git commit -m "feat(send): route queue by targetMode with shared fork/sub"
```

---

### Task 4: On-page Add split control

**Files:**
- Modify: `injected/selection.js` (composer markup ~216–225, `save` ~560+)

**Interfaces:**
- Produces: `panel_submit_annotation` message includes `targetMode`
- Consumes: Task 1 queue field

- [ ] **Step 1: Markup + styles for split control**

Keep existing Astryx-ish injected CSS pattern. Structure sketch:

```html
<div class="add-split">
  <button type="submit" ...><span>Add</span> <kbd>↵</kbd></button>
  <label class="add-target-wrap">
    <span class="sr-only">Annotation target</span>
    <select class="add-target" aria-label="Annotation target">
      <option value="main" selected>Main</option>
      <option value="fork">Fork</option>
      <option value="subagent">Sub</option>
    </select>
  </label>
</div>
```

Default select value `main`. Reset to `main` when selection mode starts / re-enter.

- [ ] **Step 2: Wire `save()`**

```js
const targetMode = ui.querySelector(".add-target")?.value || "main";
await runtimeSend({ type: "panel_submit_annotation", comment: comment.value, targetMode });
```

Also pass `targetMode` on any parallel submit path (keyboard Enter → same `save`).

- [ ] **Step 3: Manual check in browser**

Reload extension, hard-refresh tab, Pick → confirm dropdown, Add with Fork → panel queue shows badge once Task 5 lands (or inspect storage via proof temporarily).

- [ ] **Step 4: `node --check injected/selection.js` + commit**

```bash
node --check injected/selection.js
git add injected/selection.js
git commit -m "feat(pick): Add target dropdown Main/Fork/Sub"
```

---

### Task 5: Panel queue badge + dev preview

**Files:**
- Modify: `sidepanel.js` (queue row builder)
- Modify: `sidepanel.html` (badge CSS with tokens)
- Modify: `sidepanel-dev.js` (sample entries)

**Interfaces:**
- Consumes: `toQueueSummary().targetMode`

- [ ] **Step 1: Badge in queue row**

Short label map: main → `Main`, fork → `Fork`, subagent → `Sub`.  
Place near tag/meta, not louder than comment. No click handler (v1).

- [ ] **Step 2: CSS**

Use `--color-*`, `--radius-*`, `--font-*`. No hex.

- [ ] **Step 3: Dev fixture**

```js
{ id: "…", comment: "fork sample", targetMode: "fork", … }
```

Preview: `python3 -m http.server 4180` → connected mock if available.

- [ ] **Step 4: Check + commit**

```bash
node --check sidepanel.js sidepanel-dev.js
git add sidepanel.js sidepanel.html sidepanel-dev.js
git commit -m "feat(panel): queue targetMode badge"
```

---

### Task 6: Docs, MEMORY, version 1.8.0

**Files:**
- Modify: `README.md`, `docs/install-guide.md`, `MEMORY.md`, `manifest.json`
- Optionally: short pointer in AGENTS.md under behaviour

- [ ] **Step 1: Docs**

README “Annotate a page”: mention Add target dropdown and Send-time fork/sub.  
Install guide menus: same, one bullet.  
MEMORY append 1.8.0 note + pointer to spec/plan.

- [ ] **Step 2: Version**

```json
"version": "1.8.0",
"version_name": "1.8.0"
```

- [ ] **Step 3: Full gate**

```bash
for file in background.js sidepanel.js sidepanel-picker.js sidepanel-dev.js injected/*.js plugin/v2/index.js; do
  node --check "$file" || exit 1
done
node scripts/verify-send-loss-proof.mjs
```

- [ ] **Step 4: Commit**

```bash
git add README.md docs/install-guide.md MEMORY.md manifest.json AGENTS.md
git commit -m "docs: Add target mode; bump to 1.8.0"
```

---

### Task 7: Merge hygiene

- [ ] **Step 1: Merge feature branch into develop with `--no-ff`** (human or agent on develop merge-only policy)
- [ ] **Step 2: Restart OpenCode + reload extension 1.8.0**
- [ ] **Step 3: Manual acceptance from spec checklist**
- [ ] **Step 4: Remove feature worktree/branch via user script if DCG blocks agent**

---

## Execution order

1 → 2 → 3 → 4 → 5 → 6 → 7  

Tasks 4–5 can parallel after 1; Task 3 needs Task 2.

## Out of scope reminders

- In-row mode edit after queue
- Sticky header mode
- One session per item
- Showing subagents in picker
- Claude Code bridge path

## Done when

Spec acceptance checklist all checked; proofs PASS; version 1.8.0 loaded; one manual Send with Main+Fork+Sub produces one fork chat, one sub child, main kept for Main items.
