import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const servicePath = new URL("../background/screenshot-service.js", import.meta.url);
const scope = { __opc_cropDataUrl: () => "data:image/png;base64,CROP", setTimeout, clearTimeout };
vm.createContext(scope);
vm.runInContext(fs.existsSync(servicePath) ? fs.readFileSync(servicePath, "utf8") : "", scope);

assert.equal(typeof scope.createScreenshotService, "function");

const events = [];
let activeSession = {};
const session = activeSession;
const service = scope.createScreenshotService({
  scripting: {
    executeScript: async (options) => {
      events.push(options.files ? "load-dom" : "crop");
      if (options.func)
        return [{ result: options.func(...options.args) }];
      return [];
    }
  },
  tabs: {
    get: async () => ({ active: true, windowId: 8 }),
    captureVisibleTab: async (_windowId, options) => {
      events.push(`capture:${options.format}`);
      return "data:image/png;base64,SHOT";
    }
  },
  getSelectionSession: () => activeSession,
  sendSelectionCommand: async (_tabId, command) => {
    events.push(command);
    return true;
  },
  delay: async (ms) => events.push(`delay:${ms}`)
});

assert.equal(await service.captureWithoutHighlight(5, 8, session), "data:image/png;base64,SHOT");
assert.deepEqual(events, [
  "opc_selection_hide_highlight", "delay:60", "capture:png", "opc_selection_show_highlight"
]);
events.length = 0;
assert.equal(await service.cropScreenshot(5, "data:image/png;base64,SHOT", { x: 1 }, { width: 2 }, 12), "data:image/png;base64,CROP");
assert.deepEqual(events, ["load-dom", "crop"]);
events.length = 0;

activeSession = {};
await assert.rejects(service.captureWithoutHighlight(5, 8, session), /Return to the selected page/);
assert.deepEqual(events, ["opc_selection_hide_highlight", "delay:60"]);
events.length = 0;

const timeoutService = scope.createScreenshotService({
  tabs: { captureVisibleTab: () => new Promise(() => {}) },
  scripting: { executeScript: async () => [] },
  sendSelectionCommand: async () => true,
  getSelectionSession: () => session,
  delay: async () => {},
  timeoutMs: 5
});
await assert.rejects(timeoutService.captureVisibleTabWithTimeout(8), /Screenshot capture timed out/);

let clock = 0;
const captureStarts = [];
const throttledService = scope.createScreenshotService({
  tabs: {
    captureVisibleTab: async (windowId) => {
      captureStarts.push({ windowId, at: clock });
      return "shot";
    }
  },
  scripting: { executeScript: async () => [] },
  sendSelectionCommand: async () => true,
  getSelectionSession: () => session,
  now: () => clock,
  delay: async (ms) => { clock += ms; },
  minCaptureIntervalMs: 500
});

await Promise.all([
  throttledService.captureVisibleTabWithTimeout(3),
  throttledService.captureVisibleTabWithTimeout(3),
  throttledService.captureVisibleTabWithTimeout(4)
]);
assert.equal(captureStarts.length, 3);
const sameWindowCaptures = captureStarts.filter((capture) => capture.windowId === 3);
assert.equal(sameWindowCaptures[0].at, 0);
assert.equal(sameWindowCaptures[1].at - sameWindowCaptures[0].at, 500);
assert.equal(captureStarts.find((capture) => capture.windowId === 4).at, 0);

let targetActive = true;
let visibleCaptures = 0;
let throttleClock = 0;
const expectedTabService = scope.createScreenshotService({
  tabs: {
    get: async () => ({ active: targetActive, windowId: 8 }),
    captureVisibleTab: async () => {
      visibleCaptures += 1;
      return "target-shot";
    }
  },
  scripting: { executeScript: async () => [] },
  sendSelectionCommand: async () => true,
  getSelectionSession: () => session,
  now: () => throttleClock,
  delay: async (ms) => {
    throttleClock += ms;
    targetActive = false;
  },
  minCaptureIntervalMs: 500
});
await expectedTabService.captureVisibleTabWithTimeout(8, undefined, 9);
targetActive = true;
await assert.rejects(
  expectedTabService.captureVisibleTabWithTimeout(8, undefined, 9),
  /Return to the selected page/
);
assert.equal(visibleCaptures, 1);

process.stdout.write("Screenshot service contracts passed\n");
