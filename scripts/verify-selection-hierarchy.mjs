import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const ROOT = new URL("..", import.meta.url);
const selectionSrc = fs.readFileSync(new URL("../injected/selection.js", import.meta.url), "utf8");

const start = selectionSrc.indexOf("  const ROLE_BY_TAG = {");
const end = selectionSrc.indexOf("  function describeViewport");
assert.ok(start >= 0 && end > start, "selection.js hierarchy block found");
const block = selectionSrc.slice(start, end);

class FakeElement {
  constructor(tag, options = {}, children = []) {
    this.nodeType = 1;
    this.tagName = tag.toUpperCase();
    this.localName = tag.toLowerCase();
    this.id = options.id || "";
    this.classList = options.classes || [];
    this.attributes = options.attributes || {};
    this.text = options.text || "";
    this.rect = options.rect || { left: 1.4, top: 2.6, width: 30.5, height: 20.5 };
    this.parentElement = null;
    this.children = children;
    for (const child of children)
      child.parentElement = this;
  }
  get className() {
    return this.classList.join(" ");
  }
  getAttribute(name) {
    return Object.prototype.hasOwnProperty.call(this.attributes, name) ? this.attributes[name] : null;
  }
  getBoundingClientRect() {
    return { left: this.rect.left, top: this.rect.top, width: this.rect.width, height: this.rect.height };
  }
  get innerText() {
    return this.text;
  }
  get textContent() {
    return this.text;
  }
}

const sandbox = {
  Node: { ELEMENT_NODE: 1 },
  window: {
    CSS: {
      escape: (value) => String(value).replace(/[^a-zA-Z0-9_-]/g, "\\$&"),
    },
  },
};
vm.createContext(sandbox);
vm.runInContext(block, sandbox, { filename: "selection.js [hierarchy block]" });
const { buildSelector, describeElement } = sandbox;
assert.equal(typeof buildSelector, "function", "buildSelector extracted");
assert.equal(typeof describeElement, "function", "describeElement extracted");

let passCount = 0;
function pass(name) {
  passCount += 1;
  console.log(`PASS ${passCount}: ${name}`);
}

{
  const el = new FakeElement("button", { id: "submit" });
  assert.equal(buildSelector(el), "#submit");
  pass("element with id uses the id selector");
}
{
  const body = new FakeElement("body", {}, [
    new FakeElement("div", { id: "content" }, [
      new FakeElement("ul", { classes: ["list", "primary"] }, [
        new FakeElement("li", { text: "first" }),
        new FakeElement("li", { text: "second" }),
      ]),
    ]),
  ]);
  const li = body.children[0].children[0].children[1];
  assert.equal(buildSelector(li), "#content > ul.list.primary > li:nth-of-type(2)");
  pass("chain anchors at ancestor id with class and nth-of-type");
}
{
  let leaf = new FakeElement("span", { text: "leaf" });
  let node = leaf;
  for (let i = 0; i < 8; i++) {
    const parent = new FakeElement("div", { classes: [`wrap-${i}`] }, [node]);
    node = parent;
  }
  const parts = buildSelector(leaf).split(" > ");
  assert.equal(parts.length, 5, "selector caps at 5 parts without an id anchor");
  assert.equal(parts[4], "span", "the selected element ends the chain");
  assert.ok(parts.slice(0, 4).every((part) => part.startsWith("div.wrap-")), "ancestors keep tag.class parts");
  assert.equal(parts[0], "div.wrap-3", "the cap keeps the nearest five ancestors");
  pass("selector caps at five parts when no ancestor has an id");
}
{
  const leaf = new FakeElement("span", { text: "deep" });
  let node = leaf;
  for (let i = 0; i < 20; i++) {
    const parent = new FakeElement("section", {}, [node]);
    node = parent;
  }
  const info = describeElement(leaf);
  const segments = info.domPath.split(" > ");
  assert.equal(segments.length, 17, "domPath caps at 16 real segments plus the ellipsis marker");
  assert.equal(segments[0], "…", "deep domPath is prefixed with the ellipsis marker");
  assert.equal(segments.slice(1).length, 16, "sixteen real node names survive the cap");
  assert.equal(info.domPath.split(" > ").pop(), "span", "domPath ends at the selected element");
  pass("domPath caps at sixteen segments and marks the truncation");
}
{
  const shallow = new FakeElement("p", { text: "hi" });
  new FakeElement("body", {}, [shallow]);
  const info = describeElement(shallow);
  assert.equal(info.domPath, "body > p", "shallow domPath has no ellipsis");
  pass("shallow domPath lists the full chain without the ellipsis");
}
{
  const el = new FakeElement("button", { text: "  Save   changes\nnow  " });
  const info = describeElement(el);
  assert.equal(info.tag, "button");
  assert.equal(info.role, "button", "role inferred from ROLE_BY_TAG");
  assert.equal(info.text, "Save changes now", "text whitespace collapsed");
  pass("tag, inferred role, and collapsed text");
}
{
  const el = new FakeElement("div", { attributes: { role: "slider", "aria-label": "Volume" } });
  const info = describeElement(el);
  assert.equal(info.role, "slider", "explicit role attribute wins over the tag default");
  assert.equal(info.ariaLabel, "Volume");
  pass("explicit role attribute and aria-label reported");
}
{
  const el = new FakeElement("a", { id: "link-1", classes: ["nav", "item"], text: "Home" });
  const info = describeElement(el);
  assert.equal(info.selector, "#link-1");
  assert.equal(info.id, "link-1");
  assert.equal(info.className, "nav item");
  assert.equal(info.role, "link");
  pass("id, className, and link role on anchors");
}
{
  const el = new FakeElement("div", { rect: { left: 10.6, top: 20.4, width: 100.5, height: 50.5 } });
  const info = describeElement(el);
  assert.equal(JSON.stringify(info.rect), JSON.stringify({ x: 11, y: 20, width: 101, height: 51 }));
  assert.equal(info.ariaLabel, null, "missing aria-label is null");
  pass("rect rounded and missing aria-label is null");
}
{
  const el = new FakeElement("input", { id: "email-1" });
  const info = describeElement(el);
  assert.equal(info.role, "textbox", "input maps to textbox");
  const select = describeElement(new FakeElement("select"));
  assert.equal(select.role, "combobox", "select maps to combobox");
  pass("textbox and combobox role mappings");
}

console.log(`\nAll selection hierarchy proofs passed: selector and DOM path behave as designed.`);
