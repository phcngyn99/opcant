import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const sandbox = {};
vm.createContext(sandbox);
vm.runInContext(fs.readFileSync(new URL("../panel/queue-presenter.js", import.meta.url), "utf8"), sandbox);

const timers = new Map();
const calls = [];
let timerId = 0;
let element = { isConnected: true, getBoundingClientRect: () => ({ height: 45 }) };
const state = {
  tab: { id: 9 },
  queue: [{ id: "q1", comment: "Before" }],
  editingQueueId: null,
  editComment: "",
  editHeight: 0,
  editTimer: null
};
const presenter = sandbox.createQueuePresenter({
  state,
  sendUpdate: async (payload) => { calls.push(payload); return { ok: true, updated: true }; },
  render: () => calls.push("render"),
  toast: (...args) => calls.push(["toast", ...args]),
  documentApi: { querySelector: () => element },
  setTimeoutApi: (callback, delay) => { timerId += 1; const id = timerId; timers.set(id, { callback: async () => { timers.delete(id); return await callback(); }, delay }); return id; },
  clearTimeoutApi: (id) => timers.delete(id)
});

presenter.startEdit(state.queue[0]);
assert.equal(state.editingQueueId, "q1");
assert.equal(state.editHeight, 45);
assert.equal(state.focusEdit, true);
assert.equal(calls.pop(), "render");

presenter.input({ target: { value: "Autosaved" } });
assert.equal(state.editComment, "Autosaved");
const timer = [...timers.values()][0];
assert.equal(timer.delay, 700);
await timer.callback();
assert.equal(state.queue[0].comment, "Autosaved");
assert.equal(state.editingQueueId, "q1");
assert.equal(calls.some((item) => item?.type === "update_queue"), true);

presenter.input({ target: { value: "Blurred" } });
await presenter.blur({ target: { isConnected: false } });
assert.equal(state.editComment, "Blurred");
await presenter.blur({ target: { isConnected: true } });
assert.equal(state.queue[0].comment, "Blurred");
assert.equal(state.editingQueueId, null);

presenter.startEdit(state.queue[0]);
presenter.input({ target: { value: "Discarded" } });
presenter.cancelEdit();
assert.equal(state.editingQueueId, null);
assert.equal(state.editComment, "");
assert.equal(timers.size, 0);

process.stdout.write("Queue presenter contracts passed\n");
