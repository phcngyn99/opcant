# Add target mode implementation

Historical plan. [Design record](../specs/2026-11-23-add-target-mode-design.md).

- Persist `targetMode` in queued entries and summaries. Default older notes to Main.
- Expose the mode menu beside Add and show the selected target in queue cards
  and preview fixtures.
- Resolve Sub on Send. Keep the parent claim and track the child for activity.
  Preserve notes if target setup or delivery fails. Never reroute Sub to Main.
- The original plan included Fork. The current UI offers Main and Sub.
  Each target now receives one annotation at a time.
- Verify mode normalization, target separation, partial delivery, and retry
  with `scripts/verify-send-loss-proof.mjs`.
