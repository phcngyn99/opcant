# Hierarchy selection

Historical implementation notes. The active controls are in the Pick composer.

- Grow to the parent and retain the previous element on a stack. Shrink returns
  to the prior child or selects the first child. Stop at document and leaf bounds.
- Recalculate selector, DOM path, and bounds on each step. Reuse the locked
  selection session without resetting the prompt or moving its composer.
- Re-crop queued selections through `update_queue_element`. Reject area picks,
  stale selectors, tab changes, and origin changes. Check tab and origin before
  and after capture, write image bytes first, and preserve the queue on failure.
- Use `scripts/verify-selection-hierarchy.mjs` for selectors and navigation and
  `scripts/verify-send-loss-proof.mjs` for re-crop loss protection.
