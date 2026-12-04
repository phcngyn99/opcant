import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const scope = {
  Node: { ELEMENT_NODE: 1 },
  window: { CSS: { escape: (value) => String(value).replace(/[^a-zA-Z0-9_-]/g, "\\$&") } }
};
vm.createContext(scope);
vm.runInContext(fs.readFileSync(new URL("../injected/dom.js", import.meta.url), "utf8"), scope);
const dom = scope.__opc_selectionDom;
assert.ok(dom, "injected DOM helpers are installed");

function element(tag, props = {}, children = []) {
  const node = {
    nodeType: 1,
    tagName: tag.toUpperCase(),
    localName: tag,
    id: props.id || "",
    classList: props.classes || [],
    parentElement: null,
    ownerDocument: null,
    children,
    textContent: props.text || "",
    innerText: props.text || "",
    getAttribute: (name) => props.attributes?.[name] ?? null,
    getBoundingClientRect: () => ({ left: 1.4, top: 2.6, width: 30.5, height: 20.5 })
  };
  children.forEach((child) => { child.parentElement = node; });
  return node;
}

const submit = element("button", { id: "submit", text: "  Save   now ", attributes: { "aria-label": "Save form" } });
assert.equal(dom.buildSelector(submit), "#submit");
const described = dom.describeElement(submit);
assert.equal(described.selector, "#submit");
assert.equal(described.domPath, "button");
assert.equal(described.role, "button");
assert.equal(described.text, "Save now");
assert.equal(described.ariaLabel, "Save form");
assert.deepEqual(JSON.parse(JSON.stringify(described.rect)), { x: 1, y: 3, width: 31, height: 21 });
assert.equal(Object.hasOwn(dom.describeElement(submit, false), "domPath"), false);

const html = element("html");
const body = element("body");
const parent = element("section", {}, [submit]);
html.ownerDocument = { documentElement: html };
body.parentElement = html;
body.ownerDocument = { documentElement: html };
parent.parentElement = body;
submit.ownerDocument = { documentElement: html };
const stack = [];
assert.equal(dom.growSelection(submit, stack), parent);
assert.equal(dom.shrinkSelection(stack), submit);
assert.equal(dom.growSelection(body, []), null);

process.stdout.write("Injected DOM contracts passed\n");
