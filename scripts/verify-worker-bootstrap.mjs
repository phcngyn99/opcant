import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const manifest = JSON.parse(fs.readFileSync(path.join(root, "manifest.json"), "utf8"));
const source = fs.readFileSync(path.join(root, "background.js"), "utf8");
const bootstrapEnd = source.indexOf("const openCodeClient = createOpenCodeClient(");
const firstImport = source.indexOf("importScripts(");

assert.equal(manifest.background.type, undefined, "worker must stay classic while using importScripts");
assert.ok(firstImport >= 0 && firstImport < bootstrapEnd, "dependencies must load before worker composition uses them");
for (const dependency of ["background/domain.js", "background/opencode-client.js", "background/activity-service.js", "background/annotation-delivery.js"])
  assert.ok(source.slice(firstImport, bootstrapEnd).includes(dependency), `${dependency} must load before composition`);

console.log("Classic worker dependencies load before composition");
