# Done Batches UI Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fix the Add composer layout and add a durable Done section where completed send batches can be edited and resent with their original screenshots.

**Architecture:** Keep send metadata in the existing queue/history store and store replay screenshots in extension IndexedDB. Attach Main/Sub session IDs and baseline execution IDs to each send batch, reconcile each target’s OpenCode activity into durable execution state, and move batches to Done only when each target's matching executions finish. Resend one selected annotation through existing target resolution and annotation posting without sending unrelated To do items.

**Tech Stack:** Chrome Manifest V3, vanilla JavaScript, IndexedDB, inline CSS in `sidepanel.html`, shadow-root composer styles in `injected/selection.js`, and the existing Node proof scripts.

**Spec:** `docs/superpowers/specs/2026-11-23-done-batches-ui-design.md`

## Global Constraints

- Keep the no-build, no-React, no-remote-assets Manifest V3 architecture.
- Use existing Astryx tokens in `sidepanel.html`; add no hex literals there.
- Keep `Add` fixed at `3.5rem`; anchor Main/Sub at the start of the second `d`.
- Preserve failed and partial queue entries and existing retry behavior.
- Track completion per send batch; Done requires every target session to finish an execution newer than the saved baseline.
- Resend the selected annotation with its original screenshot; do not send unrelated queued items.
- Bound completed history to the existing 20-record limit and delete replay data when history is cleared or pruned.
- Bump extension version from 1.8.12 to 1.8.13.
- Merge the completed feature branch into local `develop`; do not push.

## Review Focus

- One completed target must not mark a mixed Main/Sub batch Done while the other target still runs. Pin this in the completion reconciliation proof.
- A previous run completing after delivery must not mark a new batch Done before a newer execution ID appears.
- A fast run completing between polls must still be recognized by execution ID.
- A second send to an unresolved target or a target already busy in OpenCode must leave its notes queued.
- Failed or cancelled OpenCode activity must not enter Done. Pin both terminal cases in the reconciliation proof.
- A replay must use the edited prompt and original screenshot, without sending unrelated To do items. Pin this in the resend proof.
- Missing IndexedDB data must not create a blank or prompt-only resend. Pin this in the replay-store proof and disable the UI action.
- Clearing or pruning history must remove matching screenshots. Pin this in the persistence proof.

## File map

| File | Responsibility |
|---|---|
| `background.js` | IndexedDB replay store; send target IDs; reconcile per-batch activity; resend one saved annotation; clean replay data with history |
| `plugin/v2/index.js` | Add backward-compatible plugin-instance and execution IDs to the existing `/activity` response |
| `sidepanel.js` | Done section, per-annotation edit state, resend action, loading and error states |
| `sidepanel.html` | Done row and editor styles; full-width bottom resend action |
| `injected/selection.js` | Correct Add badge anchor and composer action alignment/width |
| `sidepanel-dev.js` | Preview fixture for completed batches and edit/resend states |
| `scripts/verify-send-loss-proof.mjs` | Preserve existing delivery loss proofs and add batch completion/resend cases |
| `scripts/verify-done-replay.mjs` | IndexedDB adapter persistence, pruning, and missing-image cases if proof isolation is clearer |
| `README.md`, `docs/install-guide.md` | Explain To do, In progress, Done, and prompt/screenshot resend |
| `manifest.json` | Bump `version` and `version_name` to 1.8.13 |
| `MEMORY.md` | Append design decision and shipped behavior |

---

### Task 1: Persist batch completion and replay data

**Files:**
- Modify: `background.js`
- Modify: `plugin/v2/index.js`
- Modify: `scripts/verify-send-loss-proof.mjs`
- Create: `scripts/verify-done-replay.mjs` only if the existing VM proof cannot cleanly cover IndexedDB lifecycle

**Interfaces:**
- Successful send history records include `targetSessionIds`, per-target task counts, delivery times, plugin-instance/execution baselines, per-target `executionStates`, and `completedAt` when all target executions report newer `done` IDs.
- IndexedDB stores screenshot bytes by session scope, attempt ID, and annotation ID; compact history stores replay keys only.
- New message `resend_done_annotation` accepts an attempt ID, annotation ID, and edited comment. It sends only that annotation and returns success/error.
- `panel_get_state` returns `history` (in-progress) and `done` records after reconciling each distinct target session’s activity.

- [x] **Step 1: Add failing proofs**

Cover a single target completing, a mixed Main/Sub batch where only one target completes, all targets completing, prior-run completion, fast completion between polls, failed and cancelled targets, plugin restart, unknown legacy send records, screenshot persistence/readback, screenshot cleanup on prune/clear, and resend of one selected annotation while an unrelated queue item remains untouched.

- [x] **Step 2: Run the focused proof and confirm the new cases fail**

```bash
node scripts/verify-send-loss-proof.mjs
node scripts/verify-done-replay.mjs
```

- [x] **Step 3: Implement compact history metadata and replay storage**

Persist screenshot payloads separately in IndexedDB. Keep each history record’s snapshots compact. Include the resolved Main/Sub session IDs on sent records. Preserve delivery status and queue recovery behavior for failed, partial, and interrupted sends.

- [x] **Step 4: Reconcile activity and implement selected resend**

Expose plugin-instance and execution IDs through existing `/activity` responses. Store each target's baseline and annotation count before delivery. Query activity for distinct target session IDs, persist `completedAt` only when each target's newer execution ID reaches its expected final count and reports `done`, and keep failed/cancelled work out of Done. Keep new notes queued while a target has an unresolved batch. Load the selected annotation and screenshot from IndexedDB for resend. Reuse target resolution and annotation posting while excluding unrelated queue entries.

- [x] **Step 5: Run the focused proofs and existing loss proof**

```bash
node scripts/verify-send-loss-proof.mjs
node scripts/verify-done-replay.mjs
node --check background.js
```

Expected: prior send-loss cases remain green; lifecycle, storage, cleanup, and selected-resend cases pass.

---

### Task 2: Add Done editing and fix composer layout

**Files:**
- Modify: `sidepanel.js`
- Modify: `sidepanel.html`
- Modify: `injected/selection.js`
- Modify: `sidepanel-dev.js`

- [x] **Step 1: Add preview fixtures and focused UI assertions**

Add a completed record with screenshot and prompt to the preview fixture. Pin section placement, accessible pencil and resend names, fixed Add width, and the badge anchor in the available DOM/layout check. Capture the composer at narrow width and compare both light and dark themes.

- [x] **Step 2: Run the focused UI check and confirm it fails**

Use the standalone preview at `http://127.0.0.1:4180/sidepanel.html` and the existing browser UI. Confirm the broken Add alignment and missing Done section before changes.

- [x] **Step 3: Implement Done rows and prompt editing**

Add a persistent **Done** section after **In progress**. Expand completed batches to show each screenshot and prompt. Add a pencil action per annotation. Editing replaces that prompt with a textarea; preserve it until resend succeeds or the user cancels. Show a full-width **Resend** action at the bottom while an annotation is being edited. Disable resend when its screenshot is unavailable and explain why.

- [x] **Step 4: Fix the on-page Add control**

Anchor the mode badge to the second `d` span’s start. Keep the Add face at `3.5rem`, prevent badge overlap with the label, and align the split control with the composer’s textarea and right edge. Preserve the existing viewport clamps and mode-menu behavior.

- [x] **Step 5: Re-run the focused UI check**

Check the connected panel at 340px and the on-page composer at the screenshot width, in light and dark themes. Confirm no wrap, clipped badge, width expansion, or shifted Add row. Verify keyboard edit/cancel/resend and accessible names.

---

### Task 3: Sync docs, version, and integrate locally

**Files:**
- Modify: `README.md`
- Modify: `docs/install-guide.md`
- Modify: `manifest.json`
- Append: `MEMORY.md`

- [x] **Step 1: Update user documentation**

Describe the Done section, per-annotation prompt editing, and screenshot-preserving resend. Keep existing Main/Sub and retry instructions accurate.

- [x] **Step 2: Bump version and append the decision log**

Set both manifest version fields to 1.8.13. Append a dated `MEMORY.md` entry for the Done lifecycle, IndexedDB replay, and the Add composer fix.

- [x] **Step 3: Run project checks**

```bash
for file in background.js sidepanel.js sidepanel-picker.js sidepanel-dev.js injected/*.js plugin/v2/index.js; do
  node --check "$file" || exit 1
done
node scripts/verify-send-loss-proof.mjs
node scripts/verify-done-replay.mjs
```

Review the diff and confirm no unrelated changes, no `sidepanel.html` hex colors, and version 1.8.13.

- [ ] **Step 4: Merge the feature branch into local `develop`**

Use a local merge commit after checks pass. Do not push. Confirm final branch, merge commit, and clean working tree.
