import { httpError, readJson, sendJson } from "./contracts.js"

export function createPermissionRoutes({ bodyLimit, permissionService, listClaims }) {
  const reply = async ({ req, res, url, origin }) => {
    if (!origin)
      throw httpError(403, "Extension origin required")
    if (typeof permissionService?.list !== "function" || typeof permissionService?.reply !== "function")
      throw httpError(501, "This OpenCode version does not support permission replies")
    const body = await readJson(req, bodyLimit)
    const claim = listClaims().find((item) => item.tabId === body.tabId)
    if (!claim || claim.sessionId !== body.sessionId)
      throw httpError(403, "Chat is no longer connected")
    const sessionID = claim.sessionId
    const pending = await permissionService.list({ sessionID })
    if (url.pathname === "/permissions/list") {
      const requests = pending.map(({ id, action, resources, message }) => ({ id, action, resources, message }))
      return sendJson(res, 200, { requests }, origin)
    }
    if (!["once", "reject"].includes(body.decision))
      throw httpError(400, "Invalid permission decision")
    if (!pending.some((request) => request.id === body.requestId))
      throw httpError(404, "Permission request is no longer pending")
    await permissionService.reply({ sessionID, requestID: body.requestId, decision: body.decision })
    return sendJson(res, 200, { ok: true }, origin)
  }

  return {
    "POST /permissions/list": reply,
    "POST /permissions/reply": reply
  }
}
