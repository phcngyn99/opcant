# opcant · Codex Annotate

Annotate a live page in Chrome and send the feedback to the OpenCode chat you
choose. Each comment includes a cropped screenshot and page context. Element
selections include a selector. Area selections include viewport coordinates.

opcant is an independent GPL-3.0 fork of the
[OpenCode Annotate extension](https://github.com/eagleeyejack/opencode-chrome-annotation-extension).
It uses a Codex-inspired workflow and connects to OpenCode.

## Install

1. From this checkout, link the plugin to OpenCode.

   ```sh
   mkdir -p ~/.config/opencode/plugins
   ln -sfn "$PWD/plugin" ~/.config/opencode/plugins/opencode-annotate-repo
   ```

2. Add `"./plugins/opencode-annotate-repo/v2/index.js"` to the `plugins` array
   in `~/.config/opencode/opencode.jsonc`. Restart OpenCode.
3. Open `chrome://extensions`, enable **Developer mode**, and **Load unpacked**.
   Select this checkout and pin **Codex Annotate**.

See the [install guide](docs/install-guide.md) for checks and troubleshooting.
See the [privacy policy](docs/privacy.html) for permissions and storage.

## Annotate a page

1. Open the side panel and pick an OpenCode chat.
2. Choose **Pick**. Click an element or press **Tab**
   to focus a page control and **Enter** to select it. Choose **Full screen**
   to capture the entire visible tab. Choose **Free form** to capture a rectangle.
   Drag to draw the rectangle. The surrounding page dims. Drag inside the
   rectangle to move it.
3. Write in the on-page note box. For **Full screen**, it opens at bottom center. **Add** or **Enter** saves to the queue and
   keeps annotation mode active. **Shift+Enter** inserts a newline.
4. Use **×** to discard a draft. Choose **Done** to leave annotation mode.
   **Esc** discards the current draft first, then exits annotation mode.
5. Review the queue and choose **Send**. The button stays visible while
   connected and is disabled when the queue is empty.
   Click a thumbnail to enlarge it. **Esc** closes the preview and returns focus.
   Click a comment to edit it. Autosave keeps the editor open during typing. Edits save after 700 ms, on blur, or on
   **Cmd+Enter** or **Ctrl+Enter**. **Esc** discards an edit.

Click a **Sent** row to expand or collapse its comment and target details.
Recent screenshots can be opened while the panel stays open. While the chat is
working, the newest sent row shows a spinner.

OpenCode permission requests for the connected chat appear in the side panel.
Choose **Allow once** or **Deny**. Restart OpenCode after updating the plugin.

Send waits for pending queue edits to save. Failed sends keep unsent comments and screenshots for retry. The queue menu
offers **Clear queue**. Dark is the default. Use the theme button to switch to light. The connected chat shows activity and a reload button
when OpenCode finishes.

- **Alt+Shift+A** opens the panel.
- **Alt+Shift+S** opens the panel and starts annotation mode on a connected tab.
- Change bindings in `chrome://extensions/shortcuts`.

## Develop

```sh
for file in background.js sidepanel.js sidepanel-picker.js sidepanel-dev.js injected/*.js plugin/v2/index.js; do
  node --check "$file" || exit 1
done
node scripts/verify-send-loss-proof.mjs
python3 -m http.server 4180
```

Open `http://127.0.0.1:4180/sidepanel.html` for the mock picker or add
`?activity=done`, `?activity=working`, or `?activity=failed` for connected states.
The standalone preview uses fake data. Use the unpacked Chrome extension and
a running OpenCode plugin to test real screenshots and delivery.

Reload the extension after changing browser code. Restart OpenCode after
changing the plugin.

## License

GPL-3.0. See [LICENSE](LICENSE) and the [plugin README](plugin/README.md).
