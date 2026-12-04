import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const sandbox = {};
vm.createContext(sandbox);
vm.runInContext(fs.readFileSync(new URL("../panel/queue-view.js", import.meta.url), "utf8"), sandbox);

function h(tag, props = {}, children = []) {
  return {
    tag,
    props,
    children: [],
    appendChild(child) { this.children.push(child); },
    ...(Array.isArray(children) ? { initialChildren: children } : {})
  };
}
function node(tag, props = {}, children = []) {
  const item = h(tag, props);
  for (const child of children || []) if (child) item.appendChild(child);
  return item;
}
function find(root, predicate) {
  if (predicate(root)) return root;
  for (const child of root.children || []) {
    const match = find(child, predicate);
    if (match) return match;
  }
  return null;
}
const calls = [];
const state = {
  queue: [{ id: "q1", comment: "Review this", targetMode: "subagent", tag: "button", selector: "#target", hasScreenshot: true }],
  queueOpen: true,
  queueShots: { q1: "data:image/png;base64,AA" },
  editingQueueId: null,
  editComment: "",
  editHeight: 44,
  pending: false,
  sendFailed: { sent: 0, failed: 1, error: "offline" },
  copying: false
};
const view = sandbox.createQueueView({
  h: node,
  icon: (name) => ({ icon: name, children: [] }),
  state,
  todoEntries: () => state.queue.filter((entry) => !entry.waitingToSend),
  sectionToggleNode: (name, open) => ({ name, open, children: [] }),
  motionCardAttrs: (section, ids) => ({ section, ids }),
  promptDisplayNodes: (text) => [{ text, children: [] }],
  actions: {
    clearQueue: () => calls.push("clear"),
    copyUnsent: () => calls.push("copy"),
    removeQueued: (id) => calls.push(["remove", id]),
    startQueueEdit: (entry) => calls.push(["edit", entry.id]),
    cancelQueueEdit: () => calls.push("cancel"),
    saveQueueEdit: () => calls.push("save"),
    inputQueueEdit: (event) => calls.push(["input", event.target.value]),
    blurQueueEdit: (event) => calls.push(["blur", event.target.value]),
    preview: (image) => calls.push(["preview", image])
  }
});

const root = view.queueNode();
assert.equal(find(root, (item) => item.props?.className === "section-head").children[1].children[0].props.text, "To do");
assert.equal(find(root, (item) => item.props?.className === "count quiet").props.text, "1");
assert.equal(find(root, (item) => item.props?.className === "send-failure-text").props.text, "Send failed (0 of 1 delivered): offline.");
assert.equal(find(root, (item) => item.props?.className?.includes("queue-mode-sub")).props.text, "Sub");
assert.equal(find(root, (item) => item.props?.className === "queue-meta").props.attrs.title, "#target");
assert.equal(view.queueTargetModeLabel(state.queue[0]), "Sub");

const preview = find(root, (item) => item.props?.className === "queue-shot-btn");
preview.props.on.click();
const edit = find(root, (item) => item.props?.className === "queue-comment");
edit.props.on.click();
const remove = find(root, (item) => item.props?.attrs?.["aria-label"] === "Remove queued annotation 1");
remove.props.on.click();
assert.deepEqual(calls, [["preview", "data:image/png;base64,AA"], ["edit", "q1"], ["remove", "q1"]]);

state.queue = [];
const empty = view.queueNode();
assert.equal(find(empty, (item) => item.props?.attrs?.role === "status").props.text, "We're good");

process.stdout.write("Queue view contracts passed\n");
