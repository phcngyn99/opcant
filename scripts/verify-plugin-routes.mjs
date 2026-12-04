import assert from "node:assert/strict";
import { createPluginRoutes } from "../plugin/v2/http-routes.js";

const routes = createPluginRoutes({});
assert.deepEqual(Object.keys(routes).sort(), [
  "GET /activity",
  "GET /activity/events",
  "GET /sessions",
  "GET /status",
  "POST /annotation",
  "POST /claim",
  "POST /permissions/list",
  "POST /permissions/reply",
  "POST /session/close",
  "POST /session/ensure-target",
  "POST /unclaim"
]);
for (const [name, handler] of Object.entries(routes))
  assert.equal(typeof handler, "function", `${name} is registered as a handler`);

console.log("Plugin route registry contracts passed");
