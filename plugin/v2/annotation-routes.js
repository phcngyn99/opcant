import { isTabId, readJson, sendJson } from "./contracts.js"

export function createAnnotationRoutes({ bodyLimit, claims, submitAnnotation }) {
  return {
    "POST /annotation": async ({ req, res, origin }) => {
      const body = await readJson(req, bodyLimit)
      if (!isTabId(body.tabId) || !body.annotation || typeof body.annotation !== "object")
        throw new Error("tabId and annotation are required")
      const claim = claims.get(Number(body.tabId))
      if (!claim?.sessionId)
        throw new Error("Link this tab to an OpenCode session first")
      const targetSessionID = typeof body.sessionId === "string" && body.sessionId ? body.sessionId : claim.sessionId
      await submitAnnotation(targetSessionID, { ...body.annotation, tabId: Number(body.tabId) })
      const now = new Date().toISOString()
      const tracked = Array.isArray(claim.trackedSessionIds) ? claim.trackedSessionIds.slice() : []
      if (targetSessionID !== claim.sessionId && !tracked.includes(targetSessionID))
        tracked.push(targetSessionID)
      claims.set(Number(body.tabId), {
        ...claim,
        sessionId: claim.sessionId,
        claimedAt: claim.claimedAt || now,
        lastSeenAt: now,
        trackedSessionIds: tracked.slice(-8)
      })
      return sendJson(res, 200, { ok: true, sessionId: targetSessionID, claimSessionId: claim.sessionId }, origin)
    }
  }
}
