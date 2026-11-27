# Anno Pro Max OpenCode plugin

The bundled plugin connects the Chrome extension to a local OpenCode chat. The
current extension workflow uses the OpenCode 2 entry point at `server.js`, which loads `v2/index.js`.

See the [install guide](../docs/install-guide.md) to link this checkout into
OpenCode and load the extension. Restart OpenCode after changing the plugin.
The package also retains its upstream OpenCode 1 entry point.

## What the plugin does

- Serves status, session discovery, claims, and activity on loopback ports
  `39240-39260`.
- Accepts individual annotations. The extension holds additional notes locally until the preceding execution for that target finishes. The plugin pushes activity changes on `/activity/events` and reports execution state on `/activity`.
- Attaches an element crop, rectangle crop, or full visible-tab screenshot and includes the comment, page URL and title,
  viewport, and target. Element prompts include DOM metadata. Area prompts
  include the rectangle and screenshot. Full-screen prompts include the
  visible tab and its viewport dimensions.
- Writes screenshots and pasted images into an annotation directory under `XDG_RUNTIME_DIR` or the
  operating system's temporary directory. It prunes images older than seven
  days on startup.
- Exposes the `chrome_status` tool so you can inspect the listening port,
  connection claims, and last annotation result.

The extension sends to a local OpenCode process over HTTP. OpenCode may pass
prompts and attachments to the model provider configured for that chat.

## License

GPL-3.0. Based on the
[upstream OpenCode annotation plugin](https://github.com/eagleeyejack/opencode-chrome-annotation),
originally by [JodusNodus](https://github.com/JodusNodus/opencode-chrome-annotation).
