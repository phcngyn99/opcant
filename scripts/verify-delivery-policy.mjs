import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const scope = {};
vm.createContext(scope);
vm.runInContext(fs.readFileSync(new URL("../background/delivery-policy.js", import.meta.url), "utf8"), scope);
const mode = (value) => value === "subagent" ? "subagent" : "main";
const entries = [{ id: "m1" }, { id: "s1", targetMode: "subagent" }, { id: "m2", targetMode: "main" }];
const groups = scope.groupEntriesByTarget(entries, mode);
assert.deepEqual(JSON.parse(JSON.stringify(groups.main.map(({ id }) => id))), ["m1", "m2"]);
assert.deepEqual(JSON.parse(JSON.stringify(groups.subagent.map(({ id }) => id))), ["s1"]);

const history = [{ targetSessionIds: ["main", "sub-old"] }, { targetSessionIds: ["sub-busy"] }];
assert.equal(scope.selectSubagentTarget({
  history,
  mainSessionId: "main",
  waitingEntry: {},
  hasPendingExecution: (_records, id) => id === "sub-busy"
}), "sub-busy");
assert.equal(scope.selectSubagentTarget({
  history,
  mainSessionId: "main",
  waitingEntry: { waitingToSend: true },
  hasPendingExecution: () => false
}), "sub-old");
assert.equal(scope.selectSubagentTarget({ history: [], mainSessionId: "main", waitingEntry: {}, hasPendingExecution: () => false }), null);

process.stdout.write("Delivery policy contracts passed\n");
