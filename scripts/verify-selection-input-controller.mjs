import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const moduleUrl = new URL("../injected/selection/input-controller.js", import.meta.url);
const source = fs.existsSync(moduleUrl) ? fs.readFileSync(moduleUrl, "utf8") : "";
const context = {};
context.Event = class Event {
  constructor(type) {
    this.type = type;
  }
};
vm.createContext(context);
vm.runInContext(source, context, { filename: "injected/selection/input-controller.js" });
assert.equal(typeof context.__opc_createSelectionInputController, "function");
const selectionSource = fs.readFileSync(new URL("../injected/selection.js", import.meta.url), "utf8");
const backgroundSource = fs.readFileSync(new URL("../background.js", import.meta.url), "utf8");
assert.match(selectionSource, /__opc_createSelectionInputController/);
assert.match(selectionSource, /inputController\?\.unmount\(\)/);
assert.ok(backgroundSource.indexOf("injected/selection/hierarchy-view.js") < backgroundSource.indexOf("injected/selection.js"));
assert.ok(backgroundSource.indexOf("injected/selection/input-controller.js") < backgroundSource.indexOf("injected/selection.js"));
assert.ok(backgroundSource.indexOf("injected/selection/composer-service.js") < backgroundSource.indexOf("injected/selection.js"));
assert.ok(backgroundSource.indexOf("injected/selection/pointer-controller.js") < backgroundSource.indexOf("injected/selection.js"));

function fixture(overrides = {}) {
  const listeners = new Map();
  const comment = {
    value: "",
    selectionStart: 0,
    selectionEnd: 0,
    addEventListener(type, listener) {
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type).add(listener);
    },
    removeEventListener(type, listener) {
      listeners.get(type)?.delete(listener);
    },
    setRangeText(text, start, end, mode) {
      this.value = `${this.value.slice(0, start)}${text}${this.value.slice(end)}`;
      this.selectionStart = this.selectionEnd = mode === "start" ? start : start + text.length;
    },
    dispatchEvent(event) {
      for (const listener of listeners.get(event.type) || []) listener(event);
    }
  };
  const state = {
    mention: null,
    treeOpen: false,
    mentionMatches: [],
    activeMentionIndex: -1,
    inserted: [],
    updates: 0,
    submitted: 0,
    ...overrides
  };
  const controller = context.__opc_createSelectionInputController({
    comment,
    promptPills: () => [],
    getMention: () => state.mention,
    getTreeOpen: () => state.treeOpen,
    getMentionMatches: () => state.mentionMatches,
    getActiveMentionIndex: () => state.activeMentionIndex,
    insertMention: (element) => state.inserted.push(element),
    updateMention: () => { state.updates += 1; },
    requestSubmit: () => { state.submitted += 1; },
    onPaste: () => {},
    onPointerMove: () => {},
    onPointerLeave: () => {},
    onScroll: () => {},
    onInput: () => { state.updates += 1; },
    ...overrides.dependencies
  });
  return { comment, state, listeners, controller };
}

function fire(comment, type, values = {}) {
  const event = {
    type,
    inputType: "",
    key: "",
    shiftKey: false,
    isComposing: false,
    cancelable: true,
    prevented: false,
    preventDefault() { this.prevented = true; },
    ...values
  };
  comment.dispatchEvent(event);
  return event;
}

{
  const { comment, state, controller } = fixture({ dependencies: { promptPills: () => [{ start: 0, end: 8 }] } });
  comment.value = "@button rest";
  comment.selectionStart = comment.selectionEnd = 8;
  controller.mount();
  const event = fire(comment, "beforeinput", { inputType: "deleteContentBackward" });
  assert.equal(event.prevented, true);
  assert.equal(comment.value, "rest");
  assert.equal(state.updates, 1);
  controller.unmount();
}

{
  const { comment, state, controller } = fixture();
  controller.mount();
  const shiftEnter = fire(comment, "keydown", { key: "Enter", shiftKey: true });
  const composingEnter = fire(comment, "keydown", { key: "Enter", isComposing: true });
  const enter = fire(comment, "keydown", { key: "Enter" });
  assert.equal(shiftEnter.prevented, false);
  assert.equal(composingEnter.prevented, false);
  assert.equal(enter.prevented, true);
  assert.equal(state.submitted, 1);
  controller.unmount();
}

{
  const target = { id: "selected" };
  const { comment, state, controller } = fixture({
    mention: { page: false },
    treeOpen: true,
    mentionMatches: [{ id: "first" }, target],
    activeMentionIndex: 1
  });
  controller.mount();
  const event = fire(comment, "keydown", { key: "Enter" });
  assert.equal(event.prevented, true);
  assert.deepEqual(state.inserted, [target]);
  assert.equal(state.submitted, 0);
  controller.unmount();
}

{
  const { comment, state, listeners, controller } = fixture();
  controller.mount();
  assert.equal(listeners.get("input").size, 1);
  controller.unmount();
  assert.equal(listeners.get("input").size, 0);
  fire(comment, "input");
  assert.equal(state.updates, 0);
}

console.log("Selection input controller contracts passed");
