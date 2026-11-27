# Durable annotation storage

Historical implementation notes. See [current usage](../install-guide.md).

- Move claims, queue metadata, send history, and in-flight markers from session
  storage to `chrome.storage.local`, preserving legacy data on upgrade.
- Store image bytes in IndexedDB under `[scope, "queued", entryId]`. Write bytes
  before adding metadata and remove orphan bytes on enqueue failure or startup.
  Autosave updates metadata without rewriting images.
- Hydrate captures for previews and delivery. An unavailable image blocks the
  affected item, which stays retryable. Delivery and removal delete queue bytes.
  Done replay preserves its own copy until the history record is cleared or pruned.
- Purge claims, queue, history, in-flight markers, and images only after a
  definitive dead-session response. A network error leaves local work intact.
- Verify restart recovery, byte retention, cleanup, partial delivery, and retry
  with `scripts/verify-send-loss-proof.mjs` and `scripts/verify-done-replay.mjs`.
