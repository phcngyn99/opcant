import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const scope = {};
vm.createContext(scope);
vm.runInContext(fs.readFileSync(new URL("../panel/linked-header-view.js", import.meta.url), "utf8"), scope);

function createHarness() {
  const state = {
    claim: { sessionLabel: "Client feedback" },
    activity: { state: "working", since: new Date().toISOString(), detail: "Working on task" },
    activityFresh: true,
    tab: { id: 12 }
  };
  const calls = [];
  const h = (tag, props = {}, children = []) => ({ tag, props, children });
  const icon = (name) => ({ tag: "icon", name });
  const dependencies = {
    state,
    h,
    icon,
    splitSessionTitleParts: (text) => [{ text, sep: "" }],
    activityLabels: { working: "Working", done: "Done", failed: "Failed" },
    activityIcons: { done: "check", failed: "alert" },
    brainPlaybackRate: () => 7,
    documentApi: { title: "", querySelector: () => null },
    reloadPage: () => calls.push("reload"),
    disconnectTab: () => calls.push("disconnect")
  };
  const view = scope.createLinkedHeaderView(dependencies);
  return { calls, dependencies, h, state, view };
}

{
  const { state, view } = createHarness();
  const status = view.activityNode();
  assert.equal(status.props.className, "status");
  assert.equal(status.props.attrs["aria-label"], "Working");
  assert.equal(status.props.attrs["aria-live"], "polite");
  assert.equal(status.props.attrs.title, "Working on task");
  assert.equal(status.props.attrs["data-fresh"], "true");
  assert.equal(status.children[0].props.className, "status-glyph working-glyph");
  state.activity = { state: "done", since: new Date(Date.now() - 601000).toISOString() };
  assert.equal(view.activityNode(), null);
}

{
  const { dependencies, state } = createHarness();
  const animation = { animationName: "brain-turn", playbackRate: 1, updatePlaybackRate(rate) { this.playbackRate = rate; } };
  const brain = { getAnimations: () => [animation] };
  const status = { querySelector: () => brain, remove() { this.removed = true; } };
  const documentApi = { title: "", querySelector: () => status };
  const clockView = scope.createLinkedHeaderView({
    ...dependencies,
    state,
    documentApi
  });
  clockView.updateActivityClock();
  assert.equal(animation.playbackRate, 7);
  state.activity = { state: "done", since: new Date(Date.now() - 601000).toISOString() };
  clockView.updateActivityClock();
  assert.equal(status.removed, true);
  state.claim = null;
  clockView.syncActivityTitle();
  assert.equal(documentApi.title, "Anno Pro Max");
}

{
  const { state, view } = createHarness();
  const connected = view.linkedChatNode();
  assert.equal(connected.props.className, "chat-header");
  const actions = connected.children[0].children[1];
  assert.equal(actions.children.length, 2);
  assert.equal(actions.children[0].children.length, 0);
  assert.equal(actions.children[1].children[0].props.attrs["aria-label"], "Back to chats");
  state.activity = { state: "done" };
  const finished = view.linkedChatNode();
  assert.equal(finished.children[0].children[1].children[0].children[0].props.attrs["aria-label"], "Reload the page");
}

process.stdout.write("Linked header view contracts passed\n");
