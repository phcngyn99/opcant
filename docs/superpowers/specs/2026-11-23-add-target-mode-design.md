# Add target mode design

Historical decision from November 23, 2026.

Choose a destination when adding a note. Main keeps the connected chat.
Sub creates a child chat on Send and preserves the Main claim. The initial
design also considered Fork. The shipped composer offers Main and Sub.

Queue records carry `targetMode` and default to Main for older data. The mode
menu is available once the selection locks. Add fills the remaining width.
The delivery path resolves the Sub target through `/session/ensure-target` and
records its activity identity. A missing Sub target leaves the note queued.
Keeping target creation at Send prevents abandoned drafts from creating chats.

See the [implementation record](../plans/2026-11-23-add-target-mode.md) and
[current usage](../../install-guide.md).
