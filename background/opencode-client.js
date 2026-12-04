"use strict";

function createOpenCodeClient({ fetchImpl, appId, portStart, portEnd, discoveryTimeoutMs }) {
  async function fetchJson(url, options = {}) {
    const { method = "GET", body, timeoutMs, throwOnHttp = true } = options;
    const controller = Number.isFinite(timeoutMs) ? new AbortController : null;
    const timeout = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
    try {
      const headers = {};
      let payloadBody;
      if (body !== undefined) {
        headers["content-type"] = "application/json";
        payloadBody = JSON.stringify(body);
      }
      const response = await fetchImpl(url, {
        method,
        headers,
        body: payloadBody,
        signal: controller?.signal
      });
      const payload = await response.json().catch(() => null);
      if (throwOnHttp && !response.ok)
        throw new Error(`status ${response.status}`);
      return { ok: response.ok, status: response.status, payload };
    } finally {
      if (timeout)
        clearTimeout(timeout);
    }
  }

  async function postJson(baseUrl, path, body) {
    const result = await fetchJson(`${baseUrl}${path}`, {
      method: "POST",
      body: body || {},
      throwOnHttp: false
    });
    const payload = result.payload || {};
    if (payload?.ok === false || !result.ok) {
      const message = typeof payload.error === "string" ? payload.error : `Request failed (${result.status})`;
      throw Object.assign(new Error(message), { status: result.status });
    }
    return payload;
  }

  async function discoverInstances() {
    const ports = Array.from({ length: portEnd - portStart + 1 }, (_, index) => portStart + index);
    const settled = await Promise.allSettled(ports.map(async (port) => {
      const result = await fetchJson(`http://127.0.0.1:${port}/status`, { timeoutMs: discoveryTimeoutMs });
      if (result.payload?.app !== appId)
        throw new Error("not annotation server");
      return { baseUrl: `http://127.0.0.1:${port}`, status: result.payload };
    }));
    return settled.filter((item) => item.status === "fulfilled").map((item) => item.value);
  }

  async function requestSessionState() {
    const instances = await discoverInstances();
    if (!instances.length)
      return { sessions: [], context: { reason: "plugin-not-found", instanceCount: 0 } };
    const byId = new Map;
    for (const instance of instances) {
      try {
        const result = await fetchJson(`${instance.baseUrl}/sessions`, { throwOnHttp: false });
        if (!result.ok)
          continue;
        const list = Array.isArray(result.payload?.sessions) ? result.payload.sessions : [];
        for (const item of list) {
          if (typeof item?.id !== "string" || item.id.startsWith("plugin:"))
            continue;
          const previous = byId.get(item.id);
          if (!previous || (Number(item?.updatedAt) || 0) >= (Number(previous?.updatedAt) || 0))
            byId.set(item.id, { ...item, baseUrl: instance.baseUrl });
        }
      } catch {}
    }
    const sessions = Array.from(byId.values());
    return { sessions, context: { reason: sessions.length ? undefined : "no-sessions", instanceCount: instances.length } };
  }

  async function checkServerStatus(baseUrl, timeoutMs) {
    try {
      const result = await fetchJson(`${baseUrl}/status`, { timeoutMs, throwOnHttp: false });
      return result.ok && result.payload?.app === appId;
    } catch {
      return false;
    }
  }

  return Object.freeze({ fetchJson, postJson, discoverInstances, requestSessionState, checkServerStatus });
}
