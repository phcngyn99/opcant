import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

class FakeNode {
  constructor(tag) {
    this.tagName = tag;
    this.children = [];
    this.attributes = {};
    this.dataset = {};
    this.style = {};
    this.listeners = {};
    this.textContent = "";
    this.isConnected = true;
  }
  set innerHTML(value) { if (value === "") this.children = []; }
  appendChild(child) { this.children.push(child); child.parentElement = this; return child; }
  addEventListener(name, handler) { (this.listeners[name] ||= []).push(handler); }
  removeEventListener() {}
  setAttribute(name, value) {
    this.attributes[name] = value;
    if (name === "data-role") this.dataset.role = value;
    if (name === "data-value") this.dataset.value = value;
    if (name === "data-session-id") this.dataset.sessionId = value;
  }
  getAttribute(name) { return this.attributes[name] || null; }
  querySelector(selector) {
    const match = selector.match(/\[data-role=['"]([^'"]+)/);
    return this.find((node) => match && node.dataset.role === match[1]);
  }
  querySelectorAll(selector) {
    const match = selector.match(/\[data-role=['"]([^'"]+)/);
    return this.findAll((node) => match && node.dataset.role === match[1]);
  }
  find(predicate) {
    for (const child of this.children) {
      if (predicate(child)) return child;
      const nested = child.find(predicate);
      if (nested) return nested;
    }
    return null;
  }
  findAll(predicate) { return this.children.flatMap((child) => [...(predicate(child) ? [child] : []), ...child.findAll(predicate)]); }
  focus() {}
  scrollIntoView() {}
  remove() { this.parentElement?.children.splice(this.parentElement.children.indexOf(this), 1); }
}

const documentElement = new FakeNode("html");
const sentMessages = [];
const document = {
  documentElement,
  createElement: (tag) => new FakeNode(tag),
  createElementNS: (_namespace, tag) => new FakeNode(tag),
  getElementById: (id) => documentElement.find((node) => node.id === id || node.attributes.id === id),
  addEventListener() {},
  removeEventListener() {}
};
const context = {
  document,
  window: { innerWidth: 800, innerHeight: 600 },
  chrome: { runtime: { sendMessage: (message) => sentMessages.push(message) } },
  Element: FakeNode,
  Node: { ELEMENT_NODE: 1 },
  URL,
  console
};
context.globalThis = context;
vm.createContext(context);
vm.runInContext(fs.readFileSync(new URL("../injected/dom.js", import.meta.url), "utf8"), context);
vm.runInContext(fs.existsSync(new URL("../injected/legacy-picker.js", import.meta.url))
  ? fs.readFileSync(new URL("../injected/legacy-picker.js", import.meta.url), "utf8")
  : "", context);
vm.runInContext(fs.existsSync(new URL("../injected/legacy-overlay.js", import.meta.url))
  ? fs.readFileSync(new URL("../injected/legacy-overlay.js", import.meta.url), "utf8")
  : "", context);
assert.equal(typeof context.__opc_legacyPicker?.showSessions, "function");
assert.equal(typeof context.__opc_legacyPicker?.runAnnotationPicker, "function");
assert.equal(typeof context.__opc_legacyOverlay?.showConnection, "function");

context.__opc_legacyPicker.showSessions([], { reason: "no-sessions" }, null);
const renderedText = documentElement.findAll(() => true).map((node) => node.textContent).join(" ");
assert.ok(renderedText.includes("No OpenCode session available"));
const retry = documentElement.find((node) => node.textContent === "Try again");
assert.ok(retry, "empty session state exposes Try again");
retry.listeners.click[0]({ preventDefault() {}, stopPropagation() {} });
assert.equal(sentMessages.length, 1);
assert.equal(sentMessages[0].type, "refresh_sessions");

context.__opc_legacyOverlay.showConnection([
  { id: "queue-1", comment: "Fix submit button", tag: "button", selector: "#submit" }
], true, "Checkout");
const queuePanel = document.getElementById("__opc_queue_panel");
assert.ok(queuePanel);
assert.ok(queuePanel.find((node) => node.textContent === "Fix submit button"));
const removeQueued = queuePanel.find((node) => node.attributes["aria-label"] === "Remove queued annotation 1");
removeQueued.listeners.click[0]({ preventDefault() {}, stopPropagation() {} });
assert.equal(sentMessages[1].type, "remove_queued_annotation");
assert.equal(sentMessages[1].id, "queue-1");
const sendQueued = queuePanel.find((node) => node.textContent === "Send all to OpenCode");
sendQueued.listeners.click[0]({ preventDefault() {}, stopPropagation() {} });
assert.equal(sentMessages[2].type, "send_queued_annotations");
console.log("Legacy UI contracts passed");
