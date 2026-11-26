import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const ROOT = new URL("..", import.meta.url);
const selectionSrc = fs.readFileSync(new URL("../injected/selection.js", import.meta.url), "utf8");
const pickerSrc = fs.readFileSync(new URL("../background.js", import.meta.url), "utf8");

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
    this.ownerDocument = null;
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
const { buildSelector, describeElement, growSelection, shrinkSelection } = sandbox;
assert.equal(typeof buildSelector, "function", "buildSelector extracted");
assert.equal(typeof describeElement, "function", "describeElement extracted");
assert.equal(typeof growSelection, "function", "growSelection extracted");
assert.equal(typeof shrinkSelection, "function", "shrinkSelection extracted");

let passCount = 0;
function pass(name) {
  passCount += 1;
  console.log(`PASS ${passCount}: ${name}`);
}

{
  const siblings = [new FakeElement("div"), new FakeElement("div")];
  const highlighted = [];
  const visited = [];
  const keyboard = {
    done: false,
    lockedRect: {},
    treeOpen: true,
    mention: { page: false },
    mentionMatches: siblings,
    activeMentionIndex: -1,
    previewMention: (element) => highlighted.push(element),
    markMentionBranch() {},
    relock: (direction) => visited.push(direction)
  };
  const start = selectionSrc.indexOf("  function onKeyDown(");
  const end = selectionSrc.indexOf("  function onScroll(", start);
  vm.runInNewContext(selectionSrc.slice(start, end), keyboard);
  const press = (key) => keyboard.onKeyDown({ key, preventDefault() {}, stopImmediatePropagation() {} });
  press("ArrowDown");
  press("ArrowDown");
  press("ArrowUp");
  assert.deepEqual(highlighted, [siblings[0], siblings[1], siblings[0]]);
  assert.deepEqual(visited, []);
  keyboard.mention = null;
  press("ArrowUp");
  press("ArrowDown");
  assert.deepEqual(visited, ["grow", "shrink"]);
  pass("arrow keys navigate same-tag siblings during a mention and parent or child outside it");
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
{
  const html = new FakeElement("html", {});
  const body = new FakeElement("body", {});
  const grand = new FakeElement("div", { id: "card" }, [
    new FakeElement("ul", {}, [new FakeElement("li", { text: "item" })]),
  ]);
  body.parentElement = html;
  body.ownerDocument = { documentElement: html };
  grand.ownerDocument = { documentElement: html };
  html.ownerDocument = { documentElement: html };
  const ul = grand.children[0];
  const li = ul.children[0];
  li.ownerDocument = { documentElement: html };
  const stack = [];
  let grown = growSelection(li, stack);
  assert.equal(grown, ul, "grow returns the immediate parent");
  assert.equal(stack.length, 1, "grow pushes the previous root");
  grown = growSelection(grown, stack);
  assert.equal(grown, grand, "grow climbs again to the next parent");
  assert.equal(stack.length, 2, "each grow pushes the previous root");
  assert.equal(shrinkSelection(stack), ul, "shrink pops back one level");
  assert.equal(shrinkSelection(stack), li, "shrink pops back to the original");
  assert.equal(shrinkSelection(stack), null, "shrinking below the original is a no-op (null)");
  const nullParentStack = [];
  assert.equal(growSelection(html, nullParentStack), null, "growing a node with a null parentElement is null");
  assert.equal(nullParentStack.length, 0, "null-parent no-op does not push");
  pass("grow climbs to the parent and shrink restores the original root");
}
{
  const html = new FakeElement("html", {});
  const body = new FakeElement("body", {});
  body.parentElement = html;
  body.ownerDocument = { documentElement: html };
  const ceilingStack = [];
  assert.equal(growSelection(body, ceilingStack), null, "growing a child of documentElement is null");
  assert.equal(ceilingStack.length, 0, "ceiling no-op does not push");
  pass("ceiling no-op returns null without pushing");
}
{
  const stack = [];
  assert.equal(growSelection(null, stack), null, "growing a null node is null");
  assert.equal(stack.length, 0, "growing a null node does not touch the stack");
  pass("growing a null node is a no-op");
}
{
  const orphan = new FakeElement("div", { id: "orphan" });
  const stack = [];
  assert.equal(growSelection(orphan, stack), null, "a node without a parentElement grows to null");
  assert.equal(stack.length, 0, "growing a parentless node does not touch the stack");
  pass("growing a node with no parentElement is a no-op");
}
{
  const stack = [];
  assert.equal(shrinkSelection(stack), null, "shrinking an empty stack is null");
  assert.equal(shrinkSelection(stack), null, "shrinking an empty stack stays null");
  pass("shrink on an empty stack is an idempotent no-op");
}
{
  const sliceFunction = (source, name, stopMarker) => {
    const begin = source.indexOf(`function ${name}(`);
    assert.ok(begin >= 0, `${name} found in source`);
    const stop = source.indexOf(stopMarker, begin);
    assert.ok(stop > begin, `${name} bounded by ${stopMarker}`);
    return source.slice(begin, stop);
  };
  const dedent = (text) => text.split("\n").map((line) => line.trim()).filter(Boolean).join("\n");
  for (const name of ["growSelection", "shrinkSelection"]) {
    const stopMarker = name === "growSelection" ? "function shrinkSelection" : "function describeViewport";
    assert.equal(
      dedent(sliceFunction(selectionSrc, name, stopMarker)),
      dedent(sliceFunction(pickerSrc, name, stopMarker)),
      `${name} copies match between selection.js and the picker script`
    );
  }
  pass("picker script carries identical copies of the hierarchy helpers");
}

{
  const begin = pickerSrc.indexOf("function describeGrownParentElement(");
  const stop = pickerSrc.indexOf("function sessionLabel(", begin);
  assert.ok(begin >= 0 && stop > begin, "describeGrownParentElement found in background.js");
  const fnSrc = pickerSrc.slice(begin, stop);
  const lookup = new Map;
  const pageSandbox = {
    Node: { ELEMENT_NODE: 1 },
    CSS: { escape: (value) => String(value).replace(/[^a-zA-Z0-9_-]/g, "\\$&") },
    document: {
      documentElement: null,
      querySelector: (selector) => lookup.get(selector) || null,
    },
  };
  vm.createContext(pageSandbox);
  vm.runInContext(fnSrc, pageSandbox, { filename: "background.js [describeGrownParentElement]" });
  const describeGrownParentElement = pageSandbox.describeGrownParentElement;
  assert.equal(typeof describeGrownParentElement, "function", "describeGrownParentElement extracted");

  function assertParity(actual, expected, label) {
    assert.equal(
      Object.keys(actual).join(","),
      Object.keys(expected).join(","),
      `${label}: same keys in the same order as describeElement`
    );
    for (const key of Object.keys(expected))
      assert.equal(JSON.stringify(actual[key]), JSON.stringify(expected[key]), `${label}: ${key} matches describeElement`);
  }

  {
    const html = new FakeElement("html");
    const body = new FakeElement("body");
    body.parentElement = html;
    pageSandbox.document.documentElement = html;
    const card = new FakeElement("div", { id: "card" }, [
      new FakeElement("ul", { classes: ["list", "primary", "extra"] }, [
        new FakeElement("li", { text: "first" }),
        new FakeElement("li", { text: "second" }),
      ]),
      new FakeElement("ul", {}),
    ]);
    lookup.set("#li-second", card.children[0].children[1]);
    const payload = describeGrownParentElement("#li-second");
    assert.equal(payload.found, true, "grow payload reports found");
    assertParity(payload.element, describeElement(card.children[0]), "grown parent over three-class ul with nth-of-type and ancestor id");
    pass("describeGrownParentElement output matches describeElement field for field");
  }
  {
    const body = new FakeElement("body");
    const card = new FakeElement("div", { id: "card", text: "  Hello   world \t again " }, [
      new FakeElement("p", { id: "para" }),
    ]);
    lookup.set("#para", card.children[0]);
    const payload = describeGrownParentElement("#para");
    assert.equal(payload.element.selector, "#card", "parent with an id anchors the selector");
    assert.equal(payload.element.text, "Hello world again", "whitespace collapses to single spaces");
    assertParity(payload.element, describeElement(card), "parent with an id and collapsed text");
    const long = new FakeElement("div", { id: "long", text: "word ".repeat(140) }, [
      new FakeElement("span", { id: "leaf" }),
    ]);
    lookup.set("#leaf", long.children[0]);
    const grown = describeGrownParentElement("#leaf");
    assert.equal(grown.element.text.length, 500, "text is sliced to 500 characters");
    assertParity(grown.element, describeElement(long), "500-character text slice");
    pass("describeGrownParentElement collapses and slices text like describeElement");
  }
  {
    const chain = [new FakeElement("div", { id: "depth-root" })];
    for (let i = 1; i <= 20; i++)
      chain.push(new FakeElement("div", {}, []));
    for (let i = 0; i < 20; i++)
      chain[i + 1].parentElement = chain[i];
    lookup.set("#depth-leaf", chain[20]);
    const payload = describeGrownParentElement("#depth-leaf");
    const expected = describeElement(chain[19]);
    assertParity(payload.element, expected, "deep domPath");
    const segments = payload.element.domPath.split(" > ");
    assert.equal(segments[0], "…", "deep domPath starts with the ellipsis");
    assert.equal(segments.length, 17, "domPath keeps 16 segments after the ellipsis");
    pass("describeGrownParentElement caps domPath at sixteen segments with the ellipsis");
  }
  {
    const html = new FakeElement("html");
    const body = new FakeElement("body");
    body.parentElement = html;
    pageSandbox.document.documentElement = html;
    lookup.set("#top-body", body);
    const payload = describeGrownParentElement("#top-body");
    assert.deepEqual(JSON.parse(JSON.stringify(payload)), { found: false, boundary: true }, "child of documentElement reports the boundary");
    lookup.set("#missing", null);
    const missed = describeGrownParentElement("#missing");
    assert.deepEqual(JSON.parse(JSON.stringify(missed)), { found: false }, "unknown selector reports the miss");
    pass("describeGrownParentElement reports the boundary and the miss without throwing");
  }
}

console.log(`\nAll selection hierarchy proofs passed: selector and DOM path behave as designed.`);
