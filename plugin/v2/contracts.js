export const IMAGE_TYPES = Object.freeze({
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp"
});

export function httpError(status, message) {
  return Object.assign(new Error(message), { status });
}

export function isSessionNotFound(error) {
  return error?._tag === "SessionNotFoundError" || error?._tag === "Session.NotFoundError";
}

export function sendJson(res, status, body, origin) {
  if (origin)
    res.setHeader("Access-Control-Allow-Origin", origin);
  res.setHeader("Access-Control-Allow-Methods", "GET,POST,OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "content-type");
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.statusCode = status;
  res.end(JSON.stringify(body));
}

export function extensionOrigin(req) {
  const origin = req.headers?.origin;
  return typeof origin === "string" && /^(chrome|moz)-extension:\/\//.test(origin) ? origin : undefined;
}

export function readJson(req, bodyLimit) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    const finish = (settle, value) => {
      req.off("data", onData);
      req.off("end", onEnd);
      req.off("error", onError);
      settle(value);
    };
    const onData = (chunk) => {
      size += chunk.byteLength;
      if (size > bodyLimit) {
        chunks.length = 0;
        finish(reject, httpError(413, "Request body too large"));
        return;
      }
      chunks.push(chunk);
    };
    const onEnd = () => {
      const text = Buffer.concat(chunks).toString("utf8");
      try {
        finish(resolve, text ? JSON.parse(text) : {});
      } catch {
        finish(reject, new Error("Invalid JSON body"));
      }
    };
    const onError = (error) => finish(reject, error);
    req.on("data", onData);
    req.on("end", onEnd);
    req.on("error", onError);
  });
}

export function filenamePart(value) {
  return String(value || "annotation")
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80) || "annotation";
}

export function imageData(value) {
  const match = String(value || "").match(/^data:([^;,]+)?;base64,(.+)$/);
  if (!match)
    throw new Error("Annotation screenshot must be a base64 data URL");
  const mime = (match[1] || "").toLowerCase();
  if (!Object.hasOwn(IMAGE_TYPES, mime))
    throw new Error("Annotation screenshot must be a PNG, JPEG or WebP image");
  return { mime, bytes: Buffer.from(match[2], "base64") };
}

export function isTabId(value) {
  return Number.isInteger(value) && value >= 0;
}

export function annotationPrompt(annotation) {
  const page = annotation.page || {};
  const element = annotation.element || {};
  const rect = element.rect || {};
  const isArea = element.tag === "region" || element.tag === "viewport";
  const viewport = annotation.viewport || {};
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
      `Aria label: ${element.ariaLabel || ""}`
    ]),
    `Rect: x=${rect.x ?? ""} y=${rect.y ?? ""} width=${rect.width ?? ""} height=${rect.height ?? ""}`,
    "",
    "Inspect the screenshot and selection metadata, then make the appropriate code change."
  ].join("\n");
}
