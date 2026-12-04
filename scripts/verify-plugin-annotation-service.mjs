import assert from "node:assert/strict";
import { createAnnotationService } from "../plugin/v2/annotation-service.js";

const calls = [];
let activity = null;
let annotationStatus = null;
let promptError = null;
const service = createAnnotationService({
  sessionApi: {
    async prompt(request) {
      calls.push(["prompt", request]);
      if (promptError) throw promptError;
    }
  },
  refreshSession: async (sessionID) => calls.push(["refresh", sessionID]),
  promptText: (annotation) => `Prompt: ${annotation.comment}`,
  buildFiles: async (annotation) => {
    calls.push(["files", annotation.comment]);
    return [{ uri: "file:///image.png", name: "IMG #1.png" }];
  },
  activityFor: () => activity,
  setActivity: (sessionID, state) => { calls.push(["activity", sessionID, state]); activity = { state }; },
  setLastAnnotation: (value) => { annotationStatus = value; },
  now: (() => { let time = 0; return () => `time-${++time}`; })()
});

await service.submitAnnotation("main", { comment: "change this" });
assert.deepEqual(calls.map(([kind]) => kind), ["refresh", "files", "activity", "prompt"]);
assert.deepEqual(calls.at(-1), ["prompt", {
  sessionID: "main",
  text: "Prompt: change this",
  files: [{ uri: "file:///image.png", name: "IMG #1.png" }],
  delivery: "queue"
}]);
assert.deepEqual(annotationStatus, { ok: true, sessionId: "main", time: "time-2" });

calls.length = 0;
activity = { state: "working" };
await service.submitAnnotation("main", { comment: "queue while working" });
assert.equal(calls.some(([kind]) => kind === "activity"), false);
assert.equal(calls.at(-1)[0], "prompt");

for (const sessionID of ["", "plugin:v2:internal"]) {
  const before = calls.length;
  await assert.rejects(service.submitAnnotation(sessionID, { comment: "invalid" }), /Choose an OpenCode session/);
  assert.equal(calls.length, before);
}

promptError = new Error("prompt failed");
await assert.rejects(service.submitAnnotation("main", { comment: "failed" }), /prompt failed/);
assert.deepEqual(annotationStatus, { ok: null, sessionId: "main", phase: "received", time: "time-5" });

process.stdout.write("Plugin annotation service contracts passed\n");
