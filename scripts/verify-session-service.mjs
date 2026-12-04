import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const scope = {};
vm.createContext(scope);
vm.runInContext(fs.readFileSync(new URL("../background/session-service.js", import.meta.url), "utf8"), scope);

const claims = new Map([[2, { sessionId: "main", trackedSessionIds: ["main", "sub-1"] }]]);
const requests = [];
const service = scope.createSessionService({
  claims,
  postJson: async (...args) => { requests.push(args); return { sessionId: "sub-2" }; },
  getExtensionVersion: () => "1.17.35"
});

assert.deepEqual(JSON.parse(JSON.stringify(service.claimRequestBody(2, "main", claims.get(2)))), {
  tabId: 2,
  sessionId: "main",
  extensionVersion: "1.17.35",
  trackedSessionIds: ["sub-1"]
});
assert.equal(await service.ensureTarget({ baseUrl: "http://local", sessionId: "main" }, "subagent"), "sub-2");
assert.deepEqual(JSON.parse(JSON.stringify(requests[0])), ["http://local", "/session/ensure-target", { parentSessionId: "main", mode: "subagent" }]);
service.rememberTrackedSession(2, "sub-2");
service.rememberTrackedSession(2, "sub-2");
assert.deepEqual(JSON.parse(JSON.stringify(claims.get(2).trackedSessionIds)), ["main", "sub-1", "sub-2"]);
service.rememberTrackedSession(2, "main");
assert.deepEqual(JSON.parse(JSON.stringify(claims.get(2).trackedSessionIds)), ["main", "sub-1", "sub-2"]);

process.stdout.write("Session service contracts passed\n");
