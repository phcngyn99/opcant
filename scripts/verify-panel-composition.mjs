import assert from "node:assert/strict";
import fs from "node:fs";

const panel = fs.readFileSync(new URL("../sidepanel.js", import.meta.url), "utf8");
const headerView = fs.readFileSync(new URL("../panel/linked-header-view.js", import.meta.url), "utf8");
for (const name of [
  "clearHistory",
  "clearHistoryAttempt",
  "reloadPage",
  "showQueuePreview"
]) {
  assert.match(panel, new RegExp(`function\\s+${name}\\s*\\(`), `panel defines ${name} before wiring consumers`);
}
for (const name of ["panelHeaderNode", "linkedChatNode", "activityNode", "activityStale", "syncActivityTitle", "updateActivityClock"])
  assert.match(headerView, new RegExp(`function\\s+${name}\\s*\\(`), `header view defines ${name}`);
assert.match(panel, /createLinkedHeaderView\(\{[\s\S]*?brainPlaybackRate,[\s\S]*?documentApi:[\s\S]*?reloadPage:[\s\S]*?disconnectTab:/,
  "header view receives explicit rendering and action dependencies");
assert.ok(/createPanelActivityMonitor\(\{[\s\S]*?windowApi:\s*window/.test(panel),
  "activity monitor receives the window event target");
assert.ok(/createPanelSelectionView\(\{\s*h,\s*formatRect\s*\}\)/.test(panel),
  "selection view receives rendering and formatting dependencies");
assert.ok(/createPanelPermissionPresenter\(\{[\s\S]*?isHidden:[\s\S]*?sendToBackground:[\s\S]*?render:[\s\S]*?toast:/.test(panel),
  "permission workflow receives runtime and UI effects explicitly");
assert.ok(/refreshPermissions:\s*permissionPresenter\.refreshPermissions/.test(panel),
  "activity monitor uses the permission presenter");
assert.ok(/selectionView\.selectionNode\(\{[\s\S]*?onCopyPath:[\s\S]*?onDiscard:[\s\S]*?onPreview:/.test(panel),
  "selection view receives actions through explicit callbacks");
assert.doesNotMatch(panel, /queueEditSave/);
assert.doesNotMatch(panel, /await\s+saveQueueEdit\s*\(/);

process.stdout.write("Panel composition contracts passed\n");
