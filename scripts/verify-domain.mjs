import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const domain = {};
vm.createContext(domain);
vm.runInContext(fs.readFileSync(new URL("../background/domain.js", import.meta.url), "utf8"), domain);

assert.equal(domain.normalizeTargetMode("subagent"), "subagent");
assert.equal(domain.normalizeTargetMode("main"), "main");
assert.equal(domain.normalizeTargetMode(undefined), "main");
assert.equal(domain.isAreaTag("region"), true);
assert.equal(domain.isAreaTag("viewport"), true);
assert.equal(domain.isAreaTag("button"), false);
assert.equal(domain.hasPendingExecution([], "s1", null, 10), false);
assert.equal(domain.hasPendingExecution([{ status: "sent", targetSessionIds: ["s1"], timestamp: 2 }], "s1", { state: "working" }, 10), true);
assert.equal(domain.hasPendingExecution([{ status: "sent", targetSessionIds: ["s1"], timestamp: 2 }], "s1", { state: "done", updatedAt: 9 }, 12, 3), false);
assert.deepEqual(JSON.parse(JSON.stringify(domain.toQueueSummary({
  id: "note-1",
  comment: "move this",
  targetMode: "subagent",
  waitingToSend: true,
  hasAttachment: true,
  element: { tag: "button", selector: "#save", rect: { left: 2, top: 3, width: 20, height: 10 } },
  page: { url: "https://example.test", title: "Example" },
  viewport: { width: 400 },
  screenshot: { dataUrl: "data:image/png;base64,x" },
  createdAt: 7
}))), {
  id: "note-1", comment: "move this", targetMode: "subagent", waitingToSend: true,
  hasAttachment: true, tag: "button", selector: "#save",
  page: { url: "https://example.test", title: "Example" },
  element: {
    selector: "#save", domPath: "", tag: "button", role: "", text: "",
    ariaLabel: null, id: null, className: "", rect: { x: 2, y: 3, width: 20, height: 10 }
  },
  viewport: { width: 400 }, hasScreenshot: true, createdAt: 7
});

for (const type of Object.values(domain.MESSAGE_TYPE))
  assert.equal(domain.isSupportedMessage({ type }), true);

assert.equal(domain.isSupportedMessage(null), false);
assert.equal(domain.isSupportedMessage({}), false);
assert.equal(domain.isSupportedMessage({ type: "unknown" }), false);
assert.equal(Object.isFrozen(domain.MESSAGE_TYPE), true);

process.stdout.write("Domain contracts passed\n");
