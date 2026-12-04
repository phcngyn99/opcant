import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const context = {};
vm.createContext(context);
const moduleUrl = new URL("../injected/selection/pointer-controller.js", import.meta.url);
vm.runInContext(fs.existsSync(moduleUrl) ? fs.readFileSync(moduleUrl, "utf8") : "", context);
assert.equal(typeof context.createSelectionPointerController, "function");

function setup(overrides = {}) {
  const listeners = {};
  const calls = [];
  const surface = {
    addEventListener(name, handler) { listeners[name] = handler; },
    removeEventListener(name) { delete listeners[name]; },
    setPointerCapture(id) { calls.push(["capture", id]); }
  };
  const state = { free: true, lockedRect: null, mention: null, alive: true, saving: false };
  const controller = context.createSelectionPointerController({
    surface,
    isAlive: () => state.alive,
    isSaving: () => state.saving,
    isFree: () => state.free,
    getLockedRect: () => state.lockedRect,
    setLockedRect: (rect) => { state.lockedRect = rect; },
    getMention: () => state.mention,
    elementAt: () => null,
    previewMention: (element) => calls.push(["preview", element]),
    describeElement: (element) => ({ tag: element.tagName.toLowerCase() }),
    lock: (value, element) => calls.push(["lock", value, element]),
    insertMention: (element) => calls.push(["mention", element]),
    highlight: (rect) => calls.push(["highlight", rect]),
    placeComposer: () => calls.push(["place-composer"]),
    getPick: () => ({ ok: true }),
    requestPick: (node) => { calls.push(["request-pick", node]); return "pick-2"; },
    trackPick: (promise) => calls.push(["tracked", promise]),
    cleanup: () => calls.push(["cleanup"]),
    viewport: () => ({ width: 800, height: 600 }),
    ...overrides
  });
  return { controller, listeners, calls, state };
}

const drag = setup();
drag.controller.mount();
drag.listeners.pointerdown({ isPrimary: true, button: 0, pointerId: 1, clientX: 100, clientY: 100, preventDefault() {} });
drag.listeners.pointermove({ isPrimary: true, pointerId: 1, clientX: 180, clientY: 140 });
drag.listeners.pointerup({ pointerId: 1, clientX: 180, clientY: 140 });
const region = drag.calls.find((call) => call[0] === "lock")[1];
assert.equal(region.tag, "region");
assert.deepEqual(JSON.parse(JSON.stringify(region.rect)), { x: 100, y: 100, width: 80, height: 40 });
drag.controller.unmount();
assert.equal(Object.keys(drag.listeners).length, 0);

const element = setup({
  isFree: () => false,
  elementAt: () => ({ tagName: "BUTTON" })
});
element.controller.mount();
element.listeners.pointerdown({ isPrimary: true, button: 0, pointerId: 2, clientX: 20, clientY: 30, preventDefault() {} });
element.listeners.pointerup({ pointerId: 2, clientX: 20, clientY: 30 });
assert.deepEqual(JSON.parse(JSON.stringify(element.calls.find((call) => call[0] === "lock")[1])), { tag: "button" });

const mention = setup({
  isFree: () => false,
  getMention: () => ({ page: false }),
  elementAt: () => ({ id: "target" })
});
mention.controller.mount();
mention.listeners.pointerdown({ isPrimary: true, button: 0, pointerId: 3, clientX: 2, clientY: 3, preventDefault() {} });
mention.listeners.pointerup({ pointerId: 3, clientX: 2, clientY: 3 });
assert.equal(mention.calls.find((call) => call[0] === "mention")[1].id, "target");
const hover = setup({
  isFree: () => false,
  getMention: () => ({ page: false }),
  elementAt: () => ({ id: "hover-target", getBoundingClientRect() { return { x: 1, y: 2, width: 3, height: 4 }; } })
});
hover.controller.mount();
hover.listeners.pointermove({ isPrimary: true, clientX: 4, clientY: 5 });
assert.equal(hover.calls.find((call) => call[0] === "preview")[1].id, "hover-target");
console.log("Selection pointer controller contracts passed");
