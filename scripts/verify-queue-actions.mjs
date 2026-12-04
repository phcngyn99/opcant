import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const scope = {};
vm.createContext(scope);
vm.runInContext(fs.readFileSync(new URL("../panel/queue-actions.js", import.meta.url), "utf8"), scope);

function fixture(overrides = {}) {
  const state = {
    queue: [{ id: "one" }, { id: "two" }],
    queueShots: { one: "shot-one" },
    pending: false,
    editTimer: 7,
    sendFailed: null,
    copying: false
  };
  const requests = [];
  const events = [];
  const sentPreviews = new Map();
  let sendResponse = {
    ok: true,
    sent: 1,
    history: { snapshots: [{ id: "one" }, { id: "two" }] }
  };
  const actions = scope.createQueueActions({
    state,
    sendMessage: async (payload) => {
      requests.push(payload);
      if (payload.type === "get_queue_for_copy")
        return { ok: true, annotations: [{ id: "one" }, { id: "two" }] };
      if (payload.type === "send_queued_annotations")
        return sendResponse;
      return { ok: true };
    },
    queuePresenter: { saveNow: async () => true },
    loadQueueShots: async () => events.push("load-shots"),
    refreshState: () => events.push("refresh"),
    render: () => events.push("render"),
    toast: (...args) => events.push(["toast", ...args]),
    todoEntries: () => state.queue,
    flySendPlane: () => events.push("plane"),
    formatUnsentMarkdown: (entries) => entries.map((entry) => entry.id).join(","),
    sentPreviews,
    clearTimeoutApi: (id) => events.push(["clear-timeout", id]),
    documentApi: {
      createElement: () => ({
        style: {},
        setAttribute() {},
        focus() {},
        select() {},
        remove() {}
      }),
      body: { appendChild() {} },
      execCommand: () => true
    },
    navigatorApi: { clipboard: { writeText: async (text) => events.push(["clipboard", text]) } },
    ...overrides
  });
  return {
    actions,
    events,
    requests,
    sentPreviews,
    state,
    setSendResponse(value) { sendResponse = value; }
  };
}

{
  const f = fixture();
  await f.actions.sendQueue({ currentTarget: { classList: { contains: () => true } } });
  assert.equal(f.requests.at(-1).type, "send_queued_annotations");
  assert.equal(f.sentPreviews.get("one"), "shot-one");
  assert.equal(f.sentPreviews.has("two"), false);
  assert.equal(f.state.pending, false);
  assert.equal(f.state.sendFailed, null);
  assert.ok(f.events.includes("plane"));
  assert.ok(f.events.includes("refresh"));
}

{
  const f = fixture({ queuePresenter: { saveNow: async () => false } });
  await f.actions.sendQueue();
  assert.equal(f.requests.some((request) => request.type === "send_queued_annotations"), false);
  assert.equal(f.state.pending, false);
  assert.ok(f.events.includes("refresh"));
}

{
  const f = fixture();
  f.setSendResponse({ ok: false, sent: 1, failed: 1, error: "partial delivery" });
  await f.actions.sendQueue();
  assert.equal(f.state.sendFailed.sent, 1);
  assert.equal(f.state.sendFailed.failed, 1);
  assert.equal(f.state.sendFailed.error, "partial delivery");
  assert.equal(f.state.queue.length, 2);
}

{
  const f = fixture();
  await f.actions.clearQueue();
  await f.actions.removeQueued("two");
  assert.equal(f.requests.at(-2).type, "clear_queue");
  assert.equal(f.requests.at(-2).todoOnly, true);
  assert.equal(f.requests.at(-1).type, "remove_queued_annotation");
  assert.equal(f.requests.at(-1).id, "two");
  assert.ok(f.events.filter((event) => event === "refresh").length >= 2);
}

{
  const f = fixture();
  await f.actions.copyUnsent();
  await f.actions.copySingle("two");
  assert.ok(f.events.some((event) => Array.isArray(event) && event[0] === "clipboard" && event[1] === "one,two"));
  assert.ok(f.events.some((event) => Array.isArray(event) && event[0] === "clipboard" && event[1] === "two"));
  assert.equal(f.state.copying, false);
}

process.stdout.write("Queue action contracts passed\n");
