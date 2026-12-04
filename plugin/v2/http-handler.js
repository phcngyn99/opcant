import { extensionOrigin, sendJson } from "./contracts.js"
import { createPluginRoutes } from "./http-routes.js"

export function createHttpHandler(dependencies) {
  const { host, getPort, bodyLimit, log } = dependencies
  const routes = createPluginRoutes(dependencies)

  return async function handle(req, res) {
    const origin = extensionOrigin(req)
    if (req.headers.origin !== undefined && !origin) {
      req.resume()
      return sendJson(res, 403, { ok: false, error: "Forbidden origin" })
    }
    const requestHost = String(req.headers.host || "").toLowerCase()
    if (requestHost !== `${host}:${getPort()}` && requestHost !== `localhost:${getPort()}`) {
      req.resume()
      return sendJson(res, 403, { ok: false, error: "Forbidden host" })
    }
    if (req.method === "OPTIONS")
      return sendJson(res, 200, { ok: true }, origin)
    if (req.method === "POST" && !/^application\/json/i.test(String(req.headers["content-type"] || ""))) {
      req.resume()
      return sendJson(res, 415, { ok: false, error: "Content-Type must be application/json" }, origin)
    }
    try {
      const url = new URL(req.url || "/", `http://${host}:${getPort()}`)
      const route = routes[`${req.method} ${url.pathname}`]
      if (!route)
        return sendJson(res, 404, { ok: false, error: "Not found" }, origin)
      return await route({ req, res, url, origin })
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      await log(`request failed: ${message}`)
      const errorStatus = error?.status || 400
      if (errorStatus === 413) {
        res.setHeader("Connection", "close")
        req.resume()
      }
      return sendJson(res, errorStatus, { ok: false, error: message }, origin)
    }
  }
}
