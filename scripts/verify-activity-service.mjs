import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const scope = { encodeURIComponent };
vm.createContext(scope);
vm.runInContext(fs.readFileSync(new URL("../background/activity-service.js", import.meta.url), "utf8"), scope);

const requests = [];
let response = { ok: true, status: 200, payload: { activity: { state: "working", since: 10, sessionId: "s1" }, activities: [] } };
const service = scope.createActivityService({
  fetchJson: async (url, options) => {
    requests.push({ url, options });
    return response;
  }
});

assert.equal(await service.fetchClaimActivity({}, 5), null);
assert.deepEqual(JSON.parse(JSON.stringify(await service.fetchClaimActivity({ baseUrl: "http://localhost", sessionId: "s1" }, 5))), {
  state: "working", since: 10, detail: null,
  sessionId: "s1", activities: []
});
assert.match(requests[0].url, /activity\?tabId=5$/);
assert.equal(requests[0].options.timeoutMs, 800);

response = { ok: false, status: 404, payload: null };
assert.deepEqual(JSON.parse(JSON.stringify(await service.fetchSessionActivity({ baseUrl: "http://localhost" }, "s1"))), { missing: true });
assert.match(requests[1].url, /activity\?sessionId=s1$/);
assert.equal(await service.fetchSessionActivity({ baseUrl: "http://localhost" }, ""), null);

process.stdout.write("Activity service contracts passed\n");
