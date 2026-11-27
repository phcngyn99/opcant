# AGENTS.md — opcant (product: Anno Pro Max)

Chrome MV3 side panel and OpenCode plugin. Product name in the UI is
**Anno Pro Max**. Annotate an element or area on the page, then send the cropped
screenshot and context to a local OpenCode chat.

Long-lived decisions live in [MEMORY.md](MEMORY.md). Read it before changing
architecture. Append to it; never rewrite history there.

## Layout

| Path | What |
|---|---|
| `manifest.json`, `background.js` | Service worker: discovery, claims, capture, queue, messages |
| `sidepanel.html` | Markup shell and all CSS (inline `<style>`) |
| `sidepanel.js` | Panel render and state |
| `sidepanel-picker.js` | Chat picker |
| `sidepanel-dev.js` | Fake data for the standalone preview |
| `injected/` | Element selection and crop helpers |
| `plugin/v2/index.js` | Forked plugin: HTTP server, `/activity`, `running` flag |
| `vendor/astryx/` | Astryx neutral theme, verbatim, MIT |
| `docs/install-guide.md` | Full install walkthrough |

## Commands

```bash
for file in background.js sidepanel.js sidepanel-picker.js sidepanel-dev.js injected/*.js plugin/v2/index.js; do
  node --check "$file" || exit 1
done
node scripts/verify-send-loss-proof.mjs          # must pass all cases
node scripts/verify-done-replay.mjs              # must pass all cases
node scripts/verify-done-ui.mjs                  # must pass all cases
node scripts/verify-selection-hierarchy.mjs      # must pass all cases
python3 -m http.server 4180                      # preview, from repo root
```

Preview: `http://127.0.0.1:4180/sidepanel.html?activity=done`
Also `?activity=working`, `?activity=failed`, and no query for the picker.

## Hard constraints

- No React, no bundler, no build step. MV3 blocks remote scripts and fonts.
- No remote assets. UI icons are inline SVG, chat avatars are emoji, and the
  manifest points to white pick-crosshair toolbar icons (transparent PNG).
- Styles use Astryx tokens only: `--color-*`, `--spacing-*`, `--radius-*`,
  `--shadow-*`, `--font-*`. No hex literals in `sidepanel.html`.
- One palette. Light and dark resolve through `light-dark()`. Do not add a second
  dark block.
- Edges are `box-shadow` rings, not `border`. Only status dots are fully round.
- `sidepanel.js` owns the DOM. If you rename a class, rename it in the file that
  builds it, in both places.
- Keep text concise: `Add`, `Send`, back arrow. No helper copy that the UI
  already implies.

## Behaviour that must not regress

- Queue survives a failed send; retry and copy-unsent stay possible.
- Queue editing autosaves (700 ms), blur saves, `Esc` discards, `Cmd+Enter` saves.
- Activity chip states: queued, working, done, failed, cancelled. Terminal states
  show no relative time.
- Reload pill appears only when a run finishes.
- The panel uses a dark theme.
- Picker: click a session row to connect (`connect_tab_to_session`). That is
  how the extension opens/links a chat. Sort running chats first. Do not gray
  rows out.
- Add target modes: **Main** (default) and **Sub** only. Stored on queue as
  `targetMode`. Create sub at Send only (`/session/ensure-target`). One shared
  target per mode per Send. Never fall back Sub posts to Main.
- Mode chevron is enabled as soon as a target is locked (empty note OK). **Add**
  requires non-empty note. The dropdown shows Main/Sub beside its chevron. **Add** fills
  the remaining composer width.
- Composer title = short tag / Full screen / Area. Full selector is `title`
  tooltip; panel element chip copies selector on click.
- **To do** and **In progress** always render (empty copy when empty). Section
  chevrons stay. Counts have no badge background. Both use a **Clear** text
  button. Rows show Main/Sub mode badge.
- While picking, panel shows centered **Done** only (no “Pick on page”).
- `Clear` to-do / in-progress refresh state after draining. `Copy unsent`
  remains available after failed delivery. Send stays visible while connected
  (text label only, no plane icon).
- Task cards preview up to two lines. Expand an In progress card for the screenshot and full prompt.
- Header stays one line at 340px. No toolbar action badge overlays on the logo.
- Composer, toolbar, and mode menu clamp to the viewport (narrow/short screens).

## Background messages

`panel_get_state`, `panel_visibility`, `panel_start_annotation`,
`panel_submit_annotation`, `panel_cancel_selection`, `refresh_sessions`,
`connect_tab_to_session`, `disconnect_tab`, `send_queued_annotations`,
`clear_queue`, `remove_queued_annotation`, `queue_shots`, `update_queue`,
`clear_history`, `close_session`, `selection_pick`, `selection_cancel`.

Add a type to `MESSAGE_TYPE` in `background.js` or it is silently ignored.

## Plugin

- Symlinked as `~/.config/opencode/plugins/opencode-annotate-repo` →
  `<repo>/plugin`.
- Config: `"./plugins/opencode-annotate-repo"`. OpenCode 2.3.2 expects a directory and loads its `server.js` entry point.
- Restart OpenCode after plugin edits. Without `/activity`, the panel still works
  but shows no status and hides close-inactive.
- Ports `39240-39260`, first free wins. Browser and OpenCode must share
  `localhost`.

## Traps

- `chrome.tabs.captureVisibleTab` allows ~2 calls/sec per window and needs
  `<all_urls>` or `activeTab`; `activeTab` drops on navigation. That is why the
  extension asks for broad site access.
- Do not capture twice per annotation: reuse `session.previewUrl`.
- Worktrees live in `$TMPDIR`; the finalize script removes clean ones only.
- Never push `main` or `develop` from an agent session; use a feature branch.
- Keep project code comment-free. Record design decisions in the docs.

## Workflow

1. Branch from `develop`: `git checkout -b feature/<thing>`
2. Change code, run the checks above
3. Update `README.md` when behaviour changes
4. Append anything worth remembering to `MEMORY.md`
5. Bump `manifest.json` `version` + `version_name` before merge/finish
   (semver: patch UI/fix, minor feature, major break). Chrome needs a new
   version string to show a reload as a real update.
6. PR into `develop`; promote `develop` → `main`

## When adding a feature

- Panel state lives in `state`, rendering in `build*Node()` functions.
- `h()` removes attributes whose value is `false`, `null` or `undefined`, sets
  `true` to the empty string. Passing `disabled: false` is safe; stringifying it
  would disable the control.
- Prefer progressive disclosure: one primary action, the rest behind `…`.
- Every new control needs an accessible name and a visible focus ring.
- If it adds a background message, add it to `MESSAGE_TYPE` and to the dev stub
  in `sidepanel-dev.js` so the preview keeps working.
