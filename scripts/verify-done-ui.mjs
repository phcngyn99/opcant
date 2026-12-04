import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const panel = fs.readFileSync(new URL("../sidepanel.js", import.meta.url), "utf8");
const panelCss = fs.readFileSync(new URL("../sidepanel.css", import.meta.url), "utf8");
const queueView = fs.readFileSync(new URL("../panel/queue-view.js", import.meta.url), "utf8");
const historyView = fs.readFileSync(new URL("../panel/history-view.js", import.meta.url), "utf8");
const doneView = fs.readFileSync(new URL("../panel/done-view.js", import.meta.url), "utf8");
const promptViewSource = fs.readFileSync(new URL("../panel/prompt-view.js", import.meta.url), "utf8");
const composer = fs.readFileSync(new URL("../injected/selection.js", import.meta.url), "utf8");
const selectionView = fs.readFileSync(new URL("../injected/selection/view.js", import.meta.url), "utf8");
const formatters = fs.readFileSync(new URL("../panel/formatters.js", import.meta.url), "utf8");
const donePresenter = fs.readFileSync(new URL("../panel/done-presenter.js", import.meta.url), "utf8");

assert.ok(panel.includes("const state = createPanelState()"), "panel composition creates isolated presentation state");
assert.ok(panel.includes("createHistoryView({"), "panel composes the history view");
assert.ok(panel.includes("historyView.historyNode()") && panel.includes("historyView.doneNode()"), "panel delegates both sections to history view");
assert.ok(donePresenter.includes('type: "resend_done_annotation"'), "Done presenter resends selected batch");
assert.ok(donePresenter.includes('type: "done_shots"'), "Done presenter loads saved screenshots");
assert.ok(doneView.includes("donePresenter.startEdit(attempt, entry)"), "Done view reports edit actions to its presenter");
assert.ok(doneView.includes('"aria-label": `Edit prompt for'), "pencil control has an accessible name");
assert.ok(doneView.includes("Original screenshot unavailable. Resend is disabled."), "missing screenshot explains disabled resend");
assert.ok(doneView.includes('"aria-label": editing ? "Cancel prompt edit"'), "Done editor has an accessible cancel control");
assert.ok(doneView.includes('text: state.doneBusy ? "Resending…" : "Resend"'), "editor exposes a Resend action");
assert.ok(doneView.includes("!editing && snapshots.length ? doneEditButton"), "Done card hides its pencil while editing");
assert.match(panel, /const scrollTop = document\.scrollingElement\?\.scrollTop[\s\S]*?app\.replaceChildren\(ui\)[\s\S]*?document\.scrollingElement\.scrollTop = scrollTop/, "panel rerenders preserve scroll position during section toggles");
assert.ok(doneView.includes('className: "btn full done-resend"') && panelCss.includes(".done-detail .done-resend { grid-column: 1 / -1; }"), "Done resend spans the card width");
assert.ok(doneView.includes("editing ? donePresenter.cancelEdit() : actions.clearHistoryAttempt(attempt)"), "Done dismissal cancels editing or clears the record");
assert.match(panelCss, /html\s*\{[^}]*scrollbar-gutter:\s*stable;/, "section toggles keep viewport width stable when scrollbar state changes");
assert.match(selectionView, /<button type="button" class="add-mode-toggle"[^>]*>\s*<span class="add-mode-label">Main<\/span>\s*\$\{glyph\("m6 9 6 6 6-6"\)\}/, "selected mode and chevron share the dropdown button");
assert.match(composer, /const MODE_LABEL = \{ main: "Main", subagent: "Sub" \}/, "both mode labels use full names");
assert.match(composer, /modeLabel\.textContent = label;/, "mode dropdown label updates when selection changes");
assert.match(selectionView, /\.actions\s*\{[^}]*align-items:\s*center;[^}]*\}/, "composer actions align controls");
assert.match(selectionView, /width:\s*min\(520px,\s*calc\(100vw - 2 \* var\(--spacing-3\)\)\)[\s\S]*?max-width:\s*calc\(100vw - 2 \* var\(--spacing-3\)\)/, "composer width stays inside viewport");
assert.match(selectionView, /\.add-split\s*\{[^}]*flex:\s*1 1 auto;[^}]*\}/, "split button fills composer actions");
assert.match(selectionView, /\.add-split button\[type="submit"\]\s*\{[^}]*flex:\s*1 1 auto;[^}]*min-width:\s*0;/, "Add fills the space beside the dropdown");
for (const section of ["todo", "progress", "done"]) {
  const view = section === "todo" ? queueView : section === "done" ? doneView : historyView;
  assert.ok(view.includes(`"data-task-scroll": "${section}"`), `${section} has its own scroll region`);
}
assert.match(panelCss, /\[data-task-scroll\]\s*\{[^}]*overflow-y:\s*auto;[^}]*overscroll-behavior:\s*contain;/);
assert.match(panel, /taskScrollPositions\.set[\s\S]*?app\.replaceChildren\(ui\)[\s\S]*?list\.scrollTop = taskScrollPositions\.get/);
assert.match(panelCss, /\.queue-comment, \.history-summary\s*\{[^}]*-webkit-line-clamp:\s*2;/);
assert.match(panelCss, /\[data-task-scroll\]:has\(\.sent-details, \.queue-edit\)\s*\{[^}]*overscroll-behavior-y:\s*auto;/);
for (const editor of ["queue-edit", "done-prompt"])
  assert.match(panelCss, new RegExp(`\\.${editor}\\s*\\{[^}]*max-height:[^}]*overflow-y:\\s*auto;`));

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

const promptFactory = vm.runInNewContext(promptViewSource + "\ncreatePromptView", {
  documentApi: { createTextNode: (text) => text },
  h: (tag, props) => ({ tag, ...props }),
  nodeApi: { TEXT_NODE: 3 }
});
const promptView = promptFactory({
  documentApi: { createTextNode: (text) => text },
  h: (tag, props) => ({ tag, ...props }),
  nodeApi: { TEXT_NODE: 3 }
});
const display = promptView.promptDisplayNodes("Match @<:scope > div > button:nth-of-type(2)> to [IMG #2].");
assert.equal(display[1].text, "button");
assert.equal(display[1].attrs.title, ":scope > div > button:nth-of-type(2)");
assert.equal(display[3].text, "IMG #2");
assert.equal(display[4], ".");
const mirrored = promptView.promptDisplayNodes("Use @<:scope > button> and [IMG #1]", true);
assert.equal(mirrored[1].text, "button");
assert.equal(mirrored[1].attrs["data-prompt-token"], "@<:scope > button>");
assert.equal(mirrored[3].attrs["data-prompt-token"], "[IMG #1]");
assert.equal(promptView.readDonePrompt({ childNodes: [
  { dataset: { promptToken: "@<:scope > h2:nth-of-type(1)>" } },
  { nodeType: 3, textContent: " to orange" },
  { nodeName: "DIV", childNodes: [{ nodeType: 3, textContent: "Compare " }, { dataset: { promptToken: "[IMG #1]" } }] }
] }), "@<:scope > h2:nth-of-type(1)> to orange\nCompare [IMG #1]");

const brainRate = vm.runInNewContext(formatters + "\nbrainPlaybackRate");
const brainStarted = Date.parse("2026-11-27T00:00:00Z");
const brainActivity = { state: "working", updatedAt: "2026-11-27T00:00:00Z" };
assert.deepEqual([0, 999, 1_000, 30_000, 60_000, 120_000, 180_000, 181_000, 300_000].map((elapsed) =>
  brainRate(brainActivity, brainStarted + elapsed)), [1, 1, 1 + 1 / 60, 1.5, 2, 5, 8, 8.05, 14]);
assert.equal(brainRate({ ...brainActivity, state: "done" }, brainStarted + 60_000), 1);

console.log("Done UI assertions passed");
