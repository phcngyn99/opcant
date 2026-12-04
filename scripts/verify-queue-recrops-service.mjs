import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const servicePath = new URL("../background/queue-recrops-service.js", import.meta.url);
const scope = {};
vm.createContext(scope);
vm.runInContext(fs.existsSync(servicePath) ? fs.readFileSync(servicePath, "utf8") : "", scope);

assert.equal(typeof scope.createQueueRecropService, "function");

const entry = {
  id: "entry-a", element: { selector: "#child", tag: "button" }, elementStack: [],
  hasScreenshot: true, page: { url: "https://example.test/page" }, viewport: { width: 900 }
};
const calls = [];
let currentUrl = "https://example.test/other";
let parentResult = { found: true, element: { selector: "#parent", rect: { x: 1, y: 2 } } };
const queues = {
  list: () => [entry],
  replaceElement: async (_scope, id, patch) => {
    calls.push({ action: "replace", id, patch });
    Object.assign(entry, patch);
    return true;
  }
};
const service = scope.createQueueRecropService({
  queues,
  scopeForTab: () => "scope-a",
  isAreaTag: (tag) => tag === "region" || tag === "viewport",
  samePageOrigin: (left, right) => new URL(left).origin === new URL(right).origin,
  findGrownParent: async (tabId, selector) => {
    calls.push({ action: "parent", tabId, selector });
    return parentResult;
  },
  captureVisibleTab: async (windowId) => {
    calls.push({ action: "capture", windowId });
    return "data:image/png;base64,SHOT";
  },
  cropScreenshot: async (...args) => {
    calls.push({ action: "crop", args });
    return null;
  },
  getCurrentTab: async (tabId) => {
    calls.push({ action: "current-tab", tabId });
    return { id: tabId, active: true, url: currentUrl };
  },
  saveQueuedScreenshot: async (...args) => calls.push({ action: "save-bytes", args })
});

const grown = await service.recrop({ id: 5, windowId: 8, url: "https://example.test/start" }, { id: "entry-a", direction: "grow" });
assert.equal(grown.ok, true);
assert.equal(grown.moved, true);
assert.equal(grown.previewUrl, "data:image/png;base64,SHOT");
assert.deepEqual(calls.map((call) => call.action), ["parent", "capture", "crop", "current-tab", "save-bytes", "replace"]);
assert.deepEqual(JSON.parse(JSON.stringify(entry.elementStack)), [{ selector: "#child", tag: "button" }]);
assert.deepEqual(JSON.parse(JSON.stringify(calls.find((call) => call.action === "save-bytes").args)), ["scope-a", "entry-a", "data:image/png;base64,SHOT"]);

calls.length = 0;
currentUrl = "https://example.test/new-path";
entry.elementStack = [{ selector: "#parent", tag: "section", rect: { x: 1, y: 2 } }];
const shrunk = await service.recrop({ id: 5, windowId: 8, url: currentUrl }, { id: "entry-a", direction: "shrink" });
assert.equal(shrunk.ok, true);
assert.equal(shrunk.moved, true);
assert.equal(calls.some((call) => call.action === "parent"), false);
assert.deepEqual(JSON.parse(JSON.stringify(entry.element)), { selector: "#parent", tag: "section", rect: { x: 1, y: 2 } });
assert.deepEqual(JSON.parse(JSON.stringify(entry.elementStack)), []);

calls.length = 0;
parentResult = { found: false, boundary: true };
const boundary = await service.recrop({ id: 5, windowId: 8, url: currentUrl }, { id: "entry-a", direction: "grow" });
assert.equal(boundary.moved, false);
assert.equal(calls.some((call) => call.action === "capture"), false);
await assert.rejects(service.recrop({ id: 5, url: currentUrl }, { id: "entry-a", direction: "down" }), /grow or shrink/);

process.stdout.write("Queue recrop service contracts passed\n");
