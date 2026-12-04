import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const scope = { AbortController, clearTimeout, setTimeout };
vm.createContext(scope);
vm.runInContext(fs.readFileSync(new URL("../background/opencode-client.js", import.meta.url), "utf8"), scope);

const calls = [];
const client = scope.createOpenCodeClient({
  appId: "anno-test",
  portStart: 39240,
  portEnd: 39241,
  discoveryTimeoutMs: 10,
  fetchImpl: async (url, options = {}) => {
    calls.push({ url, options });
    if (url.endsWith("/sessions"))
      return { ok: true, status: 200, json: async () => ({ sessions: [{ id: "s1", updatedAt: 2 }, { id: "plugin:internal" }] }) };
    return { ok: true, status: 200, json: async () => ({ app: "anno-test" }) };
  }
});

const instances = await client.discoverInstances();
assert.equal(instances.length, 2);
const state = await client.requestSessionState();
assert.deepEqual(Array.from(state.sessions, (session) => session.id), ["s1"]);
assert.equal(state.sessions[0].baseUrl, "http://127.0.0.1:39241");
assert.equal(state.context.instanceCount, 2);
assert.equal(await client.checkServerStatus("http://127.0.0.1:39240", 20), true);
assert.equal(calls[0].options.signal instanceof AbortSignal, true);
assert.equal(Object.isFrozen(client), true);

process.stdout.write("OpenCode client contracts passed\n");
