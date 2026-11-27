# Anno Pro Max

Chrome side panel for OpenCode. Pick a chat, annotate the page, send cropped
screenshots and context into that session.

Repo `opcant` is a GPL-3.0 fork of the
[OpenCode Annotate extension](https://github.com/eagleeyejack/opencode-chrome-annotation-extension).

Current extension version: **1.17.31**.

Paste up to three PNG, JPEG, or WebP images (up to 2 MB each) into a Pick note.
Each image adds a numbered pill at the cursor and travels with the original screenshot;
the chat receives them as `IMG #1`, `IMG #2`, `IMG #3`.
Restart OpenCode after updating the plugin.

The chat picker marks active sessions as **Working** and lists them first.

Press Space in the connected side panel to start Pick. In a note, type `@`
to mention an element inside the current pick. Use Up and Down to highlight
elements, then press Enter to insert the highlighted mention. Type `@@` and click anywhere
on the page to mention another element while keeping the original selection.

In the Pick composer, the Up and Down step buttons select the parent or a
child. Down returns to the child you came from, or the first child. The composer stays in place while stepping between elements.

Send delivers one annotation at a time per target. Main and Sub can run independently. Notes for a busy
target stay queued and retry automatically while the connected panel is open.

After picking a target, expand **Selection details** for the page URL, selector, DOM
path, role, text, and viewport bounds when available. While the target is locked,
`↑` grows the selection to the parent element and `↓` selects the child you came
from, or the first child — climbs stop at the page root. While a note mention is
active, `↑`/`↓` move through the mention candidates and `Alt+↑`/`Alt+↓` keep
controlling the selection. The crop, selector, DOM path, and bounds follow the
current selection.

The annotation queue, in-progress items, and done history survive a browser
restart. Data is removed when the user clears or deletes it, or automatically
when the OpenCode session is gone.

Click a chat to connect and start Pick. Drag the note composer by its header or move the Pick toolbar by its grip.
For an element pick, the chevron opens its descendant tree. Type `@` and an optional tag, ID, or class to filter the
tree. Choose a row or click the element on the page to insert a selector
relative to the original pick. The composer shows compact pills such as
`@button-2` and sends the full selector with the note. Hover over a pill to highlight
the element and show its selector and size. Open **CSS** to inspect computed
styles for the picked element or a row selected while browsing the tree.

## Install

1. Link the plugin:

   ```sh
   mkdir -p ~/.config/opencode/plugins
   ln -sfn "$PWD/plugin" ~/.config/opencode/plugins/opencode-annotate-repo
   ```

2. Add `"./plugins/opencode-annotate-repo/v2/index.js"` to `plugins` in
   `~/.config/opencode/opencode.jsonc`. Restart OpenCode and open a chat.

3. `chrome://extensions` → Developer mode → **Load unpacked** → this checkout.
   Pin **Anno Pro Max**.

Full checks: [docs/install-guide.md](docs/install-guide.md).  
Privacy: [docs/privacy.html](docs/privacy.html).

## Open a chat from the extension

**Yes.** In the side panel under **Connect to a chat**, click a session row.
That sends `connect_tab_to_session` and links the active tab to that OpenCode
chat. No extra “open session” button is required.

- After connect, header shows the session name and **Back to chats**.
- Hover a row and click **×** to close that OpenCode session (`close_session`).
- Refresh the list with the header refresh control.
- **Alt+Shift+A** opens the panel. **Alt+Shift+S** opens panel and starts Pick
  when already connected.

You still need OpenCode running locally with the plugin (ports `39240`–`39260`).
The extension cannot start OpenCode itself.

## Annotate a page

1. Open the side panel and **click a chat row** to connect.
2. **Pick** — page toolbar: Pick / Full screen / Free form / **Done**.
3. Select element, area, or full screen. Composer shows a short tag (or
   Full screen / Area size). Full CSS selector is on the target **tooltip**;
   in the panel, click the element chip to **copy** it.
4. Write a note (optional before choosing mode). Chevron next to **Add** sets
   target **Main** (default) or **Sub**. Mode works with an empty note; **Add**
   stays disabled until the note has text. The dropdown shows the selected mode beside its chevron. Add fills the remaining width.
5. Review **To do** (always shown; Main/Sub badge on each row). Edit comments
   inline. **Send** (text only, bottom bar) creates a shared subagent when any
   row is Sub, then delivers.
6. **In progress** stays visible. Task cards preview up to two lines. Click a To do prompt to edit it, expand an In progress batch for details, or use the Done pencil to open its prompt.
7. **Done** shows up to 10 annotations, newest completion first. Its **Clear** button removes completed history.
   Edit a completed prompt with the pencil beside its title. Each delivered annotation has its own card. A spinner marks the active execution and a clock marks queued work. Resend it with its original
   screenshot using the **Resend** button under the prompt field. The
   main **Send** button stays visible below the task lists. A paper plane launches on Send,
   and cards animate between sections when motion is enabled. Each task section scrolls independently with hidden scrollbars. Task cards and the Done prompt editor show compact mention and image pills.
   Send and Resend queue work when the target chat is busy or the same target has a running
   batch. Waiting notes appear under **In progress** with a clock until sent. Click a queued prompt to edit it before delivery. OpenCode pushes activity updates to the open panel. Polling covers older plugins and missed events.

While picking, page scrolling is locked and the panel shows a centered **Done** button. Composer and mode
menu clamp to the viewport on small screens. To do and In progress have
chevrons, plain counts, and **Clear**. Failed sends keep unsent items for
retry. Dark is the default; the footer theme button switches light and dark.

## Develop

```sh
for file in background.js sidepanel.js sidepanel-picker.js sidepanel-dev.js injected/*.js plugin/v2/index.js; do
  node --check "$file" || exit 1
done
node scripts/verify-send-loss-proof.mjs
node scripts/verify-done-replay.mjs
node scripts/verify-selection-hierarchy.mjs
python3 -m http.server 4180
```

Preview: `http://127.0.0.1:4180/sidepanel.html`  
Also `?activity=working|done|failed`.

Reload the extension after browser-code changes. Restart OpenCode after plugin
changes. Bump `manifest.json` `version` / `version_name` on shippable UI fixes.

## License

GPL-3.0. See [LICENSE](LICENSE).

## Optional browser debugging

Anno Pro Max uses its Chrome extension and OpenCode plugin to capture and send
annotations. For browser debugging alongside annotations, install
[Chrome DevTools MCP](https://github.com/ChromeDevTools/chrome-devtools-mcp#getting-started)
in your coding agent's MCP client. It lets the agent inspect the live page,
console, network requests, and performance traces. Anno Pro Max works without it.

The working brain icon uses rendered turntable frames from the [Innerscene Brain model](https://www.innerscene.com/tools/library/3d-parts/brain-10d8f88f), released under CC0. The frames ship with the extension. The brain starts at one turn every four seconds and accelerates each second, reaching two turns per second after three minutes and continuing to accelerate.
