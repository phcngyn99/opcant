import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const context = {};
vm.createContext(context);
const moduleUrl = new URL("../background/legacy-annotation-service.js", import.meta.url);
vm.runInContext(fs.existsSync(moduleUrl) ? fs.readFileSync(moduleUrl, "utf8") : "", context);
assert.equal(typeof context.createLegacyAnnotationService, "function");

const calls = [];
const queued = [];
const tab = { id: 7, windowId: 3, url: "https://shop.test/cart", title: "Cart" };
const service = context.createLegacyAnnotationService({
  getActiveTab: async () => tab,
  claims: { get: () => ({ baseUrl: "http://127.0.0.1:39240", sessionId: "session-7" }) },
  postJson: async (...args) => { calls.push(["claim", ...args]); throw new Error("offline"); },
  claimRequestBody: (tabId, sessionId, claim) => ({ tabId, sessionId, origin: claim.origin }),
  runPicker: async () => ({ comment: "Fix checkout", targetMode: "sub", finish: true, element: { tag: "button", selector: "#submit", rect: { x: 1, y: 2, width: 30, height: 20 } }, viewport: { width: 800, height: 600 } }),
  captureScreenshot: async (windowId, tabId) => { calls.push(["capture", windowId, tabId]); return "original"; },
  cropScreenshot: async (_tabId, screenshot) => `${screenshot}-crop`,
  queues: { add: async (scope, entry) => { queued.push([scope, entry]); return "entry-1"; } },
  normalizeTargetMode: (mode) => mode === "sub" ? "sub" : "main",
  injectOverlay: async (...args) => calls.push(["overlay", ...args]),
  showError: async (...args) => calls.push(["error", ...args]),
  log: (...args) => calls.push(["log", ...args]),
  warn: (...args) => calls.push(["warn", ...args]),
  now: () => 123
});

const result = await service.start();
assert.equal(result.cancelled, false);
assert.equal(result.queued, 1);
assert.equal(queued.length, 1);
assert.equal(queued[0][0], "session-7");
assert.equal(queued[0][1].comment, "Fix checkout");
assert.equal(queued[0][1].targetMode, "sub");
assert.equal(queued[0][1].screenshot.dataUrl, "original-crop");
assert.equal(queued[0][1].createdAt, 123);
assert.ok(calls.some((call) => call[0] === "capture" && call[1] === 3 && call[2] === 7));
assert.ok(calls.some((call) => call[0] === "warn"));
assert.ok(calls.some((call) => call[0] === "overlay" && call[1] === 7 && call[2] === true));

const noClaim = context.createLegacyAnnotationService({
  getActiveTab: async () => tab,
  claims: { get: () => null },
  runPicker: async () => { throw new Error("must not pick without a claim"); }
});
await assert.rejects(noClaim.start(), /not connected/);
console.log("Legacy annotation service contracts passed");
