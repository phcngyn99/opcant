import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const scope = {};
vm.createContext(scope);
vm.runInContext(fs.readFileSync(new URL("../injected/selection/page-scroll-lock.js", import.meta.url), "utf8"), scope);
const background = fs.readFileSync(new URL("../background.js", import.meta.url), "utf8");
assert.ok(background.indexOf("injected/selection/page-scroll-lock.js") < background.indexOf("injected/selection.js"));

const values = new Map([["overflow-y", "auto"]]);
const priorities = new Map([["overflow-y", "important"]]);
const style = {
  getPropertyValue: (name) => values.get(name) || "",
  getPropertyPriority: (name) => priorities.get(name) || "",
  setProperty(name, value, priority = "") { values.set(name, value); priorities.set(name, priority); },
  removeProperty(name) { values.delete(name); priorities.delete(name); }
};
const root = {};
const listeners = [];
const removals = [];
const html = { style, clientWidth: 90 };
const pageLock = scope.__opc_createSelectionPageLock({
  documentApi: { documentElement: html },
  windowApi: {
    innerWidth: 100,
    addEventListener: (...args) => listeners.push(args),
    removeEventListener: (...args) => removals.push(args)
  },
  root,
  eventPath: (event) => event.path,
  getComputedStyleApi: () => ({ scrollbarGutter: "auto" })
});

pageLock.lock();
pageLock.lock();
assert.equal(listeners.length, 2);
assert.equal(values.get("scrollbar-gutter"), "stable");
assert.equal(values.get("overflow-x"), "hidden");
assert.equal(values.get("overflow-y"), "hidden");
assert.deepEqual(priorities.get("overflow-y"), "important");
assert.equal(listeners[0][2].passive, false);

let prevented = 0;
listeners[0][1]({ ctrlKey: false, path: [], preventDefault: () => prevented++ });
listeners[0][1]({ ctrlKey: true, path: [], preventDefault: () => prevented++ });
listeners[0][1]({ ctrlKey: false, path: [root], preventDefault: () => prevented++ });
assert.equal(prevented, 1);

pageLock.restore();
assert.equal(values.has("scrollbar-gutter"), false);
assert.equal(values.has("overflow-x"), false);
assert.equal(values.get("overflow-y"), "auto");
assert.equal(priorities.get("overflow-y"), "important");
assert.deepEqual(removals.map(([name, , capture]) => [name, capture]), [["wheel", true], ["touchmove", true]]);

pageLock.restore();
assert.equal(removals.length, 2);
process.stdout.write("Selection page-scroll lock contracts passed\n");
