import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const path = new URL("../panel/formatters.js", import.meta.url);
const fixedNow = Date.parse("2026-01-02T00:00:00.000Z");
class FixedDate extends Date {
  static now() {
    return fixedNow;
  }
}
const scope = { Date: FixedDate, Math, Number, String, Array };
vm.createContext(scope);
vm.runInContext(fs.existsSync(path) ? fs.readFileSync(path, "utf8") : "", scope);

for (const name of [
  "asText", "formatRect", "formatAnnotationBlock", "formatUnsentMarkdown",
  "projectNameFor", "projectHue", "formatRelative", "brainPlaybackRate", "splitSessionTitleParts"
])
  assert.equal(typeof scope[name], "function", `${name} is available to both panel views`);

assert.equal(scope.asText(null, "fallback"), "fallback");
assert.equal(scope.asText(12), "12");
assert.equal(scope.formatRect({ left: 1, top: 2, width: 3, height: 4 }), "x=1, y=2, width=3, height=4");
assert.equal(scope.formatRect({}), "");
assert.equal(scope.formatAnnotationBlock({
  comment: "Fix it",
  page: { title: "Home", url: "https://example.test" },
  element: { selector: "#hero", tag: "h1", role: "heading", text: "Hello", rect: { x: 1, y: 2, width: 3, height: 4 } },
  hasScreenshot: true
}, 0, 1), [
  "## Annotation 1/1", "", "Comment: Fix it", "Page: Home", "URL: https://example.test",
  "Selector: #hero", "Tag: h1", "Role: heading", "Text: Hello", "Aria-label: ", "Id: ",
  "Rect: x=1, y=2, width=3, height=4", "Class: ",
  "Screenshot: retained in queue for retry (not embedded in clipboard)"
].join("\n"));
assert.match(scope.formatUnsentMarkdown([{ comment: "Fix it", hasScreenshot: false }]), /^# Unsent annotations \(1\), paste into your chat\n/);
assert.equal(scope.projectNameFor("/Users/fin/project/"), "project");
assert.equal(scope.projectNameFor(""), "Unknown project");
assert.equal(scope.projectHue("/Users/fin/project"), scope.projectHue("/Users/fin/project"));
assert.equal(scope.formatRelative(0), "");
assert.equal(scope.formatRelative(fixedNow - 60_000), "1m");

const started = Date.parse("2026-01-01T00:00:00.000Z");
assert.equal(scope.brainPlaybackRate({ state: "working", updatedAt: new Date(started).toISOString() }, started), 1);
assert.equal(scope.brainPlaybackRate({ state: "working", updatedAt: new Date(started).toISOString() }, started + 60_000), 2);
assert.equal(scope.brainPlaybackRate({ state: "working", updatedAt: new Date(started).toISOString() }, started + 80_000), 3);
assert.equal(scope.brainPlaybackRate({ state: "working", updatedAt: new Date(started).toISOString() }, started + 120_000), 5);
assert.equal(scope.brainPlaybackRate({ state: "done", updatedAt: new Date(started).toISOString() }, started + 120_000), 1);
assert.deepEqual(JSON.parse(JSON.stringify(scope.splitSessionTitleParts("Rewrite / landing · hero copy"))), [
  { text: "Rewrite", sep: "/" }, { text: "landing", sep: "·" },
  { text: "hero", sep: " " }, { text: "copy", sep: "" }
]);

process.stdout.write("Panel formatter contracts passed\n");
