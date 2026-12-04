# Anno Pro Max architecture refactor report

## Assessment and result

The worker, panel, injected Pick flow, and OpenCode plugin began as large
runtime coordinators. Business decisions, persistence, UI construction, and
external APIs were mixed together. Worker tests manually preloaded scripts,
which hid production import-order failures. Storage, delivery, UI state, and
plugin routing had weak isolation.

The refactor separates those responsibilities behind plain factories and
preserves the no-build Manifest V3 design. It adds focused behavior contracts
and a static architecture guard. No files were moved or removed. Existing
entry points remain. The work is on `feature/anno-architecture-final`, based on
`ccd15f3`. The user authorized pushing this branch and merging it into `main`
after final verification; the final commit state is recorded in Git history.

## Before and after sizes

| File | Before | After | Main extraction |
|---|---:|---:|---|
| `background.js` | 2,838 | 709 | Domain, services, stores, handlers, lifecycle, injected UI client |
| `sidepanel.js` | 2,097 | 825 | State refresh and connected panel composition |
| `panel/queue-actions.js` | — | 166 | Send, clear, remove, retry, and copy workflows moved out of composition |
| `panel/linked-header-view.js` | — | 141 | Connected title, activity status, reload/back slots, and brain animation rate |
| `injected/selection/page-scroll-lock.js` | — | 55 | Pick scroll suppression and exact page style restoration |
| `sidepanel-picker.js` | 368 | 267 | Explicit picker factory; dependency plumbing now belongs to the picker composition |
| `panel/selection-view.js` | — | 69 | Selected element card and details view extracted from `sidepanel.js` |
| `panel/history-view.js` | 370 | 298 | In progress view, separated from completed tasks |
| `panel/done-view.js` | — | 129 | Done cards, prompt editing, screenshot replay, and resend controls |
| `panel/permission-presenter.js` | — | 62 | Permission scope polling and scoped replies |
| `injected/selection.js` | 1,878 | 907 | DOM, view, attachments, mentions, input, hierarchy, pointer, scroll lock, composer |
| `injected/dom.js` | 148 | 224 | Shared metadata and selector helpers; parity tests retain isolated copies |
| `plugin/v2/index.js` | 654 | 237 | Contracts, route modules, session/activity/annotation services |
| `plugin/server.js` | 4 | 4 | Compatible entry point retained |

These are size indicators, not targets. `background.js` (709 lines) and
`sidepanel.js` (825) remain composition roots. `injected/selection.js` (907)
owns the isolated Pick lifecycle. `injected/legacy-picker.js` (623) and
`injected/legacy-overlay.js` (356) are serialized injected entry points.
`injected/selection/view.js` (566) owns the Pick shadow DOM and styles;
`panel/history-view.js` (298) keeps history cards and section
controls together. `sidepanel-dev.js` (324) contains preview data and message
stubs. These responsibilities keep the modules cohesive; no file was split to
meet a line count.

## Architecture and patterns

| Pattern | Use |
|---|---|
| Factory and dependency injection | Worker, panel, injected, and plugin modules receive runtime APIs and effects explicitly. |
| Repository | Claims, queues, history, in-flight attempts, and replay bytes have separate stores. Existing keys and database shape remain. |
| Service/use case | Delivery, screenshot capture, replay, session, activity, history reconciliation, and annotation composition own multi-step workflows. |
| Command/dispatcher | Feature message handlers register with duplicate-name checks; HTTP routes map method and path to handlers. |
| Adapter | OpenCode HTTP, panel Chrome APIs, screenshots, timers, and IndexedDB are replaceable in focused tests. |
| Strategy/policy | Main/Sub delivery selection is isolated; Sub failures never fall back to Main. |
| Observer/lifecycle | Tab events, activity polling/SSE, and visibility subscriptions have explicit owners and cleanup. |
| MVP, selectively | Panel state, presenters, runtime gateway, queue/history views, and linked header are separated; connected-screen composition remains in `sidepanel.js`. |
| State transitions, selectively | Delivery/activity rules are pure and tested. Selection lifecycle remains local to the injected isolated world. |

No framework, dependency-injection container, global event bus, or runtime
dependency was added. Classic-script globals remain the module boundary where
Chrome does not support sharing ES-module bindings, notably injected scripts.
Composition roots own those factories and script order.

## Dependencies and duplication

- Domain rules have no runtime imports. Services receive stores, clients,
  clocks, Chrome APIs, and UI effects through factory arguments.
- `scripts/verify-architecture.mjs` checks local import resolution, runtime
  boundaries, cycles, plugin package allowlisting, and panel script order.
- Selector and metadata logic is shared through `injected/dom.js` where runtime
  boundaries permit. Background-serialized equivalents retain parity tests.
- Plugin routes retain origin, host, content-type, body-size, and claim checks.
- Queue byte persistence stays separate from metadata; bytes are committed
  before metadata where replacement requires it.

## Compatibility and verification

- Both extension version fields are `1.17.41`.
- Manifest permissions, host permissions, message names, payloads, endpoints,
  APP_ID, and ports were not broadened or renamed.
- Existing Chrome Storage keys and IndexedDB database remain intact.
- Classic worker mode remains explicit by omission of `background.type`.
  `background.js` loads dependencies before service construction.
- `bash scripts/check.sh` passed syntax, focused contracts, architecture
  checks, UI logic, persistence recovery, and all 46 send-loss proofs.
- Existing commands passed: `verify-send-loss-proof`, `verify-done-replay`,
  `verify-done-ui`, and `verify-selection-hierarchy` (run by the check script).
- `verify-panel-selection-actions`, `verify-queue-actions`, and
  `verify-panel-linked-header-view` passed after tests first failed on missing
  modules; `verify-injected-ui-client` covers isolated-world injection.
- `npm pack --dry-run --json` passed in `plugin/`, with 18 package files.
- `git diff --check` passed.
- First-party source comment scan found no comments. Matches were URL or regex
  syntax. Vendored Astryx files were not modified.

## Previous Chrome worker error

The user-pasted error was:

```text
Uncaught TypeError: Failed to execute 'importScripts' on 'WorkerGlobalScope': Module scripts don't support importScripts().
```

The primary and refactor manifests omit `background.type`, so both declare
classic workers. The worker-bootstrap test executes production `importScripts()`
order. The pasted stack says Chrome treated `background.js` as a module worker.
Primary checkout `background.js` calls `importScripts()` at line 1669 and is
v1.17.36; this worktree is v1.17.41. Current sources cannot reproduce that
module-worker error. Chrome's internal errors page is blocked in this automation
session, so the installed unpacked path and current runtime error remain
unverified. A stale error record or another loaded copy remains possible. The
visible 4180 preview reports version
`1.17.7`, so it does not verify this worktree. A separate 4183 preview showed
v1.17.40 and is also stale. A separate server from this worktree served
v1.17.41 on 4184. Its Done edit flow showed the original screenshot, one Cancel
control, and full-width Resend; Cancel restored one pencil. This is preview
evidence, not a live extension test.

## Definition-of-done audit

| Requirement group | Evidence and status |
|---|---|
| Repository, hotspot, contract, and runtime audit | Source inventory, baseline sizes, manifest, package, tests, docs, branch, and status inspected. Satisfied for the current checkout. |
| Worker, panel, injected, and plugin boundaries | Modules extracted and responsibilities documented. Satisfied at source level; composition roots remain intentionally. |
| Business rules and critical workflows testable | Direct service, repository, dispatcher, presenter, controller, route, recovery, and failure tests pass. Satisfied for extracted boundaries. |
| Runtime, HTTP, persistence, user-data, and security compatibility | Contract tests, storage-key audit, manifest comparison, route tests, and package allowlist pass. No migration or permission change. |
| UI behavior preserved | Existing UI logic contracts pass. The v1.17.41 preview showed selection details and Done edit/cancel with original screenshot and full-width Resend. Its Send stub does not mutate fixtures; live extension parity remains unverified. |
| Comments and dependencies | First-party comments absent; no runtime dependency added. Satisfied by source scan and package checks. |
| Regression and architecture verification | All four preserved scripts and the full `scripts/check.sh` pass; architecture guard passes. |
| Documentation and agent guidance | Architecture, plan, report, AGENTS, README, install guide, and append-only MEMORY reviewed or updated. Satisfied at source level. |
| Live Chrome/OpenCode integration | The user reloaded primary v1.17.36 and reported no remaining error. The v1.17.41 branch was not loaded in Chrome. Isolated OpenCode 2.3.2 loaded the plugin; `/status`, `/sessions`, `/activity`, extension-origin CORS, and synthetic claim/unclaim passed. No annotation prompt was sent; model delivery remains unverified. |
| Final diff relevance | All changes map to the refactor, tests, version, and required docs. The feature branch was pushed after review; inspect Git refs for merge status. |

## Limits and outstanding checks

- Ask the user to unlock Chrome and inspect the exact error row. If it still
  reports module-worker `importScripts()`, verify the extension's unpacked path
  points to this checkout, clear retained errors, and reload it.
- Load this worktree unpacked and exercise panel, Pick, queue, Done, Resend,
  paste, keyboard navigation, reload recovery, and narrow/wide layouts.
- OpenCode 2.3.2 loaded this worktree's plugin in an isolated temporary profile.
  `/status`, `/sessions`, `/activity`, extension-origin CORS, and synthetic
  claim/unclaim passed. No prompt was sent. Actual model delivery remains
  unverified.
- Auto-review rejected the external `modern-web-guidance` npm scan because it
  would execute an untrusted package with repository access. The required scan
  remains unverified; no bypass was attempted.
- The npm package has not been published. The user authorized pushing the
  feature branch and merging it into `main`; Git refs remain the source of truth
  for whether integration is complete.

## Stop condition

The refactor is ready for integration when `bash scripts/check.sh`, the plugin
package dry run, version consistency, and `git diff --check` pass; required docs
and decision history match the implementation; and review finds no unrelated
changes or automated failures. The user authorized pushing the feature branch
and merging it into `main`. Chrome UI and model delivery remain environment-
dependent checks. Record them as unavailable when the browser/provider surface
cannot be accessed, then verify the merged tree and stop. Reopen only for new
runtime evidence or a concrete failed check.
