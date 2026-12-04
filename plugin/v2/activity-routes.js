import { httpError, sendJson } from "./contracts.js"

function createActivityStreamRoute({ claims, activityStreams }) {
  return async ({ req, res, url, origin }) => {
    const tabId = Number(url.searchParams.get("tabId"))
    const sessionId = url.searchParams.get("sessionId")
    if (!origin || !sessionId || claims.get(tabId)?.sessionId !== sessionId)
      throw httpError(403, "Chat is no longer connected")
    res.writeHead(200, {
      "Access-Control-Allow-Origin": origin,
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache"
    })
    activityStreams.set(res, { tabId, sessionId })
    res.once("close", () => activityStreams.delete(res))
    res.write("data: activity\n\n")
  }
}

function createClaimActivityRoute({ claims, activityFor, activities, activityInstanceId }) {
  return async ({ res, url, origin }) => {
    const sessionID = url.searchParams.get("sessionId")
    const tabIdRaw = url.searchParams.get("tabId")
    const tabId = tabIdRaw != null && tabIdRaw !== "" ? Number(tabIdRaw) : null
    if (Number.isInteger(tabId)) {
      const claim = claims.get(tabId)
      if (!claim?.sessionId)
        return sendJson(res, 200, { sessionId: null, activity: null, activities: [], claimed: false }, origin)
      const ids = [claim.sessionId, ...(Array.isArray(claim.trackedSessionIds) ? claim.trackedSessionIds : [])]
      const unique = [...new Set(ids.filter((id) => typeof id === "string" && id))]
      const list = unique.map((id) => activityFor(id)).filter(Boolean)
      const rank = { working: 4, queued: 3, failed: 2, done: 1, cancelled: 0 }
      list.sort((a, b) => (rank[b.state] || 0) - (rank[a.state] || 0) || Date.parse(b.updatedAt) - Date.parse(a.updatedAt))
      return sendJson(res, 200, {
        sessionId: claim.sessionId,
        activity: list[0] || null,
        activities: list.slice(0, 8),
        trackedSessionIds: unique,
        activityInstanceId,
        claimed: true
      }, origin)
    }
    if (sessionID) {
      const claimForSession = [...claims.values()].find((claim) =>
        claim.sessionId === sessionID || (Array.isArray(claim.trackedSessionIds) && claim.trackedSessionIds.includes(sessionID)))
      const activity = activityFor(sessionID)
      return sendJson(res, 200, {
        sessionId: sessionID,
        activity,
        activityInstanceId,
        executionId: activity?.executionId || 0,
        claimed: Boolean(claimForSession)
      }, origin)
    }
    return sendJson(res, 200, {
      activities: [...activities.values()].sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt)).slice(0, 20)
    }, origin)
  }
}

export function createActivityRoutes(dependencies) {
  return {
    "GET /activity/events": createActivityStreamRoute(dependencies),
    "GET /activity": createClaimActivityRoute(dependencies)
  }
}
