import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const context = {};
vm.createContext(context);
vm.runInContext(fs.readFileSync(new URL("../panel/state.js", import.meta.url), "utf8"), context);
const first = context.createPanelState();
const second = context.createPanelState();

assert.equal(first.loading, true);
assert.deepEqual(JSON.parse(JSON.stringify(first.queue)), []);
assert.deepEqual(JSON.parse(JSON.stringify(first.history)), []);
assert.deepEqual(JSON.parse(JSON.stringify(first.done)), []);
assert.equal(first.doneOpen, true);
assert.equal(first.pending, false);
assert.notEqual(first.queue, second.queue);
assert.notEqual(first.queueShots, second.queueShots);
assert.notEqual(first.doneShots, second.doneShots);
first.queue.push({ id: "only-first" });
assert.equal(second.queue.length, 0);

process.stdout.write("Panel state contracts passed\n");
