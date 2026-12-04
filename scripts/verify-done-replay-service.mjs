import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const servicePath = new URL("../background/done-replay-service.js", import.meta.url);
const scope = {};
vm.createContext(scope);
vm.runInContext(fs.existsSync(servicePath) ? fs.readFileSync(servicePath, "utf8") : "", scope);

assert.equal(typeof scope.createDoneReplayService, "function");

const claim = { sessionId: "session-a", baseUrl: "http://localhost" };
const snapshot = {
  id: "entry-a", comment: "Original", hasAttachment: true, page: { url: "https://example.test" },
  element: { selector: "#main" }, viewport: { width: 800 }, targetMode: "subagent"
};
const calls = [];
let currentClaim = claim;
let claimSequence = null;
let screenshot = "data:image/webp;base64,AA==";
let attachment = "data:image/png;base64,BB==";
const queues = {
  listHistory: (scopeId) => {
    assert.equal(scopeId, "session-a");
    return [{ attemptId: "attempt-a", completedAt: 10, snapshots: [snapshot] }];
  },
  add: async (scopeId, entry) => {
    calls.push({ scopeId, entry });
    return "replayed-entry";
  }
};
const replay = {
  load: async (_scopeId, attemptId, entryId) => {
    calls.push({ attemptId, entryId });
    return entryId === "entry-a" ? screenshot : attachment;
  }
};
const service = scope.createDoneReplayService({
  claims: { get: () => claimSequence ? claimSequence.shift() : currentClaim },
  queues,
  replay,
  attachmentKey: (id) => `${id}:attachment`
});

assert.deepEqual(JSON.parse(JSON.stringify(await service.resend({ id: 4 }, "attempt-a", "entry-a", "Edited prompt"))), {
  ok: true,
  waiting: 1
});
assert.deepEqual(JSON.parse(JSON.stringify(calls[2])), {
  scopeId: "session-a",
  entry: {
    comment: "Edited prompt", page: { url: "https://example.test" }, element: { selector: "#main" },
    viewport: { width: 800 }, targetMode: "subagent", waitingToSend: true,
    attachment: "data:image/png;base64,BB==",
    screenshot: { mime: "image/webp", dataUrl: "data:image/webp;base64,AA==" }
  }
});

claimSequence = [claim, { ...claim }];
await assert.rejects(service.resend({ id: 4 }, "attempt-a", "entry-a", "Again"), /connected chat changed/);
claimSequence = null;
screenshot = null;
await assert.rejects(service.resend({ id: 4 }, "attempt-a", "entry-a", "Again"), /Original screenshot is unavailable/);
screenshot = "data:image/webp;base64,AA==";
attachment = null;
await assert.rejects(service.resend({ id: 4 }, "attempt-a", "entry-a", "Again"), /pasted image is unavailable/);
await assert.rejects(service.resend({ id: 4 }, "missing", "entry-a", "Again"), /no longer available/);

process.stdout.write("Done replay service contracts passed\n");
