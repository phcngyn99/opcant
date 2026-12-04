import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const context = {};
vm.createContext(context);
vm.runInContext(fs.readFileSync(new URL("../injected/selection/attachments.js", import.meta.url), "utf8"), context);
const createSelectionAttachments = context.__opc_createSelectionAttachments;
const background = fs.readFileSync(new URL("../background.js", import.meta.url), "utf8");
assert.match(background, /"injected\/selection\/view\.js", "injected\/selection\/attachments\.js", "injected\/selection\/mention-tokens\.js", "injected\/selection\/hierarchy-view\.js", "injected\/selection\/input-controller\.js", "injected\/selection\/composer-service\.js", "injected\/selection\/pointer-controller\.js", "injected\/selection\/page-scroll-lock\.js", "injected\/selection\.js"/);

class Element {
  constructor(tag) { this.tag = tag; this.children = []; this.listeners = {}; this.attributes = {}; this.style = {}; }
  setAttribute(name, value) { this.attributes[name] = value; }
  append(...children) { this.children.push(...children); }
  replaceChildren(...children) { this.children = children; }
  addEventListener(name, handler) { this.listeners[name] = handler; }
}

const comment = {
  value: "",
  selectionStart: 0,
  selectionEnd: 0,
  setRangeText(value, start, end, mode) {
    this.value = this.value.slice(0, start) + value + this.value.slice(end);
    if (mode === "end") this.selectionStart = this.selectionEnd = start + value.length;
  },
  focus() { this.focused = true; }
};
const pastedImages = new Element("div");
const readers = [];
const errors = [];
const events = [];
let saving = false;
const controller = createSelectionAttachments({
  comment,
  pastedImages,
  documentApi: { createElement: (tag) => new Element(tag) },
  createFileReader: () => {
    const reader = new Element("reader");
    reader.readAsDataURL = (file) => { reader.file = file; };
    readers.push(reader);
    return reader;
  },
  isSaving: () => saving,
  syncAddControls: () => events.push("sync"),
  placeComposer: () => events.push("place"),
  updateMention: () => events.push("mention"),
  renderMentionPills: () => events.push("pills"),
  showError: (message) => errors.push(message)
});

function paste(file) {
  let prevented = false;
  controller.onPaste({
    clipboardData: { files: [file] },
    preventDefault() { prevented = true; }
  });
  return () => prevented;
}

assert.equal(paste({ type: "image/png", size: 10 })(), true);
assert.equal(controller.pending, true);
readers[0].result = "data:image/png;base64,ONE";
readers[0].listeners.load();
assert.equal(comment.value, "[IMG #1]");
assert.equal(controller.entries.get(1), "data:image/png;base64,ONE");
assert.equal(pastedImages.children.length, 1);
assert.equal(pastedImages.children[0].children[1], "IMG #1");

comment.value += " ";
comment.selectionStart = comment.selectionEnd = comment.value.length;
paste({ type: "image/jpeg", size: 20 })();
readers[1].result = "data:image/jpeg;base64,TWO";
readers[1].listeners.load();
assert.equal(comment.value, "[IMG #1] [IMG #2]");
assert.equal(controller.entries.size, 2);

paste({ type: "image/gif", size: 10 })();
assert.equal(errors.at(-1), "Paste a PNG, JPEG, or WebP image up to 2 MB.");
paste({ type: "image/png", size: 2 * 1024 * 1024 + 1 })();
assert.equal(errors.at(-1), "Paste a PNG, JPEG, or WebP image up to 2 MB.");

const removeButton = pastedImages.children[0].children[2];
removeButton.listeners.click();
assert.equal(comment.value, " [IMG #2]");
assert.equal(controller.entries.has(1), false);
assert.equal(comment.focused, true);
assert.ok(events.includes("mention") && events.includes("pills"));

comment.selectionStart = comment.selectionEnd = comment.value.length;
paste({ type: "image/webp", size: 30 })();
readers[2].result = "data:image/webp;base64,THREE";
readers[2].listeners.load();
comment.selectionStart = comment.selectionEnd = comment.value.length;
paste({ type: "image/png", size: 40 })();
readers[3].result = "data:image/png;base64,FOUR";
readers[3].listeners.load();
assert.equal(controller.entries.size, 3);
paste({ type: "image/png", size: 50 })();
assert.equal(errors.at(-1), "You can paste up to 3 images per note.");

comment.value = "";
assert.equal(controller.reconcile(), true);
assert.equal(controller.entries.size, 0);
controller.render();
assert.equal(pastedImages.hidden, true);

controller.clear();
assert.equal(controller.entries.size, 0);
assert.equal(controller.pending, false);
assert.equal(pastedImages.hidden, true);

paste({ type: "image/png", size: 10 })();
const cancelledReader = readers.at(-1);
controller.clear();
cancelledReader.result = "data:image/png;base64,CANCELLED";
cancelledReader.listeners.load();
assert.equal(controller.entries.size, 0);
assert.equal(comment.value, "");

process.stdout.write("Selection attachment contracts passed\n");
