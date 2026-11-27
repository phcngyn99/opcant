# Done and resend design

Historical decision from November 23, 2026.

Track completion using OpenCode execution IDs and target baselines. A send
record moves to Done once its targets confirm completion. Persist compact
history metadata separately from screenshot and attachment bytes.

Keep replay bytes in extension IndexedDB. This avoids plugin replay endpoints
and preserves the exact original image. Editing and resending creates new work
while keeping the completed record. Partial deliveries keep a retryable error
and retain unsent entries. Pruning history removes its replay data.

The composer retains its Main/Sub selector and aligned Add control. See the
[implementation record](../plans/2026-11-23-done-batches-ui.md) and
[current usage](../../install-guide.md).
