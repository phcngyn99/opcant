# Anno Pro Max install guide

## 1. Load the local OpenCode plugin

From the repository root, link the bundled plugin into your OpenCode config
directory.

```sh
mkdir -p ~/.config/opencode/plugins
ln -sfn "$PWD/plugin" ~/.config/opencode/plugins/opencode-annotate-repo
```

Add the relative path to the existing `plugins` array in
`~/.config/opencode/opencode.jsonc`.

```jsonc
{
  "plugins": ["./plugins/opencode-annotate-repo"]
}
```

OpenCode 2.3.2 loads the plugin directory through `server.js`, which routes to the bundled v2 implementation. Restart OpenCode and open a chat. The plugin binds the first free port from
`39240` through `39260` on `127.0.0.1`. To find instances and check their status,
run:

```sh
for port in $(seq 39240 39260); do
  curl -fsS --max-time 1 "http://127.0.0.1:$port/status" 2>/dev/null && printf '\n'
done
```

Restart OpenCode after changing plugin code so the activity endpoint reports
execution IDs for Done tracking.

The bundled plugin reports the app ID `opencode-chrome-annotation` and includes
`activities` in its status response.

## 2. Load the unpacked extension

1. Open `chrome://extensions` and turn on **Developer mode**.
2. Choose **Load unpacked** and select the checkout containing `manifest.json`.
3. Pin **Anno Pro Max** from the Extensions menu.

Load this checkout to use the interface covered here. The upstream store
extension has separate settings and permissions. Reload the unpacked extension
after changing browser code.

## 3. Review and send feedback

1. Open an HTTP or HTTPS page on the same computer as OpenCode. Click the
   extension icon or press **Alt+Shift+A**.
2. Under **Connect to a chat**, **click a session row** to connect this tab.
   That is how you open/link a chat from the extension UI. Refresh the list if
   needed. Press **Space** in the connected panel to start **Pick**; the button
   also works. Pick may ask for site access. Chrome
   needs screenshot access to capture the page.
3. Click an element or choose **Full screen** for the entire
   visible tab. Choose **Free form** to capture a rectangle.
   Drag to draw the rectangle and dim the rest of the page. Drag inside the
   rectangle to move it. To pick an element with the keyboard, **Tab** to a
   page control and press **Enter**.
4. Write in the on-page note box. **Full screen** places it at bottom center.
   Paste up to three PNG, JPEG, or WebP images (up to 2 MB each) into the note —
   each becomes a numbered pill such as `IMG #1` at the cursor; the pill's
   **×** removes it. Type `@` to mention an element inside the current pick:
   the descendant tree opens, **↑**/**↓** highlight candidates (Enter inserts
   the highlighted one), and type an optional tag, ID, or class to filter.
   Type `@@` and click anywhere on the page to mention an element outside the
   original selection. Hover a mention pill to highlight the element on the
   page. The composer title is the short tag (or Full screen / Area size); hover for
   the full CSS selector. Next to **Add**, the chevron chooses **Main**
   (default) or **Sub** even before you type a note. **Add** / **Enter** queues
   only when the note is non-empty. Sub sessions are created when you **Send**,
   not when you Add. **Shift+Enter** inserts a newline. Use **×** or **Esc** to
   discard the draft.
5. Add more comments, or choose **Done** to exit annotation mode. Open a
   thumbnail if you need to inspect the crop. Click a queued comment to edit it. Autosave keeps the editor open while you
   type. Blur or **Cmd+Enter** or **Ctrl+Enter** ends the edit. **Esc** discards
   changes since the last successful save.
6. Choose **Send** in the panel. A paper plane animates on send when motion is enabled. If delivery
   fails, retry or use **Copy unsent**. Successfully delivered items leave the
   queue. **Send** stays visible and is disabled when there are no unscheduled notes in **To do**.

Menus and controls:

- **Back to chats** disconnects the tab. The old chat's queue remains available
  when you reconnect to that chat.
- **To do**, **In progress**, and **Done** have independent scrolling lists and each has a
  **Clear** button. Counts have no badge fill. Queue rows show a Main/Sub
  target badge.
- While picking, the panel shows a centered **Done** control. The page toolbar
  also uses text **Done**.
- Click an **In progress** card to see the screenshot and full prompt. Collapsed cards preview up to two lines. A spinner marks **Working**, and a clock marks **Queued**. Click a locally queued prompt to edit it before delivery.
- **Done** shows up to ten completed annotations. Use the pencil to edit a prompt. **Resend** queues it with the original screenshot and pasted images. **Esc** or **×** cancels editing, and **Clear** removes completed history.
- While a pick target is locked, **↑** grows the selection to the parent
  element and **↓** selects the child you came from, or the first child.
  Climbs stop at the page root. The step buttons beside the note do the same.
  While a note mention is active, **↑**/**↓** move through the mention
  candidates and **Alt+↑**/**Alt+↓** keep controlling the selection.
- Each target receives one annotation at a time. Main and Sub can work independently. Waiting notes stay in the extension and send as the target becomes free while the connected panel is open. The plugin pushes activity changes to the panel.
- The panel uses a dark theme. The working brain spins faster as the run ages. Reduced motion keeps it still.
- **Alt+Shift+S** starts annotation mode on the connected tab. Rebind shortcuts
  at `chrome://extensions/shortcuts`.

When OpenCode asks for permission in the connected chat, review the action and
resources in the side panel. Choose **Allow once** or **Deny**.

## 4. Verify delivery

Use `chrome_status` in a chat that loaded the plugin, or request `/status` on
its loopback port. Check that the claim names the chat you picked and that
`lastAnnotation.ok` is `true` after sending.

OpenCode receives the comment, page URL and title, viewport size, target
coordinates, and the screenshot attachment. Pasted images arrive as numbered
attachments named `IMG #1`, `IMG #2`, `IMG #3` and are written next to the
screenshot. Element captures also include the
selector, tag, role, visible text, and ARIA label when available. Area captures
identify a viewport rectangle. The status chip shows queued, working, finished,
failed, or cancelled. A header reload control appears when the run finishes
(no “Reloaded” toast). Toolbar action badges are not used.

## 5. Troubleshoot

| Symptom | Check |
|---|---|
| No chats | Check the plugin path, restart OpenCode, and start or reopen a chat. |
| Claim expired | Pick the chat again. Claims expire after five minutes without a refresh. |
| Page cannot be annotated | Use a normal HTTP or HTTPS tab and allow screenshot access when Chrome asks. |
| Send failed | Confirm the chat is still open and the plugin is listening on loopback. Then retry from the queue. |
| No activity chip | Check `/activity` on the plugin's port. Use the bundled v2 plugin for status. |
| Page still shows old content | Use **Reload page** after the agent finishes. |

The sequential delivery flow was exercised on macOS with the installed Chrome extension and a disposable OpenCode 2.3.2 chat.

See the [privacy policy](privacy.html) for storage and data handling.

## Optional browser debugging

For live page inspection, console logs, network requests, and performance traces,
add [Chrome DevTools MCP](https://github.com/ChromeDevTools/chrome-devtools-mcp#getting-started)
to your coding agent's MCP client. Anno Pro Max works without it.
