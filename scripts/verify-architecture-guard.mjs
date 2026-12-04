import assert from "node:assert/strict";
import { verifyArchitecture } from "./lib/architecture-guard.mjs";

const allowed = verifyArchitecture({
  sources: new Map([
    ["plugin/v2/index.js", 'import { createSessionService } from "./session-service.js";'],
    ["plugin/v2/session-service.js", "export function createSessionService() {}"]
  ]),
  pluginFiles: ["v2/index.js", "v2/session-service.js"]
});
assert.deepEqual(allowed, []);

const boundary = verifyArchitecture({
  sources: new Map([
    ["background.js", 'import { render } from "./panel/history-view.js";'],
    ["panel/history-view.js", "export function render() {}"]
  ]),
  pluginFiles: []
});
assert.ok(boundary.some((message) => message.includes("crosses runtime boundary")));

const cycle = verifyArchitecture({
  sources: new Map([
    ["plugin/v2/a.js", 'import "./b.js";'],
    ["plugin/v2/b.js", 'export { value } from "./a.js";']
  ]),
  pluginFiles: ["v2/a.js", "v2/b.js"]
});
assert.ok(cycle.some((message) => message.includes("circular dependency")));

const domainViolation = verifyArchitecture({
  sources: new Map([
    ["background/domain.js", 'import { request } from "./opencode-client.js";'],
    ["background/opencode-client.js", "export function request() {}"]
  ]),
  pluginFiles: []
});
assert.ok(domainViolation.some((message) => message.includes("pure domain module imports runtime code")));

const missingPackageFile = verifyArchitecture({
  sources: new Map([
    ["plugin/v2/index.js", 'import "./service.js";'],
    ["plugin/v2/service.js", "export {}; "]
  ]),
  pluginFiles: ["v2/index.js"]
});
assert.ok(missingPackageFile.some((message) => message.includes("missing from plugin package allowlist")));

const missingLocalModule = verifyArchitecture({
  sources: new Map([["panel/runtime.js", 'import "./misspelled-runtime.js";']]),
  pluginFiles: []
});
assert.ok(missingLocalModule.some((message) => message.includes("missing local module")));

process.stdout.write("Architecture guard contracts passed\n");
