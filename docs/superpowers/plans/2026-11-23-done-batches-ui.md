# Done and resend implementation

Historical plan. [Design record](../specs/2026-11-23-done-batches-ui-design.md).

- Persist target baselines and execution IDs with each send record. Reconcile
  completion across targets and store replay bytes in IndexedDB.
- Add Done counts, completion cards, prompt editing, and Resend with original
  images. Preserve the original note and record new sends separately.
- Keep unsent notes and retry available after failures. Prune replay bytes when
  their history is cleared.
- Verify reconciliation and replay with `scripts/verify-done-replay.mjs` and
  panel rendering with `scripts/verify-done-ui.mjs`.
