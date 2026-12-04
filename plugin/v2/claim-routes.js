import { httpError, isTabId, readJson, sendJson } from "./contracts.js"

export function createClaimRoutes({ bodyLimit, claims, refreshSession, sessions, getExtensionVersion, setExtensionVersion }) {
  return {
    "POST /claim": async ({ req, res, origin }) => {
      const body = await readJson(req, bodyLimit)
      if (!isTabId(body.tabId) || typeof body.sessionId !== "string")
        throw new Error("tabId and sessionId are required")
      const live = await refreshSession(body.sessionId)
      if (!live || live.parentID || !sessions.has(body.sessionId))
        throw httpError(404, "Session is closed or not available in this OpenCode instance")
      const nextExtensionVersion = typeof body.extensionVersion === "string" ? body.extensionVersion : getExtensionVersion()
      if (typeof body.extensionVersion === "string")
        setExtensionVersion(body.extensionVersion)
      const prior = claims.get(Number(body.tabId))
      const now = new Date().toISOString()
      const fromBody = Array.isArray(body.trackedSessionIds)
        ? body.trackedSessionIds.filter((id) => typeof id === "string" && id && id !== body.sessionId)
        : []
      const fromPrior = Array.isArray(prior?.trackedSessionIds) ? prior.trackedSessionIds : []
      const tracked = []
      for (const id of [...fromPrior, ...fromBody]) {
        if (typeof id === "string" && id && id !== body.sessionId && !tracked.includes(id))
          tracked.push(id)
      }
      claims.set(Number(body.tabId), {
        sessionId: body.sessionId,
        claimedAt: prior?.claimedAt || now,
        lastSeenAt: now,
        extensionVersion: nextExtensionVersion,
        trackedSessionIds: tracked.slice(-8)
      })
      return sendJson(res, 200, { ok: true, sessionId: body.sessionId, trackedSessionIds: tracked.slice(-8) }, origin)
    },
    "POST /unclaim": async ({ req, res, origin }) => {
      const body = await readJson(req, bodyLimit)
      if (!isTabId(body.tabId))
        throw new Error("tabId is required")
      claims.delete(Number(body.tabId))
      if (typeof body.extensionVersion === "string")
        setExtensionVersion(body.extensionVersion)
      return sendJson(res, 200, { ok: true }, origin)
    }
  }
}
