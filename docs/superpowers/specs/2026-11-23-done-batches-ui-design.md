# Done Batches UI Design

## Intent

Fix the on-page Add mode badge and composer alignment. Add a **Done** section for sent batches whose OpenCode work has completed. Let users edit a completed batch prompt and resend it with its original screenshots.

## Goals

- Anchor the Main/Sub badge at the start of the second “d” in **Add**.
- Keep the Add control within its fixed width and align the note composer actions.
- Track completion per sent batch and persist it across panel and worker restarts.
- Move a batch to Done only after every target reports a completed execution ID newer than its saved baseline.
- Let users edit prompts in Done and resend the same screenshots with updated prompts.
- Keep retry behavior for failed and partially sent batches.

## Non-goals

- Change annotation capture, target selection, or Main/Sub routing.
- Add new plugin endpoints or change annotation delivery.
- Resend only prompt text without its original screenshot.

## Constraints

- Preserve the Manifest V3, no-build extension architecture and existing Astryx styles.
- Keep current send-loss behavior: failed entries remain queued and can be retried.
- Keep send history compact; persist screenshot replay data separately in IndexedDB.
- Bound retained history and replay data using the existing per-tab history limit.

## Approaches

1. **Extension IndexedDB (selected):** store screenshot replay data separately from compact history, associate each successful batch with its Main/Sub target sessions, and persist completion when tracked activities reach terminal states. Add execution IDs to the existing `/activity` response so polling can identify fast completed runs without a new endpoint.
2. **Plugin file replay endpoints:** retain plugin file references and add endpoints to read and resend them. This avoids storing screenshot bytes in extension storage, but changes the plugin API and adds more cross-component failure paths.
3. **Mirror latest activity in the UI:** derive Done from the latest session activity. This is smaller, but cannot preserve per-batch completion or reliably classify older work.

## Decisions

- Done tracks each sent batch, not just the chat’s latest activity.
- Editing and resending a Done batch includes its original screenshots.
- Store replay data in extension IndexedDB; add backward-compatible execution IDs to the existing `/activity` response.
- Move a batch to Done only after every target reports a newer execution ID and `done`. Failed or cancelled executions remain out of Done.
- Execution IDs include a plugin-instance ID and increment on each execution start. This rejects stale completions and preserves fast completions between polls.
- Do not enqueue another extension batch while the target has an unfinished batch or OpenCode reports the target as busy. Keep new notes queued until the target is idle.
- Preserve prompts and screenshots on edit until the user explicitly resends or clears the record.

## Builder calls

- Use the existing **In progress** history records as the source of batch identity and prompt metadata.
- Add a **Done** section with the same row, expand, and clear patterns. A pencil action opens inline prompt editing; a full-width bottom action resends the edited batch.
- Reuse target resolution and annotation posting for resend, scoped to the selected annotation so unrelated queued notes stay untouched.
- Store per-batch target session ids and completion state with compact history metadata. Keep screenshot payloads in IndexedDB, keyed by attempt and entry id.
- Store each target's baseline plugin-instance ID and execution ID before delivery. Require a newer execution ID before accepting completion or latching failure.
- If a replay screenshot is unavailable, keep the record visible and disable resend with a clear status.

## Documentation and verification

Update README and install guide for the Done section. Run the project JavaScript syntax checks and send-loss proof, plus focused checks for batch completion, IndexedDB replay, resend, and composer layout. Bump the extension version before local integration.
