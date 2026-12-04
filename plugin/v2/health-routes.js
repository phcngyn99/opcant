import { sendJson } from "./contracts.js"

export function createHealthRoutes({ status, sessions, activities, getActiveSessionID, revalidateSessions, refreshSession }) {
  return {
    "GET /status": async ({ res, origin }) => sendJson(res, 200, status(), origin),
    "GET /sessions": async ({ res, origin }) => {
      await revalidateSessions()
      const activeSessionID = getActiveSessionID()
      if (activeSessionID && sessions.has(activeSessionID))
        await refreshSession(activeSessionID)
      const list = [...sessions.values()]
        .filter((item) => item && typeof item.id === "string" && !item.parentID)
        .sort((a, b) => b.updatedAt - a.updatedAt)
        .map((item) => ({ ...item, running: activities.get(item.id)?.state === "working" }))
      return sendJson(res, 200, { sessions: list }, origin)
    }
  }
}
