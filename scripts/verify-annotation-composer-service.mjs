import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const servicePath = new URL("../background/annotation-composer-service.js", import.meta.url);
const scope = {};
vm.createContext(scope);
vm.runInContext(fs.existsSync(servicePath) ? fs.readFileSync(servicePath, "utf8") : "", scope);

assert.equal(typeof scope.createAnnotationComposerService, "function");

const tabId = 5;
const session = {
  phase: "locked", scope: "session-a", element: { selector: "#hero" },
  page: { url: "https://example.test" }, viewport: { width: 900 },
  previewUrl: "data:image/png;base64,SHOT", capture: Promise.resolve()
};
const sessions = new Map([[tabId, session]]);
const calls = [];
let failAdd = false;
let invalidateDuringCapture = false;
const service = scope.createAnnotationComposerService({
  sessions,
  scopeForTab: () => "session-a",
  queues: {
    add: async (scopeId, entry) => {
      calls.push({ type: "add", scopeId, entry });
      if (failAdd)
        throw new Error("storage failed");
      return "queued-a";
    }
  },
  captureSelection: async () => {
    calls.push({ type: "capture" });
    if (invalidateDuringCapture)
      sessions.delete(tabId);
    return "data:image/png;base64,FRESH";
  },
  normalizeTargetMode: (mode) => mode === "subagent" ? "subagent" : "main",
  now: () => 123,
  warn: (...args) => calls.push({ type: "warn", args }),
  exit: async (id) => calls.push({ type: "exit", id }),
  enter: async (id) => calls.push({ type: "enter", id })
});

await service.submit(tabId, {
  comment: "  Keep this  ", targetMode: "subagent", attachment: [
    { number: 1, dataUrl: "data:image/png;base64,AA==" },
    { number: 3, dataUrl: "data:image/webp;base64,BB==" }
  ]
});
assert.equal(session.saving, false);
assert.equal(calls.some((call) => call.type === "capture"), false);
assert.deepEqual(JSON.parse(JSON.stringify(calls.find((call) => call.type === "add"))), {
  type: "add",
  scopeId: "session-a",
  entry: {
    comment: "Keep this", attachment: [
      { number: 1, dataUrl: "data:image/png;base64,AA==" },
      { number: 3, dataUrl: "data:image/webp;base64,BB==" }
    ], targetMode: "subagent", page: { url: "https://example.test" },
    element: { selector: "#hero" }, viewport: { width: 900 },
    screenshot: { mime: "image/png", dataUrl: "data:image/png;base64,SHOT" }, createdAt: 123
  }
});
assert.equal(calls.at(-1).type, "enter");

calls.length = 0;
session.previewUrl = null;
invalidateDuringCapture = true;
await assert.rejects(service.submit(tabId, { comment: "fresh" }), /selection changed/);
assert.equal(session.saving, false);
assert.equal(calls.some((call) => call.type === "add"), false);
sessions.set(tabId, session);
invalidateDuringCapture = false;

calls.length = 0;
failAdd = true;
await assert.rejects(service.submit(tabId, { comment: "save" }), /Could not save the annotation/);
assert.equal(session.saving, false);
assert.equal(calls.some((call) => call.type === "warn"), true);
failAdd = false;

calls.length = 0;
await service.submit(tabId, { comment: "finish", finish: true });
assert.equal(calls.some((call) => call.type === "capture"), false);
assert.equal(calls.at(-1).type, "exit");

calls.length = 0;
await assert.rejects(service.submit(tabId, { attachment: [{ number: 1, dataUrl: "not-an-image" }] }), /Paste up to 3/);
assert.equal(session.saving, false);
assert.equal(calls.some((call) => call.type === "capture"), false);
await assert.rejects(service.submit(tabId, { attachment: [
  { number: 1, dataUrl: "data:image/png;base64,AA==" },
  { number: 1, dataUrl: "data:image/png;base64,BB==" }
] }), /Paste up to 3/);

process.stdout.write("Annotation composer service contracts passed\n");
