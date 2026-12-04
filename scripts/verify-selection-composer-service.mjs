import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const context = {};
vm.createContext(context);
const moduleSource = fs.existsSync(new URL("../injected/selection/composer-service.js", import.meta.url))
  ? fs.readFileSync(new URL("../injected/selection/composer-service.js", import.meta.url), "utf8")
  : "";
vm.runInContext(moduleSource, context, { filename: "injected/selection/composer-service.js" });
assert.equal(typeof context.__opc_createSelectionComposerService, "function");

const backgroundSource = fs.readFileSync(new URL("../background.js", import.meta.url), "utf8");
const selectionSource = fs.readFileSync(new URL("../injected/selection.js", import.meta.url), "utf8");
assert.ok(backgroundSource.indexOf("injected/selection/composer-service.js") < backgroundSource.indexOf("injected/selection.js"));
assert.match(selectionSource, /composerService\.submit\(/);
assert.doesNotMatch(selectionSource, /type: "panel_submit_annotation"/);

function fixture(sendMessage = async () => ({ ok: true })) {
  const messages = [];
  const service = context.__opc_createSelectionComposerService({
    sendMessage: async (message) => {
      messages.push(message);
      return sendMessage(message);
    },
    serializeNote: (text) => `serialized:${text}`
  });
  return { service, messages };
}

{
  const { service, messages } = fixture();
  let settled = false;
  let resolvePick;
  const pick = new Promise((resolve) => { resolvePick = resolve; });
  const submit = service.submit({
    pick,
    comment: "make this orange",
    attachments: new Map([[1, "data:image/png;base64,AA=="]]),
    targetMode: "subagent"
  }).then(() => { settled = true; });
  await Promise.resolve();
  assert.equal(messages.length, 0);
  assert.equal(settled, false);
  resolvePick({ ok: true });
  await submit;
  assert.deepEqual(JSON.parse(JSON.stringify(messages)), [{
    type: "panel_submit_annotation",
    comment: "serialized:make this orange",
    attachment: [{ number: 1, dataUrl: "data:image/png;base64,AA==" }],
    targetMode: "subagent"
  }]);
}

{
  const { service, messages } = fixture();
  await assert.rejects(service.submit({ pick: Promise.resolve({ ok: false, error: "Pick failed" }), comment: "note", attachments: [], targetMode: "main" }), /Pick failed/);
  assert.equal(messages.length, 0);
}

{
  const { service } = fixture(async () => ({ ok: false, error: "Queue rejected" }));
  await assert.rejects(service.submit({ pick: Promise.resolve({ ok: true }), comment: "note", attachments: [], targetMode: "main" }), /Queue rejected/);
}

console.log("Selection composer service contracts passed");
