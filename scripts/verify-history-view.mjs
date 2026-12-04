import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const sandbox = {};
vm.createContext(sandbox);
vm.runInContext(fs.readFileSync(new URL("../panel/done-view.js", import.meta.url), "utf8"), sandbox);
vm.runInContext(fs.readFileSync(new URL("../panel/history-view.js", import.meta.url), "utf8"), sandbox);
function h(tag, props = {}, children = []) {
  const item = {
    tag,
    props,
    children: [],
    appendChild(child) { this.children.push(child); }
  };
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
function collect(root, predicate, results = []) {
  if (predicate(root)) results.push(root);
  for (const child of root.children || []) collect(child, predicate, results);
  return results;
}
const calls = [];
const done = Array.from({ length: 12 }, (_, index) => ({
  attemptId: `done-${index}`,
  completedAt: index + 1,
  timestamp: index + 1,
  status: "sent",
  totalCount: 1,
  snapshots: [{ id: `entry-${index}`, comment: `Prompt ${index}`, tag: "button" }]
}));
const state = {
  done,
  doneOpen: true,
  doneBusy: false,
  doneShots: {},
  doneShotErrors: {},
  editingDoneId: null,
  editingDoneEntryId: null,
  editDonePrompt: "Edited prompt",
  history: [{
    attemptId: "attempt-1",
    timestamp: Date.now() - 300000,
    status: "sent",
    totalCount: 1,
    sentCount: 1,
    entryIds: ["entry-working"],
    snapshots: [{ id: "entry-working", comment: "Work now", tag: "button" }],
    targetSessionIds: ["main"],
    targetExecutionIds: { main: { instanceId: "server", executionId: 1 } },
    executionStates: { main: { instanceId: "server", executionId: 2, state: "working" } }
  }],
  historyOpen: true,
  openAttemptId: null,
  queue: [{ id: "waiting", comment: "Later", targetMode: "subagent", waitingToSend: true }],
  claim: { sessionId: "main" },
  pending: false,
  copying: false
};
const view = sandbox.createHistoryView({
  h,
  icon: (name) => ({ icon: name, children: [] }),
  state,
  promptView: {
    promptDisplayNodes: (text) => [{ text, children: [] }],
    entryPromptText: (entry) => entry.comment || "No comment",
    readDonePrompt: () => "Edited prompt"
  },
  queueView: {
    queueCommentNode: (entry) => ({ tag: "textarea", props: { text: entry.comment }, children: [] }),
    queueTargetModeLabel: (entry) => entry.targetMode === "subagent" ? "Sub" : "Main"
  },
  sectionToggleNode: (section, open) => ({ section, open, children: [] }),
  motionCardAttrs: (section, ids) => ({ section, ids }),
  formatRelative: () => "5m",
  todoEntries: () => state.queue.filter((entry) => !entry.waitingToSend),
  donePresenter: {
    startEdit: (...args) => calls.push(["edit", ...args]),
    setPrompt: (...args) => calls.push(["prompt", ...args]),
    cancelEdit: () => calls.push("cancel-edit"),
    resend: () => calls.push("resend")
  },
  actions: {
    clearHistory: (doneOnly) => calls.push(["clear", doneOnly]),
    clearHistoryAttempt: (attempt) => calls.push(["clear-attempt", attempt.attemptId]),
    retry: () => calls.push("retry"),
    removeQueued: (id) => calls.push(["remove", id]),
    preview: (image) => calls.push(["preview", image]),
    toggleAttempt: (id, expanded) => calls.push(["toggle", id, expanded])
  }
});

const doneNode = view.doneNode();
assert.equal(find(doneNode, (item) => item.props?.className === "count quiet").props.text, "10");
assert.equal(find(doneNode, (item) => item.props?.className?.includes("list cards")).children.length, 10);
assert.equal(view.recentDoneRecords(done)[0].attempt.attemptId, "done-11");
find(doneNode, (item) => item.props?.attrs?.["aria-label"]?.startsWith("Edit prompt"))
  .props.on.click();
find(doneNode, (item) => item.props?.text === "Clear").props.on.click();
assert.equal(calls[0][0], "edit");
assert.deepEqual(calls[1], ["clear", true]);

const multiDone = {
  attemptId: "multi-done",
  completedAt: 20,
  status: "sent",
  totalCount: 2,
  snapshots: [
    { id: "multi-a", comment: "First" },
    { id: "multi-b", comment: "Second" }
  ]
};
const splitDone = view.recentDoneRecords([multiDone]);
assert.deepEqual(Array.from(splitDone, (item) => item.snapshots[0].id), ["multi-a", "multi-b"]);
assert.equal(splitDone[0].attempt, splitDone[1].attempt);

const priorHistory = state.history;
state.queue.push({ id: "failed-todo", comment: "Failed", waitingToSend: false });
state.history = [
  {
    attemptId: "queued-attempt",
    timestamp: Date.now(),
    status: "sent",
    sentCount: 1,
    totalCount: 1,
    entryIds: ["queued-entry"],
    snapshots: [{ id: "queued-entry", comment: "Waiting" }],
    targetSessionIds: ["main"],
    targetExecutionIds: { main: { instanceId: "server", executionId: 5 } }
  },
  {
    attemptId: "partial-attempt",
    timestamp: Date.now(),
    status: "partial",
    sentCount: 1,
    totalCount: 2,
    entryIds: ["waiting"],
    snapshots: [{ id: "partial-entry", comment: "Partial" }],
    error: "One item failed"
  },
  {
    attemptId: "failed-attempt",
    timestamp: Date.now(),
    status: "failed",
    sentCount: 0,
    totalCount: 1,
    entryIds: ["failed-todo"],
    snapshots: [{ id: "failed-entry", comment: "Failed" }],
    error: "Delivery failed"
  }
];
const deliveryStates = view.historyNode();
assert.equal(find(deliveryStates, (item) => item.props?.className === "history-mark sent").children[0].icon, "clock");
assert.equal(find(deliveryStates, (item) => item.props?.className === "history-mark partial").children[0].props.text, "~");
assert.equal(find(deliveryStates, (item) => item.props?.className === "history-mark failed").children[0].props.text, "!");
assert.equal(find(deliveryStates, (item) => item.props?.className === "history-error").props.text, "One item failed");
state.history = priorHistory;
state.queue.pop();

const progress = view.historyNode();
assert.equal(find(progress, (item) => item.props?.className === "count quiet").props.text, "2");
const workingRow = find(progress, (item) => item.props?.className?.includes("history-item sent"));
assert.ok(workingRow);
assert.ok(find(workingRow, (item) => item.props?.className === "history-summary history-toggle"));
assert.ok(find(workingRow, (item) => item.props?.className === "history-mark working"));
find(workingRow, (item) => item.props?.className?.includes("history-toggle")).props.on.click({ target: { closest: () => null } });
assert.equal(calls.at(-1)[0], "toggle");
const queuedRow = find(progress, (item) => item.props?.className === "history-item");
assert.ok(find(queuedRow, (item) => item.props?.className === "history-mark queued"));
assert.equal(find(queuedRow, (item) => item.props?.className === "history-meta").props.text, "Queued · Sub");
find(progress, (item) => item.props?.attrs?.["aria-label"] === "Remove queued annotation: Later").props.on.click();
assert.deepEqual(calls.at(-1), ["remove", "waiting"]);

assert.equal(collect(doneNode, (item) => item.props?.attrs?.["aria-label"]?.startsWith("Edit prompt")).length, 10);
assert.equal(view.annotationExecutionLabel(done[0], done[0].snapshots[0], "main"), "Queued");
const failed = { status: "failed", entryIds: ["waiting"] };
const unrelatedFailure = { status: "failed", entryIds: ["other"] };
const partial = { status: "partial", entryIds: ["waiting"] };
assert.deepEqual(view.visibleProgressHistory([failed, unrelatedFailure, partial], [{ id: "waiting" }]), [failed, partial]);
const activeEntries = [{ id: "main-a" }, { id: "sub", targetMode: "subagent" }, { id: "main-b" }, { id: "main-c" }];
const activeAttempt = {
  snapshots: activeEntries,
  targetSessionIds: ["main", "sub"],
  targetExecutionIds: { main: { instanceId: "server", executionId: 3 }, sub: { instanceId: "server", executionId: 8 } },
  executionStates: { main: { instanceId: "server", executionId: 5, state: "working" } }
};
assert.deepEqual(activeEntries.map((entry) => view.annotationExecutionLabel(activeAttempt, entry, "main")),
  ["Awaiting confirmation", "Queued", "Working", "Queued"]);
activeAttempt.executionStates.main.state = "between";
assert.equal(view.annotationExecutionLabel(activeAttempt, activeEntries[2], "main"), "Awaiting confirmation");

process.stdout.write("History view contracts passed\n");
