# Add target mode — Main / Fork / Subagent

Date: 2026-11-23  
Status: approved  
Product: Anno Pro Max (opcant)
Baseline: v1.7.12

## Problem

Every annotation currently goes only to the connected OpenCode main session.
Users need a way, at **Add** time, to choose:

- **Main** — connected session (today’s behavior)
- **Fork** — a full sibling session (full chat)
- **Subagent** — a child session under the connected main

without creating empty chats while they still edit or clear the queue.

## Goals

1. On-page **Add** is a split control: primary Add + mode dropdown.
2. Default mode is **Main**.
3. Mode is stored on each queue item and shown as a badge in the panel queue.
4. **Fork** and **Subagent** sessions are created at **Send** time, not at Add.
5. One Send batches by mode: at most one shared fork and one shared subagent for that Send.
6. Closed / missing main sessions cannot be claimed or used as Main/Fork/Sub parents (keep 1.7.12 rules).
7. Send-loss guarantees stay: failed items remain queued and retryable.

## Non-goals (v1)

- Sticky mode on the panel header
- One new session per queue item
- Listing subagents in the chat picker
- Launching OpenCode itself
- Changing Claude Code bridge behavior (Anno Pro Max → OpenCode plugin path only)
- Editing mode after the item is queued (v1: mode fixed at Add; remove + re-Add to change)

## Decisions (locked)

| Decision | Choice |
|---|---|
| Where mode is chosen | On each **Add** (on-page composer) |
| Semantics | Fork = new full session; Subagent = child of connected main |
| When sessions are created | **Send** time |
| Multiple Fork/Sub items in one Send | **One shared target per mode** |

## UX

### On-page composer (`injected/selection.js`)

- Replace single **Add** with a split control:
  - Primary button: **Add** (queues with the currently selected mode)
  - Adjacent dropdown (or segmented menu): **Main** | **Fork** | **Subagent**
- Default selection: **Main**
- Last-used mode for this pick session may be remembered in memory only while the pick UI is open; reset to Main when selection mode starts (v1).
- Accessibility: dropdown has a name (`Annotation target`), keyboard operable, focus ring per AGENTS rules.
- Labels on options (short):
  - Main — connected chat
  - Fork — new full chat at send
  - Subagent — child of main at send

### Queue list (panel)

- Each queue row shows a small mode badge: `Main` / `Fork` / `Sub`.
- Badge is informational only in v1 (no in-row mode editor).
- Empty queue / send disabled behavior unchanged.

### Send

- **Send** still one button.
- Progress/error messaging may mention target groups if useful (`Sent 2 to main, 1 to fork…`) but keep copy short.
- No separate “fork now” or “spawn subagent” button outside Add/Send.

### Picker

- Unchanged: click row connects main session only.
- After Send creates a **Fork**, that session may appear in the picker on next refresh (full session, no `parentID`).
- **Subagents** stay filtered out of `/sessions` (existing `parentID` filter).

## Data model

### Queue entry (extension)

Add field:

```ts
targetMode: "main" | "fork" | "subagent"  // default "main" for legacy entries
```

- Persisted with the rest of the queue (session-scoped storage).
- Legacy entries without the field treat as `"main"`.
- `panel_submit_annotation` / selection submit must accept and store `targetMode`.
- History / sent records may store `targetMode` and resolved `targetSessionId` for display (optional v1, recommended).

### Plugin

- Existing annotate path posts to a concrete `sessionId`.
- New capability on annotate/send path:
  - ensure **fork** session for `(parentSessionId, sendBatchId)` when any fork items exist
  - ensure **subagent** session for `(parentSessionId, sendBatchId)` when any sub items exist
- Resolved ids returned to the extension for logging/history.

Exact OpenCode APIs to use (implementation must verify against installed OpenCode version):

| Need | Expected direction |
|---|---|
| Fork full session | session create/fork from parent with full context if API exists; otherwise create session + best-effort context note |
| Subagent | create child session with `parentID = main`; if only generic create exists, set parent linkage per SDK |
| Prompt | existing `ctx.session.prompt({ sessionID, text, files, delivery: "queue" })` |

If fork or subagent **cannot** be created:

- Do **not** silently fall back to Main.
- Fail that group with a clear error; keep those queue items; Main group may still succeed (partial send, same as today).

## Send algorithm

Given connected claim `mainSessionId` + `baseUrl` and queue `items`:

1. Validate claim still live (existing monitor / claim refresh). If main closed → fail whole send with clear error (no new targets).
2. Partition items:
   - `mainItems`, `forkItems`, `subItems` by `targetMode` (missing → main).
3. `targets = { main: mainSessionId, fork: null, sub: null }`
4. If `forkItems.length`:
   - create one fork from main → `targets.fork`
   - on failure: mark forkItems failed, continue or stop? **Continue with Main/Sub if possible** (partial).
5. If `subItems.length`:
   - create one subagent under main → `targets.sub`
   - on failure: mark subItems failed; do not post them to main.
6. Post each partition to its target via existing annotation delivery (screenshot + prompt), preserving order within each partition.
7. Drain succeeded items; leave failed ones; write history with `targetMode` + resolved session id when available.
8. Broadcast panel state.

**Shared target scope:** one fork and one subagent **per Send invocation**, not per tab lifetime. A later Send creates new shared fork/sub again if those modes are present.

## Extension message surface

- `panel_submit_annotation`: body includes `targetMode`.
- Queue storage: include `targetMode` on add/update paths (update comment only does not clear mode).
- `send_queued_annotations`: uses stored modes; no extra client field required for v1.
- Optional later: `update_queue` allows changing `targetMode` (out of v1).

## UI tokens / constraints

- Astryx tokens only in panel CSS.
- No React, no remote fonts.
- On-page composer styles stay local to the injected UI (existing pattern).
- Concise labels: `Add`, `Main`, `Fork`, `Sub`.

## Testing / proof

- Extend send-loss proofs:
  - mixed queue Main+Fork: fork create throws → fork items remain, main items can complete.
  - subagent create throws → sub items remain, not posted to main.
  - legacy queue entry without `targetMode` behaves as main.
- Manual:
  - Add three notes (Main/Fork/Sub) → one Send → OpenCode shows main activity + one new full chat + one child (child may only be visible in OpenCode UI, not picker).
  - Clear queue before Send → no fork/sub created.
  - Closed main → cannot connect; Send fails cleanly.

## Rollout

1. Plugin APIs (create fork/sub + annotate by id) behind existing HTTP server.
2. Extension queue field + submit wiring.
3. On-page Add dropdown.
4. Panel badge.
5. Proofs + docs (README / install short note).
6. Version bump (likely **1.8.0** — user-visible feature).

## Open implementation risks

1. OpenCode SDK may not expose a true “fork with full transcript” — document degradation: new session with annotation + parent reference text only.
2. Subagent lifecycle/permissions may differ from main (permission replies still bound to claim/main — keep permissions on main claim path unless SDK requires child).
3. Multi-instance OpenCode: fork/sub must be created on the **same** `baseUrl` as the claim.

## Acceptance checklist

- [ ] Add dropdown defaults to Main
- [ ] Queue badge shows mode
- [ ] No fork/sub session exists after Add alone
- [ ] One Send with 2 Fork + 2 Sub + 1 Main → 1 fork session, 1 sub session, main receives 1 item, fork 2, sub 2
- [ ] Failed fork create does not delete fork items or post them to main
- [ ] Subagents do not appear in Connect-to-a-chat list
- [ ] Proofs green
- [ ] Docs mention Add target modes
