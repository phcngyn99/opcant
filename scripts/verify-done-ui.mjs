import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const panel = fs.readFileSync(new URL("../sidepanel.js", import.meta.url), "utf8");
const panelCss = fs.readFileSync(new URL("../sidepanel.html", import.meta.url), "utf8");
const composer = fs.readFileSync(new URL("../injected/selection.js", import.meta.url), "utf8");

assert.ok(panel.includes("done: []"), "panel state tracks completed batches");
assert.ok(panel.includes("function doneNode()"), "panel renders a Done section");
assert.ok(panel.includes('type: "resend_done_annotation"'), "Done editor resends selected batch");
assert.ok(panel.includes('type: "done_shots"'), "Done details load saved screenshots");
assert.ok(panel.includes('"aria-label": `Edit prompt for'), "pencil control has an accessible name");
assert.ok(panel.includes("Original screenshot unavailable. Resend is disabled."), "missing screenshot explains disabled resend");
assert.ok(panel.includes('"aria-label": editing ? "Cancel prompt edit"'), "Done editor has an accessible cancel control");
assert.ok(panel.includes('text: state.doneBusy ? "Resending…" : "Resend"'), "editor exposes a Resend action");
assert.ok(panel.includes("editing && state.doneShots[key] ? sentPreviewNode(state.doneShots[key], \"Enlarge original screenshot\") : null") && panel.includes("editing\n            ? donePromptEditor(entry)") && panel.includes(": null,\n          editing && state.doneShotErrors[key]"), "Done card hides duplicate prompt details until editing");
assert.match(panel, /const scrollTop = document\.scrollingElement\?\.scrollTop[\s\S]*?app\.replaceChildren\(ui\)[\s\S]*?document\.scrollingElement\.scrollTop = scrollTop/, "panel rerenders preserve scroll position during section toggles");
assert.ok(panel.includes('className: "btn full done-resend"') && panelCss.includes(".done-detail .done-resend { grid-column: 1 / -1; }"), "Done resend spans the card width");
assert.ok(panel.includes("editing ? cancelDoneEdit() : clearHistoryAttempt(attempt)"), "Done dismissal cancels editing or clears the record");
assert.ok(panel.includes("!editing && snapshots.length ? doneEditButton"), "the Done pencil hides while editing");
const doneSection = panel.slice(panel.indexOf("function doneNode()"), panel.indexOf("function selectionNode()"));
assert.equal((doneSection.match(/doneEditButton\(/g) || []).length, 1, "Done renders one pencil per batch");
assert.match(panelCss, /html\s*\{[^}]*scrollbar-gutter:\s*stable;/, "section toggles keep viewport width stable when scrollbar state changes");
assert.match(composer, /<button type="button" class="add-mode-toggle"[^>]*>\s*<span class="add-mode-label">Main<\/span>\s*\$\{glyph\("m6 9 6 6 6-6"\)\}/, "selected mode and chevron share the dropdown button");
assert.match(composer, /const MODE_LABEL = \{ main: "Main", subagent: "Sub" \}/, "both mode labels use full names");
assert.match(composer, /modeLabel\.textContent = label;/, "mode dropdown label updates when selection changes");
assert.match(composer, /\.actions\s*\{[^}]*align-items:\s*center;[^}]*\}/, "composer actions align controls");
assert.match(composer, /width:\s*min\(520px,\s*calc\(100vw - 2 \* var\(--spacing-3\)\)\)[\s\S]*?max-width:\s*calc\(100vw - 2 \* var\(--spacing-3\)\)/, "composer width stays inside viewport");
assert.match(composer, /\.add-split\s*\{[^}]*flex:\s*1 1 auto;[^}]*\}/, "split button fills composer actions");
assert.match(composer, /\.add-split button\[type="submit"\]\s*\{[^}]*flex:\s*1 1 auto;[^}]*min-width:\s*0;/, "Add fills the space beside the dropdown");

class MockNode {
  children = [];
  setAttribute() {}
  appendChild(child) {
    assert.ok(child instanceof MockNode, "appendChild requires a DOM node");
    this.children.push(child);
  }
}

const createElement = () => new MockNode();
const renderMarker = vm.runInNewContext([
  panel.slice(panel.indexOf("function h("), panel.indexOf("const ICON_PATHS")),
  panel.slice(panel.indexOf("const ICON_PATHS"), panel.indexOf("const ANIMALS")),
  panel.slice(panel.indexOf("function historyMarkNode("), panel.indexOf("function historyMetaText(")),
  "historyMarkNode"
].join("\n"), { document: { createElement, createElementNS: createElement } });

const submittedMarker = renderMarker("sent", false, {});
assert.equal(submittedMarker.children[0].innerHTML, panel.match(/clock: '([^']+)'/)[1],
  "queued cards use a clock icon instead of a completion check");
for (const [status, mark] of [["partial", "~"], ["failed", "!"]]) {
  const node = renderMarker(status, false, { mark });
  assert.equal(node.children[0].textContent, mark);
}

const renderWaiting = vm.runInNewContext(panel.slice(
  panel.indexOf("function waitingItemNode("), panel.indexOf("function historyNode(")
) + "\nwaitingItemNode", {
  h: (tag, options, children) => ({ tag, ...options, children }),
  icon: (name) => name,
  entryPromptText: (entry) => entry.comment,
  motionCardAttrs: () => ({}),
  queueCommentNode: (entry) => ({ editable: true, text: entry.comment }),
  queueTargetModeLabel: () => "Main",
  state: { pending: false }
});
const waitingCard = renderWaiting({ id: "waiting", comment: "Later" });
assert.equal(waitingCard.children[0].children[0], "clock");
assert.equal(waitingCard.children[1].children[0].editable, true);
assert.equal(waitingCard.children[1].children[1].text, "Queued · Main");

const filterHistory = vm.runInNewContext(panel.slice(
  panel.indexOf("function visibleProgressHistory("), panel.indexOf("function historyNode(")
) + "\nvisibleProgressHistory", { historyStatus: (attempt) => attempt.status });
const failed = { status: "failed", entryIds: ["retried"] };
const working = { status: "sent", entryIds: ["retried"] };
const unrelated = { status: "failed", entryIds: ["other"] };
const partial = { status: "partial", entryIds: ["retried"] };
assert.deepEqual(filterHistory([failed, unrelated], [{ id: "retried" }, { id: "other" }]), [failed, unrelated]);
assert.deepEqual(filterHistory([working, failed, unrelated, partial], [{ id: "other" }]), [working, unrelated, partial]);

const recentDoneRecords = vm.runInNewContext(panel.slice(
  panel.indexOf("function annotationCards("), panel.indexOf("function doneNode(")
) + "\nrecentDoneRecords");
const completed = Array.from({ length: 12 }, (_, index) => ({ completedAt: index + 1 }));
assert.deepEqual(Array.from(recentDoneRecords(completed), (card) => card.attempt.completedAt),
  [12, 11, 10, 9, 8, 7, 6, 5, 4, 3]);
assert.equal(completed[0].completedAt, 1, "Done sorting leaves stored order intact");
const split = recentDoneRecords([{ status: "sent", completedAt: 13, snapshots: [{ id: "a" }, { id: "b" }] }]);
assert.deepEqual(Array.from(split, (card) => card.snapshots[0].id), ["a", "b"]);
assert.equal(split[0].attempt, split[1].attempt, "both cards preserve the original resend record");

const animateTaskMoves = vm.runInNewContext(panel.slice(
  panel.indexOf("function visibleMotionCards("), panel.indexOf("function flySendPlane(")
) + "\nanimateTaskMoves");
const movements = [];
const card = (section, id, visible = true) => ({
  dataset: { motionSection: section, motionIds: JSON.stringify([id]) },
  getClientRects: () => visible ? [{}] : [],
  getBoundingClientRect: () => ({ left: 20, top: 170 }),
  animate: (frames) => movements.push(frames[0].transform)
});
const positions = new Map([
  ["sent", { section: "todo", rect: { left: 20, top: 70 } }],
  ["done", { section: "progress", rect: { left: 20, top: 110 } }],
  ["same", { section: "progress", rect: { left: 20, top: 110 } }]
]);
animateTaskMoves({ querySelectorAll: () => [
  card("progress", "sent"), card("done", "done"),
  card("progress", "same"), card("done", "same", false)
] }, positions);
assert.deepEqual(movements, ["translate(0px, -100px)", "translate(0px, -60px)"]);

for (const section of ["todo", "progress", "done"])
  assert.ok(panel.includes(`"data-task-scroll": "${section}"`), `${section} has its own scroll region`);
assert.match(panelCss, /\[data-task-scroll\]\s*\{[^}]*overflow-y:\s*auto;[^}]*overscroll-behavior:\s*contain;/);
assert.match(panel, /taskScrollPositions\.set[\s\S]*?app\.replaceChildren\(ui\)[\s\S]*?list\.scrollTop = taskScrollPositions\.get/);
const displayPrompt = vm.runInNewContext(panel.slice(
  panel.indexOf("function promptDisplayNodes("), panel.indexOf("function entryPromptText(")
) + "\npromptDisplayNodes", {
  document: { createTextNode: (text) => text },
  h: (tag, props) => ({ tag, ...props })
});
const display = displayPrompt("Match @<:scope > div > button:nth-of-type(2)> to [IMG #2].");
assert.equal(display[1].text, "button");
assert.equal(display[1].attrs.title, ":scope > div > button:nth-of-type(2)");
assert.equal(display[3].text, "IMG #2");
assert.equal(display[4], ".");
const mirrored = displayPrompt("Use @<:scope > button> and [IMG #1]", true);
assert.equal(mirrored[1].text, "button");
assert.equal(mirrored[1].attrs["data-prompt-token"], "@<:scope > button>");
assert.equal(mirrored[3].attrs["data-prompt-token"], "[IMG #1]");
const readDonePrompt = vm.runInNewContext(panel.slice(
  panel.indexOf("function readDonePrompt("), panel.indexOf("function donePromptEditor(")
) + "\nreadDonePrompt", { Node: { TEXT_NODE: 3 } });
assert.equal(readDonePrompt({ childNodes: [
  { dataset: { promptToken: "@<:scope > h2:nth-of-type(1)>" } },
  { nodeType: 3, textContent: " to orange" },
  { nodeName: "DIV", childNodes: [{ nodeType: 3, textContent: "Compare " },
    { dataset: { promptToken: "[IMG #1]" } }] }
] }), "@<:scope > h2:nth-of-type(1)> to orange\nCompare [IMG #1]");
assert.match(panelCss, /\.queue-comment, \.history-summary\s*\{[^}]*-webkit-line-clamp:\s*2;/);
assert.match(panelCss, /\[data-task-scroll\]:has\(\.sent-details, \.queue-edit\)\s*\{[^}]*overscroll-behavior-y:\s*auto;/);
for (const editor of ["queue-edit", "done-prompt"])
  assert.match(panelCss, new RegExp(`\\.${editor}\\s*\\{[^}]*max-height:[^}]*overflow-y:\\s*auto;`));
const executionLabel = vm.runInNewContext(panel.slice(
  panel.indexOf("function annotationExecutionLabel("), panel.indexOf("function historyItemNode(")
) + "\nannotationExecutionLabel", { queueTargetModeLabel: (entry) => entry.targetMode === "subagent" ? "Sub" : "Main" });
const activeEntries = [{ id: "main-a" }, { id: "sub", targetMode: "subagent" }, { id: "main-b" }, { id: "main-c" }];
const activeAttempt = {
  snapshots: activeEntries,
  targetSessionIds: ["main", "sub"],
  targetExecutionIds: { main: { instanceId: "server", executionId: 3 }, sub: { instanceId: "server", executionId: 8 } },
  executionStates: { main: { instanceId: "server", executionId: 5, state: "working" } }
};
assert.deepEqual(activeEntries.map((entry) => executionLabel(activeAttempt, entry, "main")),
  ["Awaiting confirmation", "Queued", "Working", "Queued"]);
activeAttempt.executionStates.main.state = "between";
assert.equal(executionLabel(activeAttempt, activeEntries[2], "main"), "Awaiting confirmation");
const brainRate = vm.runInNewContext(panel.slice(
  panel.indexOf("function brainPlaybackRate("), panel.indexOf("function updateActivityClock(")
) + "\nbrainPlaybackRate");
const brainStarted = Date.parse("2026-11-27T00:00:00Z");
const brainActivity = { state: "working", updatedAt: "2026-11-27T00:00:00Z" };
assert.deepEqual([0, 999, 1_000, 30_000, 60_000, 120_000, 180_000, 181_000, 300_000].map((elapsed) =>
  brainRate(brainActivity, brainStarted + elapsed)), [1, 1, 1 + 1 / 60, 1.5, 2, 5, 8, 8.05, 14]);
assert.equal(brainRate({ ...brainActivity, state: "done" }, brainStarted + 60_000), 1);
console.log("Done UI assertions passed");
