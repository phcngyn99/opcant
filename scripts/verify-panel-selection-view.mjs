import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const sandbox = {};
vm.createContext(sandbox);
vm.runInContext(fs.readFileSync(new URL("../panel/selection-view.js", import.meta.url), "utf8"), sandbox);

function h(tag, props = {}, children = []) {
  return {
    tag,
    props,
    children: [],
    appendChild(child) { this.children.push(child); },
    ...(Array.isArray(children) ? { initialChildren: children } : {})
  };
}
function node(tag, props = {}, children = []) {
  const item = h(tag, props);
  for (const child of children || []) if (child) item.appendChild(child);
  return item;
}
function find(root, predicate) {
  if (predicate(root)) return root;
  for (const child of root.children || []) {
    const match = find(child, predicate);
    if (match) return match;
  }
  return null;
}
function collect(root, predicate, result = []) {
  if (predicate(root)) result.push(root);
  for (const child of root.children || []) collect(child, predicate, result);
  return result;
}

const calls = [];
const view = sandbox.createPanelSelectionView({
  h: node,
  formatRect: (rect) => `${rect.width} × ${rect.height}`
});
const selection = {
  phase: "locked",
  element: { tag: "button", selector: "main > section > button", domPath: "main > section > button", role: "button", text: "Send", rect: { width: 80, height: 24 } },
  page: { url: "https://example.com" },
  viewport: { width: 1200, height: 800 },
  previewUrl: "data:image/png;base64,AA"
};
const root = view.selectionNode({
  selection,
  pending: false,
  detailsOpen: true,
  onCopyPath: async (path) => calls.push(["copy", path]),
  onDiscard: () => calls.push("discard"),
  onPreview: (image) => calls.push(["preview", image])
});

assert.equal(root.props.className, "card");
assert.equal(find(root, (item) => item.props?.className?.includes("element-info")).props.text, "m.. > s.. > button");
assert.equal(find(root, (item) => item.props?.className === "selection-details").props.attrs.open, true);
assert.ok(collect(root, (item) => item.tag === "dd").some((item) => item.props.text === "main > section > button"));
find(root, (item) => item.props?.className?.includes("element-info")).props.on.click();
find(root, (item) => item.props?.attrs?.["aria-label"] === "Discard draft").props.on.click();
find(root, (item) => item.props?.attrs?.["aria-label"] === "Enlarge selection preview").props.on.click();
assert.deepEqual(calls, [["copy", "main > section > button"], "discard", ["preview", selection.previewUrl]]);
assert.equal(view.selectionNode({ selection: { phase: "picking" } }), null);
assert.equal(view.selectionNode({ selection: null }), null);

process.stdout.write("Panel selection view contracts passed\n");
