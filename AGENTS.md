# Anno Pro Max development

Anno Pro Max is a no-build Chrome MV3 side panel and OpenCode plugin. Read
[MEMORY.md](MEMORY.md) before changing architecture. Append decisions to its
history. Run `bash scripts/check.sh` before landing work.

## Layout

| Path | Responsibility |
|---|---|
| `manifest.json`, `background.js` | Worker composition root, feature wiring, and Chrome runtime message/action registration |
| `background/domain.js` | Pure message contracts, target-mode rules, and queue summaries |
| `background/annotation-send-service.js` | Per-target send coordination, waiting state, attempt history, replay handoff |
| `background/done-replay-service.js` | Claim-safe replay of completed prompt, screenshot, and attachment |
| `background/screenshot-service.js` | Per-window capture scheduling, timeout, highlight isolation, and DOM cropping adapter |
| `background/queue-recrops-service.js` | Element-only queued annotation grow/shrink, recapture, and bytes-first replacement |
| `background/annotation-composer-service.js` | Locked-selection validation, image checks, preview reuse, queue handoff, and lifecycle transitions |
| `background/legacy-annotation-service.js` | Legacy fallback picker, screenshot capture, and queue handoff workflow |
| `background/history-reconciliation-service.js` | Activity reads and completion reconciliation orchestration |
| `background/opencode-client.js`, `background/activity-service.js` | OpenCode HTTP discovery and activity adapters |
| `background/connection-monitor.js` | Claim heartbeat, health checks, activity polling, and worker timer lifecycle |
| `background/claims-store.js` | Durable linked-tab claims |
| `background/annotation-queue-store.js`, `background/history-store.js`, `background/in-flight-store.js` | Queue metadata, send history, and in-flight attempts |
| `background/persistence.js` | Composition and serialized snapshots under existing Chrome Storage keys |
| `background/done-replay-store.js` | IndexedDB screenshot and attachment bytes for queued and completed replay |
| `background/tab-lifecycle.js` | Tab event subscriptions, claim restoration, origin checks, and monitor lifecycle |
| `background/message-listener.js` | Chrome sender-tab resolution, error response, and listener callback boundary |
| `sidepanel.html`, `sidepanel.css` | Panel shell and styles |
| `panel/runtime.js` | Side-panel adapter for Chrome APIs and manifest version access |
| `panel/permission-presenter.js` | Scoped permission polling, stale-response checks, and replies |
| `panel/linked-header-view.js` | Connected title, activity status, reload/back actions, and animation rate |
| `panel/selection-actions.js` | Side-panel selection and Pick action workflows |
| `panel/selection-view.js` | Selected element card DOM and detail disclosure |
| `panel/activity-monitor.js` | Panel activity stream, polling, visibility, and page lifecycle |
| `panel/state.js` | Fresh presentation state for a panel instance |
| `panel/formatters.js` | Pure text, geometry, session-title, project, and activity display formatting |
| `panel/done-presenter.js` | Done edit, screenshot-load, cancel, and resend workflows |
| `panel/queue-presenter.js` | Queue edit state, 700 ms autosave, blur save, cancel, and ordered persistence |
| `panel/queue-actions.js` | Queue send, clear, remove, retry, and copy workflows |
| `panel/queue-view.js` | To do section and queue card DOM; reports user actions to its presenter |
| `panel/done-view.js` | Done cards, edit/cancel/resend controls, and completed-task section |
| `panel/history-view.js` | In progress section, execution labels, and history actions |
| `sidepanel.js` | Connected panel composition, state, and lifecycle |
| `sidepanel-picker.js` | Explicitly composed chat picker presenter and view |
| `sidepanel-dev.js` | Standalone preview data and message stubs |
| `injected/` | Page-world Pick UI, legacy fallback UI, selection navigation, DOM metadata |
| `injected/dom.js` | Shared isolated-world DOM, selector, and selection-stack helpers |
| `injected/legacy-picker.js` | Legacy fallback chat picker and annotation picker UI |
| `injected/legacy-overlay.js` | Legacy connected-tab queue overlay and feedback toasts |
| `injected/selection/view.js` | Pick overlay shadow DOM structure and scoped styles |
| `injected/selection/attachments.js` | Pasted image validation, numbering, insertion, and preview-pill lifecycle |
| `injected/selection/mention-tokens.js` | Mention reference identity, prompt pill discovery, and selector serialization |
| `injected/selection/hierarchy-view.js` | Element hierarchy filtering, selection path feedback, and computed CSS |
| `injected/selection/input-controller.js` | Composer input events, mention keys, pill deletion, and listener cleanup |
| `injected/selection/pointer-controller.js` | Page pick pointer state, region drag, mention hover/click, and listener teardown |
| `injected/selection/page-scroll-lock.js` | Page scroll suppression, scrollbar compensation, and style restoration |
| `injected/selection/composer-service.js` | Pick validation, note serialization, attachment payloads, and submission |
| `injected/selection.js` | Pick lifecycle, page interaction, selection capture, and composition |
| `plugin/server.js`, `plugin/v2/index.js` | OpenCode entry, service composition, and loopback lifecycle |
| `plugin/v2/contracts.js` | HTTP response/request contracts, validation, image metadata, and prompt formatting |
| `plugin/v2/http-handler.js`, `plugin/v2/http-routes.js` | Loopback security/error boundary and method/path route registry |
| `plugin/v2/*-routes.js` | Health, activity, claim, permission, annotation, and target-session endpoints |
| `plugin/v2/session-service.js` | Session cache, revalidation, Main/Sub target creation, and serialized writes |
| `plugin/v2/activity-service.js` | Execution state transitions, event normalization, and connected SSE updates |
| `plugin/v2/annotation-service.js` | Annotation validation, prompt/file handoff, and activity/status effects |
| `vendor/astryx/` | Unmodified Astryx theme, MIT |
| `docs/install-guide.md` | Install and usage |

Preview with `python3 -m http.server 4180`. Open `/sidepanel.html` with optional
`?activity=working`, `?activity=done`, or `?activity=failed`.

## Constraints

- No React, bundler, build step, remote assets, scripts, or fonts. Keep
  first-party code comment-free. Preserve third-party notices.
- Use Astryx tokens and one dark palette. Use shadow rings for edges and round
  status dots only. Keep text concise and controls keyboard-accessible.
- The panel owns its DOM. In `h()`, false/null/undefined remove attributes,
  and true adds an empty attribute. Pass booleans directly.
- Register new background messages in `MESSAGE_TYPE` and mirror them in the
  dev stub when the preview uses them.
- Keep local module dependencies within their runtime. Pure domain modules do
  not import adapters or views. Keep plugin runtime imports in `plugin/package.json`.
- Keep `sidepanel.html` classic script order aligned with dependencies; panel
  features load before the panel composition root.
- Load injected selection controllers before `injected/selection.js`; preserve
  their explicit order in background scripting calls.
- Legacy fallback UI belongs in injected presentation modules. Background code
  should pass only serialized arguments and call their isolated-world API.
- Preserve one-line headers at 340 px, viewport clamping, visible focus rings,
  and the fixed Send footer. Keep secondary actions progressively disclosed.
- Pick must reuse `session.previewUrl`. Chrome limits captures to about two per
  second per window and needs `activeTab` or site access. Navigation can revoke
  `activeTab`.

## Behavior to preserve

- Connect by clicking a chat. Sort running chats first and keep them active.
  Header activity covers queued, working, done, failed, and cancelled. Show
  the reload control after a run finishes.
- Lock page scrolling during Pick. Keep the composer anchored during parent
  and child navigation. Show the short target name and full selector tooltip.
- Main is the default. Allow changing mode once locked, including with an
  empty draft. Create the Sub target at Send. Never send Sub work to Main.
- Preserve queue edits, 700 ms autosave, blur save, Escape cancel, and
  Cmd/Ctrl+Enter save. Never drop failed deliveries. Keep Retry and Copy unsent.
- Render To do, In progress, and Done with independent scrolling, two-line
  previews, expand/collapse, and Clear. Keep Send visible while connected.
  Deliver one task at a time per target. Preserve completed prompt and images
  for Resend.

## Workflow

Branch from `develop`. Update docs for behavior changes and bump both manifest
version fields before integration. Use a feature branch for pushes. Agents
never push `main` or `develop`. Remove worktrees only when clean.

Run `node scripts/verify-architecture.mjs` through `bash scripts/check.sh` to
check runtime boundaries, local module resolution, cycles, plugin package
allowlisting, and panel script load order.

OpenCode 2.3.2 loads the local plugin directory through `server.js`. The service
uses the first free loopback port in `39240–39260`. Restart OpenCode after
plugin edits and use the bundled activity endpoint for status and Done tracking.

## Architecture rules

- Keep domain modules free of Chrome, DOM, network, storage, and presentation dependencies.
- Pass external capabilities into application services through factories.
- Keep panel views read-only over supplied state; route state changes through feature presenters.
- Keep message names, payloads, response shapes, and sender authorization stable.
- Load worker modules in manifest order and test with the same runtime format.
- Add behavior tests before extracting code that depends on runtime globals.
- Run `bash scripts/check.sh` after architectural changes.
- Do not add layers without a concrete responsibility and testing benefit.
- Keep domain rules pure. Inject infrastructure capabilities into services and
  repositories with factory arguments; do not add a service locator.
- Keep worker, panel, injected, and plugin module dependencies inside their
  runtime. Preserve classic script order; do not add a bundler or module-worker
  declaration while the worker uses `importScripts()`.
- Put multi-step workflows in focused application services. Keep DOM in views,
  user actions in presenters/controllers, and runtime registration in
  composition roots.
- Preserve message names/payloads/responses, HTTP routes/statuses, storage keys,
  schemas, permissions, plugin path, and data migration behavior.
- Add regression behavior before extracting high-risk logic. Include new
  JavaScript in syntax checks and new plugin files in the package allowlist.
- Review modules above roughly 300 lines and functions above roughly 50 lines.
  Keep cohesive views and coordination together when splitting would weaken
  behavior ownership; document such exceptions.
- Keep first-party production code comment-free. Put architecture rationale in
  `docs/architecture.md`, progress in `docs/refactor-plan.md`, and decisions in
  the append-only `MEMORY.md` history.
- Before integration, run the four preserved verification scripts,
  `bash scripts/check.sh`, plugin package dry run, and `git diff --check`.
