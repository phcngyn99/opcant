# Anno Pro Max development

Anno Pro Max is a no-build Chrome MV3 side panel and OpenCode plugin. Read
[MEMORY.md](MEMORY.md) before changing architecture. Append decisions to its
history. Run `bash scripts/check.sh` before landing work.

## Layout

| Path | Responsibility |
|---|---|
| `manifest.json`, `background.js` | Extension entry, session discovery, capture, delivery, messages |
| `background/persistence.js` | Claims, durable queues, send history, execution reconciliation, IndexedDB replay |
| `sidepanel.html`, `sidepanel.css` | Panel shell and styles |
| `sidepanel.js`, `sidepanel-picker.js` | Panel state and DOM, chat picker |
| `sidepanel-dev.js` | Standalone preview data and message stubs |
| `injected/` | Pick overlay, selection navigation, DOM metadata |
| `plugin/server.js`, `plugin/v2/index.js` | OpenCode entry and loopback service |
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

OpenCode 2.3.2 loads the local plugin directory through `server.js`. The service
uses the first free loopback port in `39240–39260`. Restart OpenCode after
plugin edits and use the bundled activity endpoint for status and Done tracking.
