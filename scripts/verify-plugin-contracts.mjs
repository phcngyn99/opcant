import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import {
  IMAGE_TYPES,
  annotationPrompt,
  extensionOrigin,
  filenamePart,
  httpError,
  imageData,
  isSessionNotFound,
  isTabId,
  readJson,
  sendJson
} from "../plugin/v2/contracts.js";

assert.equal(httpError(403, "denied").status, 403);
assert.equal(isSessionNotFound({ _tag: "SessionNotFoundError" }), true);
assert.equal(isSessionNotFound({ _tag: "Other" }), false);
assert.equal(isTabId(0), true);
assert.equal(isTabId(-1), false);
assert.equal(isTabId("2"), false);
assert.equal(extensionOrigin({ headers: { origin: "chrome-extension://abc" } }), "chrome-extension://abc");
assert.equal(extensionOrigin({ headers: { origin: "https://example.com" } }), undefined);
assert.equal(filenamePart("A title / with symbols"), "a-title-with-symbols");
assert.deepEqual(IMAGE_TYPES, { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp" });
assert.equal(imageData("data:image/png;base64,SGVsbG8=").bytes.toString("utf8"), "Hello");
assert.throws(() => imageData("data:image/svg+xml;base64,PHN2Zz4="), /PNG, JPEG or WebP/);
assert.throws(() => imageData("not-data"), /base64 data URL/);

const request = new EventEmitter();
const body = readJson(request, 32);
request.emit("data", Buffer.from('{"ok":true}'));
request.emit("end");
assert.deepEqual(await body, { ok: true });

const tooLarge = new EventEmitter();
const oversized = readJson(tooLarge, 2);
tooLarge.emit("data", Buffer.from("long"));
await assert.rejects(oversized, (error) => error.status === 413);

const response = {
  headers: {},
  setHeader(name, value) { this.headers[name] = value; },
  end(text) { this.body = text; }
};
sendJson(response, 200, { ok: true }, "chrome-extension://abc");
assert.equal(response.statusCode, 200);
assert.equal(response.headers["Access-Control-Allow-Origin"], "chrome-extension://abc");
assert.deepEqual(JSON.parse(response.body), { ok: true });

const selected = annotationPrompt({
  comment: "  Fix this  ",
  page: { title: "Page", url: "https://example.com" },
  element: { tag: "button", selector: "#save", role: "button", rect: { x: 1, y: 2, width: 3, height: 4 } },
  viewport: { width: 800, height: 600, devicePixelRatio: 2 },
  tabId: 9
});
assert.match(selected, /User comment:\nFix this/);
assert.match(selected, /Selector: #save/);
assert.match(selected, /Tab ID: 9/);
assert.match(annotationPrompt({ element: { tag: "region" } }), /Selected viewport area:/);
assert.match(annotationPrompt({ element: { tag: "viewport" } }), /Full viewport:/);

process.stdout.write("Plugin contract tests passed\n");
