import { randomUUID } from "node:crypto"
import { appendFile, chmod, lstat, mkdir, readdir, stat, unlink, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { basename, join } from "node:path"
import { pathToFileURL } from "node:url"
import { createServer } from "node:http"

const APP_ID = "opencode-chrome-annotation"
const PORT_START = 39240
const PORT_END = 39260
const HOST = "127.0.0.1"
const CLAIM_TTL_MS = 5 * 60 * 1000
const BODY_LIMIT = 18 * 1024 * 1024
const MAX_SESSIONS = 200
const SCREENSHOT_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000
const CLOSE_GRACE_MS = 2000
const IMAGE_TYPES = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp" }

function httpError(status, message) {
  return Object.assign(new Error(message), { status })
}

function isSessionNotFound(error) {
  return error?._tag === "SessionNotFoundError" || error?._tag === "Session.NotFoundError"
}

function sendJson(res, status, body, origin) {
  if (origin) res.setHeader("Access-Control-Allow-Origin", origin)
  res.setHeader("Access-Control-Allow-Methods", "GET,POST,OPTIONS")
  res.setHeader("Access-Control-Allow-Headers", "content-type")
  res.setHeader("Content-Type", "application/json; charset=utf-8")
  res.statusCode = status
  res.end(JSON.stringify(body))
}

function extensionOrigin(req) {
  const origin = req.headers?.origin
  return typeof origin === "string" && /^(chrome|moz)-extension:\/\//.test(origin) ? origin : undefined
}

function readJson(req) {
  return new Promise((resolve, reject) => {
    const chunks = []
    let size = 0
    const finish = (settle, value) => {
      req.off("data", onData)
      req.off("end", onEnd)
      req.off("error", onError)
      settle(value)
    }
    const onData = (chunk) => {
      size += chunk.byteLength
      if (size > BODY_LIMIT) {
        chunks.length = 0
        finish(reject, httpError(413, "Request body too large"))
        return
      }
      chunks.push(chunk)
    }
    const onEnd = () => {
      const text = Buffer.concat(chunks).toString("utf8")
      try {
        finish(resolve, text ? JSON.parse(text) : {})
      } catch {
        finish(reject, new Error("Invalid JSON body"))
      }
    }
    const onError = (error) => finish(reject, error)
    req.on("data", onData)
    req.on("end", onEnd)
    req.on("error", onError)
  })
}

function filenamePart(value) {
  return String(value || "annotation")
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80) || "annotation"
}

function imageData(value) {
  const match = String(value || "").match(/^data:([^;,]+)?;base64,(.+)$/)
  if (!match) throw new Error("Annotation screenshot must be a base64 data URL")
  const mime = (match[1] || "").toLowerCase()
  if (!Object.hasOwn(IMAGE_TYPES, mime)) throw new Error("Annotation screenshot must be a PNG, JPEG or WebP image")
  return { mime, bytes: Buffer.from(match[2], "base64") }
}

function isTabId(value) {
  return Number.isInteger(value) && value >= 0
}

function annotationPrompt(annotation) {
  const page = annotation.page || {}
  const element = annotation.element || {}
  const rect = element.rect || {}
  const isArea = element.tag === "region" || element.tag === "viewport"
  const viewport = annotation.viewport || {}
  return [
    "Browser annotation from Chrome",
    "",
    "User comment:",
    typeof annotation.comment === "string" && annotation.comment.trim() ? annotation.comment.trim() : "(no comment provided)",
    "",
    "Page:",
    `Title: ${page.title || ""}`,
    `URL: ${page.url || ""}`,
    typeof annotation.tabId === "number" ? `Tab ID: ${annotation.tabId}` : "Tab ID:",
    `Viewport: width=${viewport.width ?? ""} height=${viewport.height ?? ""} devicePixelRatio=${viewport.devicePixelRatio ?? ""}`,
    "",
    element.tag === "viewport" ? "Full viewport:" : isArea ? "Selected viewport area:" : "Selected element:",
    ...(isArea ? [] : [
      `Selector: ${element.selector || ""}`,
      ...(element.domPath ? [`DOM path: ${element.domPath}`] : []),
      `Tag: ${element.tag || ""}`,
      `Role: ${element.role || ""}`,
      `Text: ${element.text || ""}`,
      `Aria label: ${element.ariaLabel || ""}`,
    ]),
    `Rect: x=${rect.x ?? ""} y=${rect.y ?? ""} width=${rect.width ?? ""} height=${rect.height ?? ""}`,
    "",
    "Inspect the screenshot and selection metadata, then make the appropriate code change.",
  ].join("\n")
}

export default {
  id: "opencode.chrome-annotation-v2",
  async setup(ctx) {
    const uid = typeof process.getuid === "function" ? process.getuid() : "user"
    const runtimeDir = join(process.env.XDG_RUNTIME_DIR || tmpdir(), `opencode-chrome-annotation-v2-${uid}`)
    const annotationDir = join(runtimeDir, "annotations")
    const logPath = join(runtimeDir, "plugin.log")
    const sessions = new Map()
    const claims = new Map()
    const activities = new Map()
    const activityStreams = new Map()
    const activityInstanceId = randomUUID()
    const controller = new AbortController()
    let activeSessionID
    let lastAnnotation
    let extensionVersion
    let port
    let server
    let sessionWrite = Promise.resolve()

    await mkdir(annotationDir, { recursive: true, mode: 0o700 })
    const runtimeStat = await lstat(runtimeDir)
    if (runtimeStat.isSymbolicLink() || !runtimeStat.isDirectory()) throw new Error(`Unsafe runtime directory: ${runtimeDir}`)
    if (typeof process.getuid === "function" && runtimeStat.uid !== process.getuid()) {
      throw new Error(`Runtime directory is not owned by the current user: ${runtimeDir}`)
    }
    await chmod(runtimeDir, 0o700)
    await chmod(annotationDir, 0o700).catch(() => {})
    const log = async (message) => appendFile(logPath, `[${new Date().toISOString()}] ${message}\n`).catch(() => {})
    const trimSessions = () => {
      if (sessions.size <= MAX_SESSIONS) return
      const keep = new Set([...sessions.values()].sort((a, b) => b.updatedAt - a.updatedAt).slice(0, MAX_SESSIONS).map((item) => item.id))
      for (const id of sessions.keys()) if (!keep.has(id)) sessions.delete(id)
    }
    const persistSessions = () => {
      trimSessions()
      const snapshot = [...sessions.values()]
      sessionWrite = sessionWrite
        .then(() => ctx.storage.set("sessions", snapshot))
        .catch((error) => log(`session cache write failed: ${String(error)}`))
      return sessionWrite
    }
    const cachedSessions = await ctx.storage.get("sessions")
    if (Array.isArray(cachedSessions)) {
      for (const item of cachedSessions) {
        if (item && typeof item.id === "string" && !item.id.startsWith("v2-plugin:")) sessions.set(item.id, item)
      }
      trimSessions()
    }
    const pruneScreenshots = async () => {
      const cutoff = Date.now() - SCREENSHOT_MAX_AGE_MS
      for (const name of await readdir(annotationDir)) {
        const filePath = join(annotationDir, name)
        const info = await stat(filePath)
        if (info.isFile() && info.mtimeMs < cutoff) await unlink(filePath)
      }
    }
    void pruneScreenshots().catch(() => {})
    const remember = (info) => {
      if (!info?.id || info.parentID) return
      sessions.set(info.id, {
        id: info.id,
        title: info.title || `Session ${String(info.id).slice(0, 8)}`,
        directory: info.location?.directory || ctx.location.directory,
        status: "open",
        updatedAt: info.time?.updated || info.time?.created || Date.now(),
      })
    }
    const forget = (sessionID) => {
      const existed = sessions.delete(sessionID)
      for (const [tabId, claim] of claims) if (claim.sessionId === sessionID) claims.delete(tabId)
      if (activeSessionID === sessionID) activeSessionID = undefined
      return existed
    }
    const refreshSession = async (sessionID) => {
      try {
        const info = await ctx.session.get({ sessionID })
        remember(info)
        return info
      } catch (error) {
        if (isSessionNotFound(error) && forget(sessionID)) await persistSessions()
        return null
      }
    }
    const revalidateSessions = async () => {
      const ids = [...sessions.keys()]
      if (!ids.length) return
      let changed = false
      await Promise.all(ids.map(async (sessionID) => {
        try {
          const info = await ctx.session.get({ sessionID })
          if (!info || info.parentID) {
            if (forget(sessionID)) changed = true
            activities.delete(sessionID)
            return
          }
          remember(info)
        } catch (error) {
          if (isSessionNotFound(error)) {
            if (forget(sessionID)) changed = true
            activities.delete(sessionID)
          }
        }
      }))
      if (changed) await persistSessions()
    }
    const sessionIdOf = (value) => {
      if (!value) return null
      if (typeof value === "string") return value
      if (typeof value.id === "string") return value.id
      if (typeof value.sessionID === "string") return value.sessionID
      if (typeof value.sessionId === "string") return value.sessionId
      if (value.data) return sessionIdOf(value.data)
      return null
    }
    const ensureTargetSession = async (parentSessionId, mode) => {
      if (mode !== "fork" && mode !== "subagent") throw httpError(400, "mode must be fork or subagent")
      const parent = await refreshSession(parentSessionId)
      if (!parent || parent.parentID) throw httpError(404, "Parent session is closed or not available")
      const parentTitle = parent.title || parentSessionId.slice(0, 8)
      const title =
        mode === "fork" ? `Anno Pro Max fork · ${parentTitle}`.slice(0, 120) : `Anno Pro Max sub · ${parentTitle}`.slice(0, 120)
      const directory = parent.location?.directory || parent.directory || ctx.location.directory
      let created = null
      if (mode === "fork") {
        if (typeof ctx.session.fork === "function") {
          created = await ctx.session.fork({ sessionID: parentSessionId, title })
        } else if (typeof ctx.session.create === "function") {
          created = await ctx.session.create({ title, directory, location: { directory } })
        } else {
          throw httpError(501, "This OpenCode version cannot create fork sessions from the plugin")
        }
      } else if (typeof ctx.session.create === "function") {
        created = await ctx.session.create({
          title,
          directory,
          location: { directory },
          parentID: parentSessionId,
          parentId: parentSessionId,
        })
      } else if (typeof ctx.session.spawn === "function") {
        created = await ctx.session.spawn({ sessionID: parentSessionId, title })
      } else if (typeof ctx.session.child === "function") {
        created = await ctx.session.child({ sessionID: parentSessionId, title })
      } else {
        throw httpError(501, "This OpenCode version cannot create subagent sessions from the plugin")
      }
      const sessionID = sessionIdOf(created)
      if (!sessionID) throw httpError(500, "OpenCode did not return a session id")
      try {
        const info = await ctx.session.get({ sessionID })
        if (mode === "fork") remember(info || { id: sessionID, title, location: { directory } })
        else if (info && !info.parentID) {
          sessions.delete(sessionID)
        }
      } catch {
        if (mode === "fork") remember({ id: sessionID, title, location: { directory }, time: { created: Date.now() } })
      }
      if (mode === "fork") await persistSessions()
      return sessionID
    }
    const listClaims = () => {
      const cutoff = Date.now() - CLAIM_TTL_MS
      for (const [tabId, claim] of claims) {
        if (Date.parse(claim.lastSeenAt) < cutoff) claims.delete(tabId)
      }
      return [...claims.entries()].map(([tabId, claim]) => ({ tabId, ...claim })).sort((a, b) => a.tabId - b.tabId)
    }
    const setActivity = (sessionID, state, detail, executionId) => {
      if (typeof sessionID !== "string" || !sessionID) return
      const previous = activities.get(sessionID)
      const now = new Date().toISOString()
      activities.set(sessionID, {
        sessionId: sessionID,
        instanceId: activityInstanceId,
        state,
        since: state === previous?.state ? previous.since : now,
        updatedAt: now,
        executionId: Number.isInteger(executionId) ? executionId : Number(previous?.executionId) || 0,
        detail: detail || null,
      })
      for (const [stream, { tabId, sessionId }] of activityStreams) {
        const claim = claims.get(tabId)
        if (claim?.sessionId !== sessionId) {
          stream.end()
        } else if (sessionID === sessionId || claim.trackedSessionIds?.includes(sessionID)) {
          if (!stream.write("data: activity\n\n")) stream.end()
        }
      }
      if (activities.size > 200) {
        const oldest = [...activities.entries()].sort((a, b) => Date.parse(a[1].updatedAt) - Date.parse(b[1].updatedAt))
        for (const [id] of oldest.slice(0, activities.size - 200)) activities.delete(id)
      }
    }
    const activityFor = (sessionID) => (typeof sessionID === "string" ? activities.get(sessionID) || null : null)
    const status = () => ({
      app: APP_ID,
      version: `opencode-annotate-v2/${ctx.app.version}`,
      instanceId: `plugin:v2:${uid}:${port || "starting"}`,
      sessionId: `plugin:v2:${uid}:${port || "starting"}`,
      opencodeSessionId: activeSessionID || null,
      directory: ctx.location.directory,
      runtimeBaseDir: runtimeDir,
      annotationDir,
      logPath,
      server: { status: server ? "listening" : "starting", host: HOST, port: port || null },
      port: port || null,
      lastExtensionVersion: extensionVersion || null,
      claimTtlMs: CLAIM_TTL_MS,
      claims: listClaims(),
      activities: [...activities.values()].sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt)).slice(0, 20),
      lastAnnotation: lastAnnotation || null,
    })
    const submitAnnotation = async (sessionID, annotation) => {
      if (typeof sessionID !== "string" || !sessionID || sessionID.startsWith("plugin:v2:")) {
        throw new Error("Choose an OpenCode session before sending an annotation")
      }
      await refreshSession(sessionID)
      const text = annotationPrompt(annotation)
      const files = []
      const images = Array.isArray(annotation.attachment)
        ? annotation.attachment
        : [{ dataUrl: annotation.attachment }]
      for (const { dataUrl, number } of [{ dataUrl: annotation.screenshot?.dataUrl }, ...images]) {
        if (!dataUrl) continue
        const { mime, bytes } = imageData(dataUrl)
        const filename = `${Date.now()}-${randomUUID().slice(0, 8)}-${filenamePart(annotation.page?.title || annotation.element?.tag)}.${IMAGE_TYPES[mime]}`
        const filePath = join(annotationDir, filename)
        await writeFile(filePath, bytes, { mode: 0o600 })
        files.push({
          uri: pathToFileURL(filePath).href,
          name: Number.isSafeInteger(number) ? `IMG #${number}.${IMAGE_TYPES[mime]}` : filename
        })
      }
      lastAnnotation = { ok: null, sessionId: sessionID, phase: "received", time: new Date().toISOString() }
      const prior = activities.get(sessionID)
      if (!prior || prior.state !== "working") setActivity(sessionID, "queued")
      await ctx.session.prompt({ sessionID, text, files, delivery: "queue" })
      lastAnnotation = { ok: true, sessionId: sessionID, time: new Date().toISOString() }
    }

    const handle = async (req, res) => {
      const origin = extensionOrigin(req)
      if (req.headers.origin !== undefined && !origin) {
        req.resume()
        return sendJson(res, 403, { ok: false, error: "Forbidden origin" })
      }
      const host = String(req.headers.host || "").toLowerCase()
      if (host !== `127.0.0.1:${port}` && host !== `localhost:${port}`) {
        req.resume()
        return sendJson(res, 403, { ok: false, error: "Forbidden host" })
      }
      if (req.method === "OPTIONS") return sendJson(res, 200, { ok: true }, origin)
      if (req.method === "POST" && !/^application\/json/i.test(String(req.headers["content-type"] || ""))) {
        req.resume()
        return sendJson(res, 415, { ok: false, error: "Content-Type must be application/json" }, origin)
      }
      try {
        const url = new URL(req.url || "/", `http://${HOST}:${port}`)
        if (req.method === "GET" && url.pathname === "/status") return sendJson(res, 200, status(), origin)
        if (req.method === "GET" && url.pathname === "/sessions") {
          await revalidateSessions()
          if (activeSessionID && sessions.has(activeSessionID)) await refreshSession(activeSessionID)
          const list = [...sessions.values()]
            .filter((item) => item && typeof item.id === "string" && !item.parentID)
            .sort((a, b) => b.updatedAt - a.updatedAt)
            .map((item) => ({ ...item, running: activities.get(item.id)?.state === "working" }))
          return sendJson(res, 200, { sessions: list }, origin)
        }
        if (req.method === "GET" && url.pathname === "/activity/events") {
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
          return
        }
        if (req.method === "GET" && url.pathname === "/activity") {
          const sessionID = url.searchParams.get("sessionId")
          const tabIdRaw = url.searchParams.get("tabId")
          const tabId = tabIdRaw != null && tabIdRaw !== "" ? Number(tabIdRaw) : null
          if (Number.isInteger(tabId)) {
            const claim = claims.get(tabId)
            if (!claim?.sessionId) {
              return sendJson(res, 200, { sessionId: null, activity: null, activities: [], claimed: false }, origin)
            }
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
              claimed: true,
            }, origin)
          }
          if (sessionID) {
            const claimForSession = [...claims.values()].find((claim) => {
              if (claim.sessionId === sessionID) return true
              return Array.isArray(claim.trackedSessionIds) && claim.trackedSessionIds.includes(sessionID)
            })
            const activity = activityFor(sessionID)
            return sendJson(res, 200, {
              sessionId: sessionID,
              activity,
              activityInstanceId,
              executionId: activity?.executionId || 0,
              claimed: Boolean(claimForSession),
            }, origin)
          }
          return sendJson(res, 200, {
            activities: [...activities.values()].sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt)).slice(0, 20),
          }, origin)
        }
        if (req.method === "POST" && url.pathname === "/claim") {
          const body = await readJson(req)
          if (!isTabId(body.tabId) || typeof body.sessionId !== "string") throw new Error("tabId and sessionId are required")
          const live = await refreshSession(body.sessionId)
          if (!live || live.parentID || !sessions.has(body.sessionId)) {
            throw httpError(404, "Session is closed or not available in this OpenCode instance")
          }
          extensionVersion = typeof body.extensionVersion === "string" ? body.extensionVersion : extensionVersion
          const prior = claims.get(Number(body.tabId))
          const now = new Date().toISOString()
          const fromBody = Array.isArray(body.trackedSessionIds)
            ? body.trackedSessionIds.filter((id) => typeof id === "string" && id && id !== body.sessionId)
            : []
          const fromPrior = Array.isArray(prior?.trackedSessionIds) ? prior.trackedSessionIds : []
          const tracked = []
          for (const id of [...fromPrior, ...fromBody]) {
            if (typeof id === "string" && id && id !== body.sessionId && !tracked.includes(id)) tracked.push(id)
          }
          claims.set(Number(body.tabId), {
            sessionId: body.sessionId,
            claimedAt: prior?.claimedAt || now,
            lastSeenAt: now,
            extensionVersion,
            trackedSessionIds: tracked.slice(-8),
          })
          return sendJson(res, 200, { ok: true, sessionId: body.sessionId, trackedSessionIds: tracked.slice(-8) }, origin)
        }
        if (req.method === "POST" && url.pathname === "/unclaim") {
          const body = await readJson(req)
          if (!isTabId(body.tabId)) throw new Error("tabId is required")
          claims.delete(Number(body.tabId))
          extensionVersion = typeof body.extensionVersion === "string" ? body.extensionVersion : extensionVersion
          return sendJson(res, 200, { ok: true }, origin)
        }
        if (req.method === "POST" && ["/permissions/list", "/permissions/reply"].includes(url.pathname)) {
          if (!origin) throw httpError(403, "Extension origin required")
          if (typeof ctx.permission?.list !== "function" || typeof ctx.permission?.reply !== "function") {
            throw httpError(501, "This OpenCode version does not support permission replies")
          }
          const body = await readJson(req)
          const claim = listClaims().find((item) => item.tabId === body.tabId)
          if (!claim || claim.sessionId !== body.sessionId) throw httpError(403, "Chat is no longer connected")
          const sessionID = claim.sessionId
          const pending = await ctx.permission.list({ sessionID })
          if (url.pathname === "/permissions/list") {
            const requests = pending.map(({ id, action, resources, message }) => ({ id, action, resources, message }))
            return sendJson(res, 200, { requests }, origin)
          }
          if (!["once", "reject"].includes(body.decision)) throw httpError(400, "Invalid permission decision")
          if (!pending.some((request) => request.id === body.requestId)) throw httpError(404, "Permission request is no longer pending")
          await ctx.permission.reply({ sessionID, requestID: body.requestId, decision: body.decision })
          return sendJson(res, 200, { ok: true }, origin)
        }
        if (req.method === "POST" && url.pathname === "/annotation") {
          const body = await readJson(req)
          if (!isTabId(body.tabId) || !body.annotation || typeof body.annotation !== "object") throw new Error("tabId and annotation are required")
          const claim = claims.get(Number(body.tabId))
          if (!claim?.sessionId) throw new Error("Link this tab to an OpenCode session first")
          const targetSessionID = typeof body.sessionId === "string" && body.sessionId ? body.sessionId : claim.sessionId
          await submitAnnotation(targetSessionID, { ...body.annotation, tabId: Number(body.tabId) })
          const now = new Date().toISOString()
          const tracked = Array.isArray(claim.trackedSessionIds) ? claim.trackedSessionIds.slice() : []
          if (targetSessionID !== claim.sessionId && !tracked.includes(targetSessionID)) tracked.push(targetSessionID)
          claims.set(Number(body.tabId), {
            ...claim,
            sessionId: claim.sessionId,
            claimedAt: claim.claimedAt || now,
            lastSeenAt: now,
            trackedSessionIds: tracked.slice(-8),
          })
          return sendJson(res, 200, { ok: true, sessionId: targetSessionID, claimSessionId: claim.sessionId }, origin)
        }
        if (req.method === "POST" && url.pathname === "/session/ensure-target") {
          const body = await readJson(req)
          const parentSessionId = typeof body.parentSessionId === "string" ? body.parentSessionId : ""
          const mode = body.mode === "subagent" ? body.mode : ""
          if (!parentSessionId || parentSessionId.startsWith("plugin:v2:")) throw new Error("parentSessionId is required")
          if (!mode) throw httpError(400, "mode must be subagent")
          const sessionId = await ensureTargetSession(parentSessionId, mode)
          return sendJson(res, 200, { ok: true, sessionId, mode }, origin)
        }
        if (req.method === "POST" && url.pathname === "/session/close") {
          const body = await readJson(req)
          const sessionID = body.sessionId
          if (typeof sessionID !== "string" || !sessionID || sessionID.startsWith("plugin:v2:")) throw new Error("sessionId is required")
          if (typeof ctx.session.remove !== "function") {
            return sendJson(res, 501, { ok: false, error: "This OpenCode version does not let plugins close sessions; close it in OpenCode" }, origin)
          }
          try {
            await ctx.session.remove({ sessionID })
          } catch (error) {
            if (!isSessionNotFound(error)) throw error
          }
          forget(sessionID)
          await persistSessions()
          return sendJson(res, 200, { ok: true, sessionId: sessionID }, origin)
        }
        return sendJson(res, 404, { ok: false, error: "Not found" }, origin)
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error)
        await log(`request failed: ${message}`)
        const status = error?.status || 400
        if (status === 413) {
          res.setHeader("Connection", "close")
          req.resume()
        }
        return sendJson(res, status, { ok: false, error: message }, origin)
      }
    }

    await ctx.session.hook("prompt", async (event) => {
      const sessionID = event.sessionID
      const previous = activeSessionID
      activeSessionID = sessionID
      refreshSession(sessionID)
        .then((info) => {
          if (info?.parentID && activeSessionID === sessionID) activeSessionID = previous
          return persistSessions()
        })
        .catch((error) => log(`prompt hook refresh failed: ${String(error)}`))
    })
    await ctx.tool.transform((editor) => {
      editor.add({
        name: "chrome_status",
        description: "Report OpenCode Chrome Annotation server, session, tab claims, and last annotation status.",
        input: { type: "object", properties: {}, additionalProperties: false },
        execute: async () => ({ content: JSON.stringify(status(), null, 2) }),
      })
    })

    void (async () => {
      try {
        for await (const event of ctx.event.subscribe({ signal: controller.signal })) {
          if (event.type === "session.created") {
            const data = event.data
            if (data.location?.directory && data.location.directory !== ctx.location.directory) continue
            remember({ id: data.sessionID, parentID: data.parentID, title: data.title, location: data.location, time: { created: event.created } })
            await persistSessions()
          } else if (event.type === "session.renamed") {
            const session = sessions.get(event.data.sessionID)
            if (session) session.title = event.data.title
            await persistSessions()
          } else if (event.type === "session.deleted") {
            forget(event.data.sessionID)
            activities.delete(event.data.sessionID)
            await persistSessions()
          } else if (event.type === "session.execution.started") {
            const previous = activities.get(event.data.sessionID)
            setActivity(event.data.sessionID, "working", null, (Number(previous?.executionId) || 0) + 1)
          } else if (event.type === "session.execution.succeeded") {
            setActivity(event.data.sessionID, "done")
          } else if (event.type === "session.execution.failed") {
            setActivity(event.data.sessionID, "failed", event.data.error ? String(event.data.error) : null)
          } else if (event.type === "session.execution.cancelled" || event.type === "session.execution.aborted") {
            setActivity(event.data.sessionID, "cancelled")
          } else if (event.type === "session.execution.queued" || event.type === "session.inbox.enqueued") {
            const current = activities.get(event.data.sessionID)
            if (!current || current.state !== "working") setActivity(event.data.sessionID, "queued")
          }
        }
      } catch (error) {
        if (!controller.signal.aborted) await log(`event subscription failed: ${String(error)}`)
      }
    })()

    for (let candidate = PORT_START; candidate <= PORT_END; candidate++) {
      const candidateServer = createServer(handle)
      const listening = await new Promise((resolve) => {
        const onError = () => resolve(false)
        candidateServer.once("error", onError)
        candidateServer.listen(candidate, HOST, () => {
          candidateServer.off("error", onError)
          resolve(true)
        })
      })
      if (!listening) continue
      server = candidateServer
      port = candidate
      break
    }
    if (!server) throw new Error(`Could not bind Chrome annotation server on ${HOST}:${PORT_START}-${PORT_END}`)
    server.on("error", (error) => void log(`server error: ${String(error)}`))
    await log(`V2 annotation server listening on ${HOST}:${port}`)

    let closing
    return () => {
      closing ??= (async () => {
        controller.abort()
        for (const stream of activityStreams.keys()) stream.end()
        await new Promise((resolve) => {
          const timer = setTimeout(() => server.closeAllConnections(), CLOSE_GRACE_MS)
          server.close(() => {
            clearTimeout(timer)
            resolve()
          })
        })
        await sessionWrite
      })()
      return closing
    }
  },
}
