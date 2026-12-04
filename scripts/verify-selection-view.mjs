import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const scope = {
  document: {
    createElement(tag) {
      return {
        tagName: tag,
        style: {},
        attachShadow: () => ({ querySelector: () => ({}) })
      };
    }
  }
};
vm.createContext(scope);
vm.runInContext(fs.readFileSync(new URL("../injected/selection/view.js", import.meta.url), "utf8"), scope);
assert.equal(typeof scope.__opc_createSelectionView, "function");
const view = scope.__opc_createSelectionView();
assert.equal(view.root.id, "__opc_selection_root");
assert.match(view.overlayCss, /prefers-reduced-motion/);
assert.match(view.ui.innerHTML, /aria-label="Add annotation"/);
assert.match(view.ui.innerHTML, /class="mention-mirror"/);
assert.match(view.ui.innerHTML, /class="pasted-images"/);
assert.match(view.ui.innerHTML, /class="add-mode-menu"/);

process.stdout.write("Selection view contracts passed\n");
