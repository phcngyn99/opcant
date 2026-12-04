import { httpError, isSessionNotFound, readJson, sendJson } from "./contracts.js"

export function createTargetSessionRoutes({ bodyLimit, ensureTargetSession, removeSession, forget, persistSessions }) {
  return {
    "POST /session/ensure-target": async ({ req, res, origin }) => {
      const body = await readJson(req, bodyLimit)
      const parentSessionId = typeof body.parentSessionId === "string" ? body.parentSessionId : ""
      const mode = body.mode === "subagent" ? body.mode : ""
      if (!parentSessionId || parentSessionId.startsWith("plugin:v2:"))
        throw new Error("parentSessionId is required")
      if (!mode)
        throw httpError(400, "mode must be subagent")
      const sessionId = await ensureTargetSession(parentSessionId, mode)
      return sendJson(res, 200, { ok: true, sessionId, mode }, origin)
    },
    "POST /session/close": async ({ req, res, origin }) => {
      const body = await readJson(req, bodyLimit)
      const sessionID = body.sessionId
      if (typeof sessionID !== "string" || !sessionID || sessionID.startsWith("plugin:v2:"))
        throw new Error("sessionId is required")
      if (typeof removeSession !== "function")
        return sendJson(res, 501, { ok: false, error: "This OpenCode version does not let plugins close sessions; close it in OpenCode" }, origin)
      try {
        await removeSession({ sessionID })
      } catch (error) {
        if (!isSessionNotFound(error))
          throw error
      }
      forget(sessionID)
      await persistSessions()
      return sendJson(res, 200, { ok: true, sessionId: sessionID }, origin)
    }
  }
}
