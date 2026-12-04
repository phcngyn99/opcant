import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const moduleUrl = new URL("../injected/selection/hierarchy-view.js", import.meta.url);
const source = fs.existsSync(moduleUrl) ? fs.readFileSync(moduleUrl, "utf8") : "";

class Element {
  constructor(localName = "div") {
    this.localName = localName;
    this.children = [];
    this.parentElement = null;
    this.id = "";
    this.classList = [];
    this.dataset = {};
    this.attributes = new Set();
    this.listeners = new Map();
    this.style = { setProperty: (name, value) => { this.style[name] = value; }, removeProperty: (name) => { delete this.style[name]; } };
    this.scrollTop = 0;
    this.hidden = false;
    this.textContent = "";
  }
  appendChild(node) {
    if (node.fragment) {
      for (const child of node.children) this.appendChild(child);
      node.children = [];
      return node;
    }
    node.parentElement = this;
    this.children.push(node);
    return node;
  }
  replaceChildren(...nodes) {
    this.children = [];
    for (const node of nodes) this.appendChild(node);
  }
  toggleAttribute(name, enabled = true) {
    if (enabled) this.attributes.add(name);
    else this.attributes.delete(name);
  }
  setAttribute(name, value) { this.attributes.add(name); this[name] = value; }
  addEventListener(type, listener) {
    if (!this.listeners.has(type)) this.listeners.set(type, []);
    this.listeners.get(type).push(listener);
  }
  fire(type, event = {}) {
    for (const listener of this.listeners.get(type) || []) listener({ ...event, currentTarget: this });
  }
  contains(target) {
    for (let node = target; node; node = node.parentElement) if (node === this) return true;
    return false;
  }
  querySelector(selector) {
    if (selector === "[data-current]") return this.children.find((child) => child.attributes.has("data-current")) || null;
    return null;
  }
  getBoundingClientRect() { return { top: 0, bottom: 100, left: 0, right: 100 }; }
  get childElementCount() { return this.children.length; }
}

const documentApi = {
  createDocumentFragment: () => Object.assign(new Element("#fragment"), { fragment: true }),
  createElement: (tag) => new Element(tag),
  createTreeWalker(root) {
    const nodes = [];
    const visit = (parent) => parent.children.forEach((child) => { nodes.push(child); visit(child); });
    visit(root);
    let index = 0;
    return { nextNode: () => nodes[index++] || null };
  }
};
const context = {
  NodeFilter: { SHOW_ELEMENT: 1 },
  getComputedStyle: () => ({ getPropertyValue: (name) => `value-${name}` })
};
vm.createContext(context);
vm.runInContext(source, context, { filename: "injected/selection/hierarchy-view.js" });
assert.equal(typeof context.__opc_createSelectionHierarchyView, "function");

const root = new Element("main");
const section = root.appendChild(new Element("section"));
const first = section.appendChild(new Element("button"));
first.id = "cta";
first.classList = ["primary"];
section.appendChild(new Element("button"));
const list = new Element("div");
const toggle = new Element("button");
const pageStatus = new Element("p");
const cssPanel = new Element("pre");
const state = { mention: null, inspected: null, selected: null, previews: [] };
const view = context.__opc_createSelectionHierarchyView({
  documentApi,
  list,
  toggle,
  pageStatus,
  cssPanel,
  getPickedElement: () => root,
  getMention: () => state.mention,
  onSelectMention: (element) => { state.selected = element; },
  onPreview: (element) => state.previews.push(element),
  relativeSelector: (element) => `:scope > ${element.localName}`,
  placeComposer: () => {}
});

view.setOpen(true);
assert.equal(view.isOpen(), true);
assert.equal(list.children.length, 3);
assert.equal(list.children[1].textContent, "button #1");
assert.equal(list.children[2].textContent, "button #2");
assert.equal(toggle["aria-expanded"], "true");
assert.equal(list.children[1].style["--depth"], 1);
assert.ok(list.children[0].attributes.has("data-branch"));

list.children[1].fire("pointerenter");
assert.ok(list.children[1].attributes.has("data-current"));
assert.ok(list.children[0].attributes.has("data-ancestor"));
list.children[1].fire("click");
assert.equal(state.previews.at(-1), first);
view.renderCss();
assert.match(cssPanel.textContent, /:scope > button \{/);
assert.match(cssPanel.textContent, /display: value-display;/);

state.mention = { page: false, query: "#cta" };
view.setOpen(true);
assert.equal(view.getMatches().length, 1);
assert.equal(list.children[0].title, "Mention button #1");
list.children[0].fire("click");
assert.equal(state.selected, first);

state.mention = { page: true, query: "" };
view.setOpen(true);
assert.equal(pageStatus.hidden, false);
view.setOpen(false);
assert.equal(view.isOpen(), false);
assert.equal(list.children.length, 0);
assert.equal(toggle["aria-expanded"], "false");

const selectionSource = fs.readFileSync(new URL("../injected/selection.js", import.meta.url), "utf8");
const backgroundSource = fs.readFileSync(new URL("../background.js", import.meta.url), "utf8");
assert.match(selectionSource, /__opc_createSelectionHierarchyView/);
assert.ok(backgroundSource.indexOf("injected/selection/hierarchy-view.js") < backgroundSource.indexOf("injected/selection.js"));

console.log("Selection hierarchy view contracts passed");
