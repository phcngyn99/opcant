import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const scope = {};
vm.createContext(scope);
vm.runInContext(fs.readFileSync(new URL("../panel/done-presenter.js", import.meta.url), "utf8"), scope);

const state = {
  doneShots: {},
  doneShotErrors: {},
  doneBusy: false,
  editingDoneId: null,
  editingDoneEntryId: null,
  editDonePrompt: "",
  focusDoneEdit: false
};
const events = [];
let messageResponse = { ok: true, shots: { entry: "shot" } };
let resendResponse = { ok: true, waiting: true };
const presenter = scope.createDonePresenter({
  state,
  sendMessage: async (message) => {
    events.push(["message", message]);
    return message.type === "done_shots" ? messageResponse : resendResponse;
  },
  render: () => events.push(["render"]),
  toast: (...args) => events.push(["toast", ...args]),
  refreshState: async () => events.push(["refresh"])
});

presenter.setPrompt("edited");
assert.equal(state.editDonePrompt, "edited");
await presenter.startEdit({ attemptId: "attempt" }, { id: "entry", comment: "old" });
assert.equal(state.editingDoneId, "attempt");
assert.equal(state.editingDoneEntryId, "entry");
assert.equal(state.doneShots["attempt:entry"], "shot");
assert.ok(events.some(([kind]) => kind === "render"));

state.doneBusy = true;
presenter.cancelEdit();
assert.equal(state.editingDoneId, "attempt");
state.doneBusy = false;
presenter.cancelEdit();
assert.equal(state.editingDoneId, null);

state.editingDoneId = "attempt";
state.editingDoneEntryId = "entry";
state.editDonePrompt = "resend this";
await presenter.resend();
assert.equal(state.doneBusy, false);
assert.equal(state.editingDoneId, null);
assert.ok(events.some(([kind, ...args]) => kind === "toast" && args[1] === "Annotation queued"));
assert.ok(events.some(([kind]) => kind === "refresh"));

resendResponse = { ok: false, error: "no" };
state.editingDoneId = "attempt";
state.editingDoneEntryId = "entry";
state.editDonePrompt = "failure path";
await presenter.resend();
assert.equal(state.doneBusy, false);
assert.ok(events.some(([kind, ...args]) => kind === "toast" && args[1] === "no"));

messageResponse = { ok: false };
delete state.doneShots["attempt:other"];
await presenter.startEdit({ attemptId: "attempt" }, { id: "other", comment: "old" });
assert.equal(state.doneShotErrors["attempt:other"], true);
assert.ok(events.some(([kind, ...args]) => kind === "toast" && args[1] === "Original screenshot is unavailable"));

process.stdout.write("Done presenter contracts passed\n");
