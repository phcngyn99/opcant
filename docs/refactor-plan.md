# Architecture refactor plan

## Objective and constraints

Refactor Anno Pro Max by feature responsibility while preserving MV3 behavior,
the unpacked no-build workflow, plugin protocol, Chrome storage keys, IndexedDB
shape, security checks, UI behavior, and existing data. Keep extension, injected
page, panel, and OpenCode plugin runtimes separate. Do not publish a package or
introduce new runtime dependencies. The user authorized pushing this feature
branch and merging it into `main` after final checks.

## Current architecture assessment

The original worker, panel, selection runtime, and plugin entry point each
combined application workflows with runtime integration. Regression checks
also depended on source slicing and a worker test loader that manually loaded
dependencies, hiding production import order. Queue/history/in-flight/replay
state shared persistence code. Those responsibilities now have focused
modules and behavior contracts.

Remaining large files are composition or view-heavy code: `background.js`,
`sidepanel.js`, `injected/selection.js`, and the legacy injected picker/overlay.
Their measured sizes and justified exceptions are listed in
`docs/refactor-report.md`. Avoid splitting markup or cohesive coordination only
to meet a line count. Keep functions near 50 lines and hand-written modules near
300 lines as review signals.

## Dependency rules

- Domain rules stay pure and independent of runtime APIs.
- Application services receive repositories, adapters, time, scheduling, and UI
  effects through factory arguments.
- Infrastructure owns Chrome, IndexedDB, HTTP, filesystem, and SDK calls.
- Views receive state and callbacks. Presenters own user-action workflows.
- Composition roots build production dependencies and register lifecycle events.
- Runtime imports never cross worker, panel, injected, or plugin boundaries.
- Preserve classic script order in the worker, panel, and injected runtime.
- Use explicit plugin ESM imports and keep every imported file in the package
  allowlist.

## Design pattern decisions

| Pattern | Decision |
|---|---|
| Command/dispatcher | Feature message handlers registered by unique message name. HTTP routes registered by method and path. |
| Repository | Separate claims, queue, history, in-flight, and replay-byte stores. Keep established storage identifiers and snapshot writes. |
| Service | Use for multi-step delivery, capture, replay, session, activity, and composer workflows. Avoid forwarding-only services. |
| Adapter | Wrap OpenCode HTTP, panel Chrome APIs, screenshot capture, timers, and IndexedDB where replacement improves tests. |
| Dependency injection/factory | Inject external capabilities with factories. No framework or service locator. |
| State machine | Use pure delivery/activity policies where useful. Keep selection lifecycle local to its isolated runtime. No global state machine. |
| Strategy | Use pure Main/Sub target policies over a shared delivery contract. Do not fall back from Sub to Main. |
| Observer | Own Chrome, SSE, and timer subscriptions in their lifecycle modules. No global event bus. |
| MVP | Separate panel state, runtime gateway, presenters, and feature views. Keep remaining composition explicit. |

## Risk assessment

| Risk | Mitigation and evidence | Status |
|---|---|---|
| Worker or injected script order breaks startup | Preserve classic worker mode and explicit injected order; bootstrap and architecture tests check production order. | Source checks pass; live Chrome reload remains unverified. |
| Queue, history, or replay extraction loses user data | Keep storage keys and IndexedDB schema; test restart recovery, rollback, orphan cleanup, and all 46 send-loss cases. | Automated checks pass. |
| Delivery extraction changes Main/Sub ordering or failure recovery | Keep one-task-per-target policy and failure contracts in focused services and regression tests. | Automated checks pass. |
| Plugin modules are omitted from installed package | Allowlist all imported files and inspect package dry-run contents. | Dry-run passes with 18 files. |
| View extraction changes live UI behavior | Keep behavior assertions and inspect standalone preview. | Preview and tests pass; unpacked extension parity remains unverified. |
| OpenCode lifecycle differs from test harness | Start isolated OpenCode and test its local HTTP contract without sending to user sessions. | OpenCode 2.3.2 loaded this worktree's plugin; `/status`, `/sessions`, `/activity`, CORS, and synthetic claim/unclaim passed. No model prompt was sent. |

## Phases

- [x] **0 Audit:** inspect entry points, protocols, storage contracts, tests,
  packaging, runtime constraints, branch, and worktree.
- [x] **1 Test foundations:** retain legacy regression entry points; add direct
  contracts and fault-injection around persistence, delivery, lifecycle, UI
  presenters, selection, plugin routes, and architecture rules.
- [x] **2 Domain/infrastructure:** extract domain policy, OpenCode client,
  repositories, screenshot capture, and IndexedDB replay.
- [x] **3 Worker services:** extract delivery, session, capture, replay,
  reconciliation, queue, selection/session/permission handlers, and dispatcher.
- [x] **4 Panel:** extract state, Chrome runtime gateway, activity monitor,
  formatters, connected header, selection/queue/history views, queue/Done
  presenters, queue actions, and session picker factory.
- [x] **5 Injected runtime:** extract DOM helpers, overlay view, attachment and
  mention logic, composer, hierarchy, input, and pointer controllers.
- [x] **6 Plugin:** extract HTTP contracts, focused endpoint routes, session,
  activity, and annotation services. Preserve the compatible entry point.
- [x] **7 Architecture enforcement:** verify local module resolution, runtime
  boundaries, import cycles, script order, and plugin package allowlisting.
- [x] **8 Final audit:** source-level tests, package checks, architecture guard,
  diff checks, isolated OpenCode HTTP integration, and large-module review pass.
  Live Chrome reload/UI and actual model delivery are unavailable in this
  environment and are recorded in the report.

### Final-audit code review

- [x] Reviewed remaining large modules and high-coordination functions.
- `background.js` now composes services and runtime adapters; feature workflows
  live in focused modules.
- `sidepanel.js` keeps the render pass ordered because scroll, caret, modal
  focus, animation, and activity restoration share DOM timing.
- `injected/selection.js` retains Pick lifecycle ownership because reinjection,
  controller state, and teardown are coupled in the isolated world.
- `injected/legacy-picker.js` and `injected/legacy-overlay.js` retain local DOM
  helpers because injected entry functions must be serializable and standalone.
- These exceptions are documented in `docs/architecture.md`; no split was
  justified by code review.

## Completed extraction inventory

Worker: pure domain rules; OpenCode client; activity and connection monitor;
claims, queue, history, in-flight, replay repositories; session, delivery,
screenshot, recrop, replay, annotation composition, history reconciliation;
message handlers; tab lifecycle; legacy picker workflow.

Panel: runtime adapter, isolated initial state, formatters, activity monitor,
permission polling/replies; selection, To do, In progress, and Done views; queue
actions and editing presenters; Done presenter; session picker factory.
Connected screen composition and focus, scroll, and animation ordering stay in
`sidepanel.js`.

Injected: shared DOM metadata/selector helpers, legacy picker/overlay, shadow
view, image attachments, mention token identity, hierarchy, input, pointer,
page scroll lock, and composer. `selection.js` still owns Pick lifecycle,
layout coordination, and runtime messaging because injection/reinjection
requires one isolated owner.

Plugin: request contracts; origin/host/body checks; health, activity, claim,
permission, annotation, and target-session routes; session, activity, and
annotation services; filesystem and SDK composition in the existing entry.

## Verification and blockers

## Stop condition

Finish this refactor when all conditions below pass:

- `bash scripts/check.sh` passes, including the four preserved regression
  scripts and the architecture guard.
- `npm pack --dry-run --json` includes every imported plugin module.
- `git diff --check` passes; manifest and README versions match.
- Architecture docs, implementation report, plan, agent rules, and decision
  history describe the final code and known exceptions.
- Review finds no unrelated changes or unresolved automated failures.
- Run available isolated OpenCode checks. Record browser or model integration
  as unavailable when the required environment is inaccessible; do not keep
  the goal open waiting for access.

Stop after recording the final branch and working-tree state, and verifying the
user-authorized merge to `main`. Do not publish a package or force-push. Reopen
only for a concrete failing check or new runtime evidence.

Run all four preserved regressions:

```sh
node scripts/verify-send-loss-proof.mjs
node scripts/verify-done-replay.mjs
node scripts/verify-done-ui.mjs
node scripts/verify-selection-hierarchy.mjs
```

Run `bash scripts/check.sh` for syntax, module contracts, failure recovery,
architecture boundaries, plugin routes, and UI logic. Run
`npm pack --dry-run --json` in `plugin/` to confirm packaged modules. Run `git diff --check` and
verify extension version fields and README display together.

The pasted exception says Chrome treated `background.js` as a module worker,
where `importScripts()` is invalid. The primary checkout is now `1.17.36`; its
`importScripts()` call is at line 1669 and its manifest omits `background.type`.
This worktree is `1.17.41` and also omits that field. Both sources therefore
declare classic workers. The user reloaded the primary `1.17.36` extension and
reported no remaining error. Chrome's internal page is blocked in this
automation session, so the installed path and `1.17.41` runtime remain
unverified. Live UI interaction remains unverified.

Auto-review rejected fetching and executing `modern-web-guidance` through npm
because it would run an untrusted package with repository access. Do not retry
or route around that rejection. This blocks its required legacy scan; unaffected
source-level and automated checks continue.

## Final status

Source-level regression suites, architecture tests, package dry run, version
consistency, and diff checks passed. Queue actions now live in a tested
presenter. Isolated OpenCode plugin startup and local HTTP contracts passed.
Chrome error details, unpacked path, extension reload, live UI parity, and
actual model delivery remain unavailable and are documented. The external
legacy scanner remains blocked by the auto-review rejection documented above.
All available work and checks are complete. Reopen only for new runtime
evidence or a concrete failing check.
