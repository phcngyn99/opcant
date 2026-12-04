import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const scope = {};
vm.createContext(scope);
vm.runInContext(fs.readFileSync(new URL("../background/message-dispatcher.js", import.meta.url), "utf8"), scope);
const calls = [];
const dispatcher = scope.createMessageDispatcher([
  { one: async (message, context) => ({ message, context }) },
  { two: async () => "two" }
], async (message) => { calls.push(message.type); return "fallback"; });

assert.deepEqual(JSON.parse(JSON.stringify(await dispatcher.dispatch({ type: "one", value: 1 }, "context"))), {
  message: { type: "one", value: 1 }, context: "context"
});
assert.equal(await dispatcher.dispatch({ type: "two" }), "two");
assert.equal(await dispatcher.dispatch({ type: "legacy" }), "fallback");
assert.deepEqual(JSON.parse(JSON.stringify(dispatcher.types)), ["one", "two"]);
assert.deepEqual(JSON.parse(JSON.stringify(calls)), ["legacy"]);
assert.throws(() => scope.createMessageDispatcher([{ same() {} }, { same() {} }], () => {}), /already registered/);
assert.throws(() => scope.createMessageDispatcher([{ invalid: true }], () => {}), /must be a function/);

process.stdout.write("Message dispatcher contracts passed\n");
