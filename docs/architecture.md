# Anno Pro Max architecture

## Directory structure

```text
background.js, manifest.json, sidepanel.html
background/         Worker domain, repositories, adapters, services, handlers
panel/              Panel state, runtime adapter, monitors, presenters, views
injected/           Isolated-world DOM and legacy UI
injected/selection/ Pick view, composer, hierarchy, input, pointer, and assets
plugin/server.js    Compatible OpenCode plugin entry point
plugin/v2/          HTTP contracts, endpoint routes, SDK services, activity, sessions
plugin/dist/        Packaged legacy plugin entry point
scripts/            Contract, regression, fault-injection, and architecture checks
docs/               Installation, architecture, plan, and completion report
vendor/astryx/      Unmodified third-party theme assets and license
```

## Runtime boundaries

The Chrome worker discovers OpenCode instances, validates messages, owns
selection sessions, and coordinates delivery. The side panel renders state and
collects user actions. Injected scripts own page selection. The OpenCode plugin
serves loopback HTTP endpoints and invokes session operations.

## Current module ownership

- `panel/runtime.js` adapts Chrome tab, message, permission, storage, reload, and
  manifest APIs for the panel. `sidepanel.html` loads it before panel features.
- `panel/permission-presenter.js` owns permission request scope, hidden-page
  polling, stale-response rejection, and decision replies.
- `panel/linked-header-view.js` renders the connected title, activity status,
  stable reload/back slots, and working-brain animation rate.
- `panel/selection-actions.js` owns Pick start, cancel, and reselect workflows.
- `panel/selection-view.js` renders the locked element card and selection details;
  sidepanel composition supplies state and action callbacks.
- `panel/state.js` creates isolated presentation state for a side panel. It
  owns initial values and mutable containers, not business transitions.
- `panel/formatters.js` owns pure annotation text, selector geometry, project,
  relative-time, title-splitting, and activity-rate formatting shared by views.
- `panel/done-presenter.js` owns Done prompt edit state, replay screenshot
  loading, cancellation, resend messaging, and refresh effects. Done rendering
  reports these actions through the presenter.
- `panel/queue-presenter.js` owns queue edit state, 700 ms autosave, blur save,
  Escape cancel, Cmd/Ctrl+Enter save, ordered writes, and save errors.
- `panel/queue-actions.js` owns send, retry, clear, remove, clipboard fallback,
  unsent-copy formatting calls, and sent-preview retention.
- `panel/queue-view.js` renders To do and queue cards. It reads supplied panel
  state and reports editing, clearing, copying, removal, and preview actions.
- `panel/history-view.js` renders In progress cards, per-entry execution labels,
  queue wait cards, and clear/retry actions.
- `panel/done-view.js` renders completed cards, edit/cancel/resend controls, and
  the Done section. It receives replay actions from the Done presenter.
- `background/domain.js` holds pure message, target-mode, and queue summary rules.
- `background/opencode-client.js` adapts OpenCode HTTP and session discovery.
- `background/activity-service.js` parses activity responses through the client.
- `background/history-reconciliation-service.js` selects unfinished target
  executions, fetches missing activity, and persists reconciliation through the
  queue repository.
- `background/annotation-send-service.js` serializes sends by claim scope,
  hydrates queue assets, selects one task per target, persists waiting and
  attempt state, and coordinates delivery through injected repositories and
  effects.
- `background/done-replay-service.js` validates the active claim, restores the
  completed task's screenshot and attachment, then queues a fresh waiting task.
- `background/screenshot-service.js` adapts per-window serialized tab capture
  with a 500 ms minimum start interval, timeout, injection-based crop,
  highlight hiding/restoration, and active-selection checks.
- `background/queue-recrops-service.js` validates element recrops, resolves
  parent/child targets, captures replacement previews, saves screenshot bytes
  before replacing queue metadata, and preserves boundary no-ops.
- `background/annotation-composer-service.js` validates the locked selection
  and pasted images, reuses its captured preview, checks session identity,
  queues the annotation, and resumes or exits selection mode.
- `background/legacy-annotation-service.js` keeps the older fallback picker
  workflow independently testable: claim refresh, sequential capture, crop,
  durable queue handoff, and queue-overlay updates.
- `background/delivery-policy.js` groups sends by target and chooses a reusable
  Sub target from execution history.
- `background/annotation-delivery.js` posts annotations sequentially and removes
  queue entries only after successful delivery.
- `background/session-service.js` builds claim payloads, creates targets, and
  tracks linked Main/Sub sessions through an injected claims repository.
- `background/queue-message-handlers.js` owns queue editing, clearing, screenshots,
  Done replay, delivery requests, and copy payload message contracts.
- `background/selection-message-handlers.js` owns panel selection commands,
  page pick validation, and selection cleanup.
- `background/session-message-handlers.js` owns session connect, disconnect,
  discovery response, and close flows.
- `background/permission-message-handlers.js` enforces side-panel origin and
  connected-session scope before permission list/reply requests.
- `background/panel-state-service.js` assembles queue, activity, history, and
  selection state and wakes ready queued work.
- `background/message-dispatcher.js` registers feature handlers, rejects
  duplicate message registrations, and routes the legacy start fallback.
- `background/message-listener.js` owns sender-tab precedence, dispatch error
  conversion, page-safe error display, supported-message gating, and
  `sendResponse` completion. The root supplies Chrome APIs and callbacks.
- `background/claims-store.js` owns durable tab claims and restores the legacy
  numeric tab-id records without changing the storage key or payload shape.
- `background/annotation-queue-store.js` owns queue metadata, legacy numeric
  tab-id migration, interruption recovery, and screenshot byte cleanup.
- `background/history-store.js` owns send history normalization, reconciliation,
  completion cleanup, and history retention.
- `background/in-flight-store.js` owns the active delivery snapshot per session.
- `background/persistence.js` composes these repositories and serializes their
  existing Chrome Storage keys as one atomic snapshot.
- `background/done-replay-store.js` owns IndexedDB screenshot and attachment
  bytes. Queue metadata remains free of image data.
- `background/tab-lifecycle.js` owns tab subscriptions, origin-change cleanup,
  claim and queue restoration, overlay recovery, and monitor startup/stop.
- `background.js` composes worker adapters and feature services, owns selection
  capture coordination and delivery entry points, and registers message,
  command, action, and side-panel events.
- `panel/activity-monitor.js` owns activity EventSource creation, reconnect
  timing, polling cadence, visibility handling, pagehide teardown, permission
  polling, session-list refresh cadence, and the activity clock timer. It
  receives panel state and effects through its factory.
- `sidepanel.js` remains the panel composition root and owns state refresh,
  section layout, selection presentation, animations, and connected-view
  assembly. Queue send, clear, remove, retry, and copy workflows live in
  `panel/queue-actions.js`; editing lives in `panel/queue-presenter.js`. To do,
  In progress, and Done rendering live in feature views. The session picker
  receives shared capabilities through explicit injection. Permission and
  activity actions remain in the composition root pending further extraction.
  Its render coordinator intentionally keeps scroll restoration, focused
  control and caret restoration, modal focus trapping, task transition motion,
  and activity refresh in one ordered pass. Splitting that pass would spread
  shared DOM timing state across modules.
- `sidepanel-picker.js` exposes `createSessionPicker()`; picker state changes,
  session discovery, connection, and rendering stay inside that feature
  boundary. It receives panel actions, runtime gateway, formatting, DOM, and
  timer dependencies explicitly.
- `injected/dom.js` provides isolated-world DOM selectors, metadata, hierarchy
  transitions, dock helpers, and screenshot cropping. Selection helpers are
  shared with the legacy picker and queue recrop path after this script loads.
- `injected/selection/view.js` creates the Pick shadow root, markup, and scoped
  overlay styles. `attachments.js` owns image validation, numbering, read
  cancellation, and preview pills. `mention-tokens.js` owns mention identity,
  pill discovery, and selector serialization. `hierarchy-view.js` owns filtered
  descendant rows, branch highlighting, and computed CSS output.
- `injected/selection/input-controller.js` owns composer input listeners,
  mention navigation keys, atomic pill deletion, and listener teardown.
- `injected/selection/pointer-controller.js` owns page pointer listeners,
  element clicks, region drag and move, mention hover/click, and teardown.
  `selection.js` supplies the selection state and resulting actions.
- `injected/selection/page-scroll-lock.js` owns page scroll suppression,
  scrollbar compensation, and exact inline-style restoration during Pick.
- `injected/legacy-picker.js` owns the legacy fallback session and annotation
  picker UI. It runs in the isolated world and uses the shared DOM helper API.
- `injected/legacy-overlay.js` owns the legacy connection and queue overlay,
  including actions that report back through existing runtime message contracts.
  These injected entry functions remain self-contained because Chrome serializes
  the functions for isolated-world execution; their local DOM helpers cannot
  rely on module closures.
- `injected/selection/composer-service.js` waits for target selection, validates
  the result, serializes mention tokens, packages images, and submits the note.
  `injected/selection.js` composes these controllers with pick lifecycle,
  capture selection, composer layout, and runtime messages. The worker loads all
  controller scripts before the selection runtime. Keep this lifecycle together:
  reinjection, cleanup, lock/unlock, mention state, composer placement, and
  controller ownership share one isolated-world state and ordered teardown.
- `background/connection-monitor.js` owns claim heartbeat scheduling, server
  health checks, activity polling, disconnected claim cleanup, and timer stop.
  The worker injects HTTP, claim, activity, UI, and logging capabilities.
- `plugin/server.js` loads the packaged service in `plugin/v2/index.js`.
  `plugin/v2/contracts.js` owns HTTP response formatting, origin parsing,
  bounded JSON parsing, validation errors, image data validation, filename
  normalization, and annotation prompt serialization. Both files are listed in
  the plugin package allowlist.
- `plugin/v2/http-handler.js` owns origin, host, method, content-type, and error
  boundaries. `http-routes.js` registers endpoint handlers from focused health,
  activity, claim, permission, annotation, and target-session route modules.
  Each route receives the minimum application capabilities it needs.
- `plugin/v2/session-service.js` owns the session cache, root-session
  revalidation, Main/Sub target creation, and serialized cache writes. It
  receives storage, OpenCode session, claims, and activity capabilities.
- `plugin/v2/activity-service.js` owns execution events, activity state,
  completion sequence IDs, and per-claim SSE notifications.
- `plugin/v2/annotation-service.js` validates target IDs, serializes prompts,
  builds attachment lists through an injected adapter, queues session prompts,
  and updates activity and status through injected effects.
- `plugin/v2/index.js` keeps server lifecycle, activity event subscription,
  annotation file materialization, and dependency composition.

## Dependency direction

Domain rules have no runtime dependencies. Application services receive
capabilities through factories. Chrome, DOM, IndexedDB, HTTP, and OpenCode SDK
calls belong to infrastructure. Presentations call application APIs through
runtime messages. Entry points compose adapters and register listeners.

The worker and panel use classic scripts without a bundler. Worker dependencies
must load with `importScripts()` before the composition root uses their globals.
Keep the worker classic while using that loader. Injected code passed to Chrome
must be self-contained or explicitly packaged. Preserve these constraints.

## System and dependency flow

```mermaid
flowchart LR
  Page[Web page] <-->|isolated-world messages| Injected[Injected selection runtime]
  Injected -->|Chrome runtime messages| Worker[Background composition root]
  Panel[Side panel] -->|Chrome runtime messages| Worker
  Worker --> Domain[Domain rules]
  Worker --> Services[Application services]
  Services --> Repositories[Queue, history, claims, replay repositories]
  Services --> OpenCode[OpenCode HTTP adapter]
  OpenCode --> Plugin[Loopback plugin HTTP handler]
  Plugin --> SDK[OpenCode SDK]
```

The injected runtime and side panel are separate extension runtimes. The
injected runtime uses `chrome.runtime` messages to communicate with the worker.
It keeps page DOM work in the isolated world and passes serializable values at
injection boundaries.

## Runtime message flow

The worker resolves the sender tab under the existing sender and `tabId` rules.
`message-dispatcher.js` then selects one handler by message type. Feature
handlers validate the request, verify claim or sender scope, call an
application service, and return the established response object. The outer
listener converts thrown errors into `{ ok: false, error }` and retains the
existing page notification behavior.

```mermaid
sequenceDiagram
  participant UI as Panel or injected page
  participant Worker as Worker listener
  participant Dispatch as Feature dispatcher
  participant Service as Application service
  participant Store as Repository
  UI->>Worker: Existing message and payload
  Worker->>Worker: Resolve sender tab and claim scope
  Worker->>Dispatch: Dispatch by message type
  Dispatch->>Service: Validated operation
  Service->>Store: Read or persist state
  Store-->>Service: Result
  Service-->>Dispatch: Application result
  Dispatch-->>UI: Existing response shape
```

## Annotation delivery flow

The queue repository is the source of truth. `annotation-send-service.js`
claims a per-session in-memory send lock, restores required image bytes,
persists an in-flight snapshot, and checks each target's activity baseline.
Busy targets keep their entries marked waiting. Main and Sub groups resolve
separate session IDs; failure to resolve Sub never redirects work to Main.
Each successful HTTP delivery removes only its own queue entry. Failed or
partial attempts remain retryable and receive history records.

```mermaid
stateDiagram-v2
  [*] --> todo
  todo --> inflight: lock and persist attempt
  inflight --> waiting: target busy
  waiting --> inflight: activity settles and retry
  inflight --> sent: OpenCode accepts task
  inflight --> failed: delivery rejects
  inflight --> partial: some targets accept task
  sent --> done: activity reconciliation confirms completion
  failed --> inflight: user retries
  partial --> inflight: user retries remaining entries
```

The plugin reports execution IDs and instance identity through `/activity`.
The worker correlates those values with each attempt's baseline before moving
sent work to Done. If the plugin is unavailable, the extension preserves queue
and history state instead of interpreting transport failure as session deletion.

## Persistence and compatibility

Chrome Storage keeps the original keys:

| Key | Owner | Contents |
|---|---|---|
| `opencodeChromeAnnotationClaims` | `claims-store.js` | Linked tab and session metadata |
| `opencodeChromeAnnotationQueues` | `annotation-queue-store.js` | Queue metadata and selectors |
| `opencodeChromeAnnotationSendHistory` | `history-store.js` | Attempts, statuses, execution correlation |
| `opencodeChromeAnnotationInFlightSends` | `in-flight-store.js` | Restart recovery snapshots |

`persistence.js` serializes queue, history, and in-flight snapshots together so
each write uses one Chrome Storage `set()` call. `done-replay-store.js` keeps
screenshot and attachment bytes in IndexedDB database `opcant-done-replay`,
store `screenshots`. Queue and history records contain only metadata and
references. Existing numeric tab-key records map to the current session claim
during restore; no storage key or record is reset.

## Error and security boundaries

The worker converts message failures at its listener boundary. Application
services preserve delivery and persistence errors so callers can retry or show
the existing error message. Cleanup that is intentionally best-effort is
limited to stale UI overlays, replay-byte cleanup after metadata removal, and
notification display. Queue add, remove, replace, waiting, and clear flows
preserve their rollback or retry behavior when durable writes fail. Storage
errors propagate to the existing error boundary. Capture checks the page origin
and tab URL before and after screenshot capture.

The plugin handler rejects untrusted origins and hosts before routing, requires
JSON content type for POST requests, and enforces its request-body limit. Claims
scope activity streams, permissions, and annotation submission. Extension
permissions and web-accessible resources remain unchanged. The service worker
stays classic because it uses `importScripts()`; injected scripts are loaded in
explicit order and never receive extension internals through page-world code.

## Lifecycle ownership

- `tab-lifecycle.js` owns tab event subscriptions, claim restoration, origin
  changes, legacy overlay recovery, and connection monitor start/stop.
- `connection-monitor.js` owns worker heartbeat, server health checks, activity
  polling, and timer teardown.
- `panel/activity-monitor.js` owns panel visibility, SSE and polling fallback,
  reconnects, session refresh cadence, permission polling, and pagehide cleanup.
- `selection.js` owns the remaining Pick session lifecycle. Input and pointer
  controllers expose explicit teardown functions, called on exit/reinjection.
- Plugin `index.js` owns SDK event subscription and HTTP server lifecycle; the
  extracted activity service closes stale streams and bounds its history.

## Pattern rationale and exceptions

- **Dispatcher and command handlers:** feature handlers keep protocol
  authorization beside each operation. The dispatcher rejects duplicate type
  registrations; this replaces one large conditional chain.
- **Repositories:** claims, queues, history, in-flight state, and replay bytes
  have independent owners. A small composition adapter preserves the legacy
  atomic snapshot write and storage format.
- **Services and adapters:** workflows receive storage, HTTP, capture, time,
  scheduling, and UI effects as factory arguments. Native APIs remain at
  infrastructure boundaries.
- **State transitions:** delivery eligibility and target policy are pure rules.
  Selection and plugin activity keep local state transitions because their
  event order and external callbacks differ; a global state-machine library
  would add indirection without strengthening those contracts.
- **Target strategy:** Main and Sub use a shared target contract and separate
  IDs, selected by pure policy. Separate strategy classes are unnecessary.
- **Observers:** browser events and SSE use explicit subscriptions with owned
  cleanup. No global event bus is needed.
- **MVP and factories:** panel state, presenters, views, and runtime gateway are
  separated. `sidepanel.js` remains a large composition root for connected-view
  assembly, permissions, interaction state, animation, and keyboard behavior.
  Further splits must preserve focus and scroll restoration. The classic-script runtime uses globals to share
  factories in declared script order; ES module conversion would add a build
  step and violate the unpacked-extension constraint.
- **Injected runtime duplication:** some element descriptions and selectors
  remain duplicated across isolated-world and worker boundaries because
  `executeScript` serializes functions and cannot close over worker modules.
  Shared behavior is consolidated in injected `dom.js` where both consumers
  run in the same isolated world. Contract tests compare equivalent output.

## Adding a feature

1. Put pure validation, normalization, and state policy in a domain module.
2. Put multi-step user intent in a focused service with injected repositories
   and adapters.
3. Keep Chrome, IndexedDB, HTTP, filesystem, and SDK calls in infrastructure.
4. Register panel/worker messages through feature-specific handlers; preserve
   message names, payloads, sender checks, and response shape.
5. Put DOM construction in a view and actions in its presenter or controller.
6. Add the runtime module to its explicit script/import order and package
   allowlist where required.
7. Add a focused behavior contract to `scripts/check.sh`; add fault-injection
   coverage for persistence, delivery, and lifecycle work.
8. Run the four required regression commands plus `bash scripts/check.sh`.
   Check the architecture guard, packaging dry run, and `git diff --check`.

## Known exceptions and limits

`background.js`, `sidepanel.js`, `injected/selection.js`, and the legacy injected
views remain larger than 300 lines. Their remaining responsibilities and line
counts are tracked in `docs/refactor-report.md`. The report distinguishes
intentional composition or static-markup ownership from extraction work still
needed. Chrome internal pages and live extension UI require an unlocked Chrome
profile and cannot be verified through the current browser control surface.
