function logExtension(message, details) {
  if (details === undefined) {
    console.log(`[OpenCode] ${message}`);
    return;
  }
  console.log(`[OpenCode] ${message}`, details);
}
function warnExtension(message, details) {
  if (details === undefined) {
    console.warn(`[OpenCode] ${message}`);
    return;
  }
  console.warn(`[OpenCode] ${message}`, details);
}

async function getActiveTab() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id)
    throw new Error("No active tab found");
  return tab;
}

var APP_ID = "opencode-chrome-annotation";
var PORT_START = 39240;
var PORT_END = 39260;
var DISCOVERY_TIMEOUT_MS = 200;
var CONNECTION_CHECK_INTERVAL_MS = 1e4;
var CONNECTION_STATUS_TIMEOUT_MS = 1200;

var SIDE_PANEL_SUPPORTED = typeof chrome.sidePanel !== "undefined";
var selectionSessions = new Map();
var selectionCaptureSlots = [];
var BROADCAST_MESSAGE_TYPES = new Set([
  "connect_tab_to_session",
  "disconnect_tab",
  "start_annotation_from_overlay",
  "remove_queued_annotation",
  "clear_queue",
  "send_queued_annotations",
  "close_session",
  "panel_start_annotation",
  "panel_cancel_selection",
  "panel_submit_annotation",
  "panel_reselect_element",
  "selection_pick",
  "selection_cancel",
  "selection_exited"
]);
function broadcastPanelChanged() {
  try {
    const result = chrome.runtime.sendMessage({ type: "panel_state_changed" });
    if (result && typeof result.catch === "function")
      result.catch(() => {});
  } catch {}
}
function normalizeTargetMode(value) {
  return value === "subagent" ? "subagent" : "main";
}
function isAreaTag(tag) {
  return tag === "region" || tag === "viewport";
}
const attachmentKey = (id) => `${id}:attachment`;

function toQueueSummary(entry) {
  const element = entry?.element || null;
  return {
    id: entry?.id,
    comment: entry?.comment,
    targetMode: normalizeTargetMode(entry?.targetMode),
    waitingToSend: entry?.waitingToSend === true,
    hasAttachment: entry?.hasAttachment === true,
    tag: element?.tag,
    selector: element?.selector,
    page: entry?.page ? { url: entry.page.url || "", title: entry.page.title || "" } : null,
    element: element ? {
      selector: element.selector || "",
      domPath: element.domPath || "",
      tag: element.tag || "",
      role: element.role || "",
      text: typeof element.text === "string" ? element.text : "",
      ariaLabel: element.ariaLabel ?? null,
      id: element.id ?? null,
      className: typeof element.className === "string" ? element.className : "",
      rect: element.rect ? {
        x: element.rect.x ?? element.rect.left ?? 0,
        y: element.rect.y ?? element.rect.top ?? 0,
        width: element.rect.width ?? 0,
        height: element.rect.height ?? 0
      } : null
    } : null,
    viewport: entry?.viewport || null,
    hasScreenshot: entry?.hasScreenshot === true || !!(entry?.screenshot && typeof entry.screenshot.dataUrl === "string"),
    createdAt: entry?.createdAt ?? null
  };
}

async function fetchJson(url, options = {}) {
  const {
    method = "GET",
    body,
    timeoutMs,
    throwOnHttp = true
  } = options;
  const controller = Number.isFinite(timeoutMs) ? new AbortController : null;
  const timeout = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
  try {
    const headers = {};
    let payloadBody;
    if (body !== undefined) {
      headers["content-type"] = "application/json";
      payloadBody = JSON.stringify(body);
    }
    const response = await fetch(url, {
      method,
      headers,
      body: payloadBody,
      signal: controller?.signal
    });
    const payload = await response.json().catch(() => null);
    if (throwOnHttp && !response.ok)
      throw new Error(`status ${response.status}`);
    return {
      ok: response.ok,
      status: response.status,
      payload
    };
  } finally {
    if (timeout)
      clearTimeout(timeout);
  }
}
async function discoverInstances() {
  const ports = [];
  for (let portNumber = PORT_START;portNumber <= PORT_END; portNumber++)
    ports.push(portNumber);
  const settled = await Promise.allSettled(ports.map(async (portNumber) => {
    const result = await fetchJson(`http://127.0.0.1:${portNumber}/status`, {
      timeoutMs: DISCOVERY_TIMEOUT_MS
    });
    if (result.payload?.app !== APP_ID)
      throw new Error("not annotation server");
    return { baseUrl: `http://127.0.0.1:${portNumber}`, status: result.payload };
  }));
  return settled.filter((item) => item.status === "fulfilled").map((item) => item.value);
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
async function requestSessionState() {
  const instances = await discoverInstances();
  if (!instances.length) {
    return {
      sessions: [],
      context: { reason: "plugin-not-found", instanceCount: 0 }
    };
  }
  const byId = new Map;
  for (const instance of instances) {
    try {
      const result = await fetchJson(`${instance.baseUrl}/sessions`, { throwOnHttp: false });
      if (!result.ok)
        continue;
      const payload = result.payload;
      const list = Array.isArray(payload?.sessions) ? payload.sessions : [];
      for (const item of list) {
        if (typeof item?.id !== "string" || item.id.startsWith("plugin:"))
          continue;
        const prev = byId.get(item.id);
        const prevUpdated = Number(prev?.updatedAt) || 0;
        const nextUpdated = Number(item?.updatedAt) || 0;
        if (!prev || nextUpdated >= prevUpdated)
          byId.set(item.id, { ...item, baseUrl: instance.baseUrl });
      }
    } catch {}
  }
  const sessions = Array.from(byId.values());
  return {
    sessions,
    context: {
      reason: sessions.length ? undefined : "no-sessions",
      instanceCount: instances.length
    }
  };
}
async function checkServerStatus(baseUrl, timeoutMs) {
  try {
    const result = await fetchJson(`${baseUrl}/status`, {
      timeoutMs,
      throwOnHttp: false
    });
    if (!result.ok)
      return false;
    return result.payload?.app === APP_ID;
  } catch {
    return false;
  }
}

async function injectConnectionOverlay(tabId, openQueue = false) {
  if (SIDE_PANEL_SUPPORTED)
    return;
  const queueEntries = annotationQueues.list(tabId).map((entry) => ({
    id: entry.id,
    comment: entry.comment,
    tag: entry.element?.tag,
    selector: entry.element?.selector
  }));
  const linkedLabel = claimedTabs.get(tabId)?.sessionLabel || "Connected";
  try {
    await chrome.scripting.executeScript({
      target: { tabId },
      world: "ISOLATED",
      files: ["injected/dom.js"]
    });
    await chrome.scripting.executeScript({
      target: { tabId },
      world: "ISOLATED",
      args: [queueEntries, openQueue === true, linkedLabel],
      func: (entries, openPanel, linkedLabelArg) => {
        const h = globalThis.__opc_h;
        const makeDockable = globalThis.__opc_makeDockable;
        if (typeof makeDockable !== "function") {
          throw new Error("OpenCode dock helper is unavailable");
        }
        globalThis.__opc_lastQueueCount = entries.length;
        if (openPanel) {
          globalThis.__opc_queuePanelOpen = true;
        }
        const PANEL_STYLE = {
          panel: [
            "position:fixed",
            "right:12px",
            "z-index:2147483647",
            "width:min(360px,calc(100vw - 24px))",
            "max-height:min(420px,calc(100vh - 96px))",
            "overflow:auto",
            "padding:10px",
            "border-radius:12px",
            "background:rgba(255,255,255,0.97)",
            "color:#111111",
            "border:1px solid rgba(0,0,0,0.12)",
            "box-shadow:0 14px 40px rgba(0,0,0,0.35)",
            "font:12px/1.35 ui-sans-serif,system-ui,sans-serif",
            "pointer-events:auto",
            "backdrop-filter:blur(8px)",
            "user-select:none",
            "-webkit-user-select:none"
          ].join(";"),
          header: "display:flex;align-items:center;justify-content:space-between;gap:8px;margin:2px 2px 8px;",
          title: "font-weight:700;margin:2px 4px 8px;color:#111111;",
          titleHeader: "font-weight:700;color:#111111;",
          close: "display:inline-flex;align-items:center;justify-content:center;border:0;background:transparent;color:#111111;cursor:pointer;font:700 14px/1 ui-sans-serif,system-ui,sans-serif;padding:0 2px;",
          empty: "padding:8px 4px 2px;color:#111111;",
          item: "padding:8px 2px;border-top:1px solid rgba(0,0,0,0.08);",
          itemHeader: "display:flex;align-items:center;justify-content:space-between;gap:8px;",
          itemIndex: "font-weight:600;color:#6b7280;margin-right:6px;",
          itemMeta: "margin-top:2px;color:#6b7280;font-size:11px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;opacity:0.92;",
          itemComment: "margin-top:4px;color:#111111;word-break:break-word;line-height:1.45;",
          itemRemove: "border:0;background:transparent;color:#111111;cursor:pointer;font:700 14px/1 ui-sans-serif,system-ui,sans-serif;padding:0 4px;",
          footer: "display:flex;gap:8px;justify-content:flex-end;margin-top:10px;",
          secondary: "padding:6px 10px;border-radius:999px;border:1px solid rgba(0,0,0,0.12);background:transparent;color:#111111;cursor:pointer;font:600 11px/1 ui-sans-serif,system-ui,sans-serif;",
          primary: "padding:6px 10px;border-radius:999px;border:0;background:#111111;color:#ffffff;cursor:pointer;font:600 11px/1 ui-sans-serif,system-ui,sans-serif;"
        };
        function createCloseIcon() {
          const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
          svg.setAttribute("viewBox", "0 0 12 12");
          svg.setAttribute("width", "12");
          svg.setAttribute("height", "12");
          svg.setAttribute("aria-hidden", "true");
          const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
          path.setAttribute("d", "M2 2 L10 10 M10 2 L2 10");
          path.setAttribute("stroke", "currentColor");
          path.setAttribute("stroke-width", "1.8");
          path.setAttribute("stroke-linecap", "round");
          svg.appendChild(path);
          return svg;
        }
        function sendRuntimeMessage(payload) {
          try {
            chrome.runtime.sendMessage(payload);
          } catch {}
        }
        function buildPanel(dock) {
          const count = entries.length;
          const panel = h("div", { attrs: { id: "__opc_queue_panel" }, style: PANEL_STYLE.panel + (dock === "bottom" ? ";bottom:48px;top:auto" : ";top:48px;bottom:auto") });
          panel.appendChild(h("div", { style: PANEL_STYLE.header }, [
            h("div", { text: `Queued annotations (${count})`, style: PANEL_STYLE.titleHeader }),
            h("button", {
              style: PANEL_STYLE.close,
              attrs: { type: "button", "aria-label": "Close queued annotations" },
              on: {
                click: (event) => {
                  event.preventDefault();
                  event.stopPropagation();
                  globalThis.__opc_queuePanelOpen = false;
                  panel.remove();
                }
              }
            }, [createCloseIcon()])
          ]));
          if (!count) {
            panel.appendChild(h("div", { text: "No queued annotations yet", style: PANEL_STYLE.empty }));
            return panel;
          }
          entries.forEach((entry, index) => {
            const excerpt = typeof entry.comment === "string" && entry.comment.length > 140 ? `${entry.comment.slice(0, 140)}...` : entry.comment || "";
            panel.appendChild(h("div", { style: PANEL_STYLE.item }, [
              h("div", { style: PANEL_STYLE.itemHeader }, [
                h("div", {}, [
                  h("span", { text: `${index + 1}.`, style: PANEL_STYLE.itemIndex }),
                  h("span", { text: `${entry.tag || ""} ${entry.selector || ""}`.trim(), style: PANEL_STYLE.itemMeta })
                ]),
                h("button", {
                  text: "\u00d7",
                  style: PANEL_STYLE.itemRemove,
                  attrs: { type: "button", "aria-label": `Remove queued annotation ${index + 1}` },
                  on: {
                    click: (event) => {
                      event.preventDefault();
                      event.stopPropagation();
                      sendRuntimeMessage({ type: "remove_queued_annotation", id: entry.id });
                    }
                  }
                })
              ]),
              h("div", { text: excerpt, style: PANEL_STYLE.itemComment })
            ]));
          });
          panel.appendChild(h("div", { style: PANEL_STYLE.footer }, [
            h("button", {
              text: "Clear",
              style: PANEL_STYLE.secondary,
              attrs: { type: "button" },
              on: {
                click: (event) => {
                  event.preventDefault();
                  event.stopPropagation();
                  sendRuntimeMessage({ type: "clear_queue" });
                }
              }
            }),
            h("button", {
              text: "Send all to OpenCode",
              style: PANEL_STYLE.primary,
              attrs: { type: "button" },
              on: {
                click: (event) => {
                  event.preventDefault();
                  event.stopPropagation();
                  sendRuntimeMessage({ type: "send_queued_annotations" });
                }
              }
            })
          ]));
          return panel;
        }
        let overlay = document.getElementById("__opc_connection_overlay");
        if (!overlay) {
          overlay = document.createElement("div");
          overlay.id = "__opc_connection_overlay";
          overlay.style.cssText = [
            "position:fixed",
            "left:50%",
            "z-index:2147483647",
            "transform:translateX(-50%)",
            "display:flex",
            "align-items:center",
            "gap:8px",
            "padding:6px 8px 6px 10px",
            "border-radius:999px",
            "background:rgba(255,255,255,0.97)",
            "color:#111111",
            "border:1px solid rgba(0,0,0,0.12)",
            "box-shadow:0 8px 24px rgba(0,0,0,0.22)",
            "font:12px/1.2 ui-sans-serif,system-ui,sans-serif",
            "pointer-events:auto",
            "backdrop-filter:blur(8px)",
            "cursor:grab",
            "user-select:none",
            "-webkit-user-select:none"
          ].join(";");
          const label2 = document.createElement("button");
          label2.type = "button";
          label2.dataset.role = "label";
          label2.title = "Linked OpenCode chat - click to switch";
          label2.style.cssText = [
            "border:0",
            "background:transparent",
            "color:#111111",
            "font:600 12px/1.2 ui-sans-serif,system-ui,sans-serif",
            "cursor:pointer",
            "padding:0",
            "max-width:200px",
            "overflow:hidden",
            "text-overflow:ellipsis",
            "white-space:nowrap",
            "text-align:left"
          ].join(";");
          label2.addEventListener("click", (event) => {
            event.preventDefault();
            event.stopPropagation();
            sendRuntimeMessage({ type: "refresh_sessions" });
          });
          overlay.appendChild(label2);
          const button = document.createElement("button");
          button.type = "button";
          button.textContent = "Annotate";
          button.style.cssText = [
            "border:0",
            "border-radius:999px",
            "padding:4px 8px",
            "background:#111111",
            "color:#ffffff",
            "font:600 11px/1 ui-sans-serif,system-ui,sans-serif",
            "cursor:pointer"
          ].join(";");
          button.addEventListener("click", (event) => {
            event.preventDefault();
            event.stopPropagation();
            sendRuntimeMessage({ type: "start_annotation_from_overlay" });
          });
          overlay.appendChild(button);
          const queueButton = document.createElement("button");
          queueButton.type = "button";
          queueButton.setAttribute("aria-label", "Queued annotations");
          queueButton.style.cssText = [
            "position:relative",
            "border:1px solid rgba(0,0,0,0.12)",
            "border-radius:999px",
            "padding:4px 8px",
            "background:transparent",
            "color:#111111",
            "font:600 11px/1 ui-sans-serif,system-ui,sans-serif",
            "cursor:pointer"
          ].join(";");
          queueButton.textContent = "Queue";
          if (entries.length) {
            const badge = document.createElement("span");
            badge.textContent = String(entries.length);
            badge.style.cssText = [
              "margin-left:5px",
              "padding:1px 5px",
              "border-radius:999px",
              "background:#bbf7d0",
              "color:#111111",
              "font:700 10px/1.4 ui-sans-serif,system-ui,sans-serif",
              "vertical-align:super"
            ].join(";");
            queueButton.appendChild(badge);
          }
          queueButton.addEventListener("click", (event) => {
            event.preventDefault();
            event.stopPropagation();
            globalThis.__opc_queuePanelOpen = !globalThis.__opc_queuePanelOpen;
            document.getElementById("__opc_queue_panel")?.remove();
            if (globalThis.__opc_queuePanelOpen) {
              document.documentElement.appendChild(buildPanel(overlay.dataset.dock));
            }
          });
          overlay.appendChild(queueButton);
          const closeButton = document.createElement("button");
          closeButton.type = "button";
          closeButton.setAttribute("aria-label", "Disconnect tab");
          closeButton.style.cssText = [
            "border:0",
            "padding:0 2px",
            "background:transparent",
            "color:#111111",
            "font:700 14px/1 ui-sans-serif,system-ui,sans-serif",
            "cursor:pointer"
          ].join(";");
          closeButton.appendChild(createCloseIcon());
          closeButton.addEventListener("click", (event) => {
            event.preventDefault();
            event.stopPropagation();
            sendRuntimeMessage({ type: "disconnect_tab" });
          });
          overlay.appendChild(closeButton);
          document.documentElement.appendChild(overlay);
        }
        const dockable = makeDockable(overlay, { blockDragSelector: "button", snapThreshold: 10 });
        dockable.applyDockPosition(overlay.dataset.dock);
        const label = overlay.querySelector("[data-role='label']");
        if (label)
          label.textContent = linkedLabelArg;
        document.getElementById("__opc_queue_panel")?.remove();
        if (globalThis.__opc_queuePanelOpen) {
          document.documentElement.appendChild(buildPanel(overlay.dataset.dock));
        }
      }
    });
  } catch (error) {
    warnExtension("Failed to inject connection overlay", { tabId, error: error instanceof Error ? error.message : String(error) });
  }
}
async function removeConnectionOverlay(tabId) {
  try {
    await chrome.scripting.executeScript({
      target: { tabId },
      world: "ISOLATED",
      func: () => {
        document.getElementById("__opc_connection_overlay")?.remove();
        document.getElementById("__opc_queue_panel")?.remove();
        delete globalThis.__opc_queuePanelOpen;
      }
    });
  } catch {}
}
async function showAnnotationError(tabId, message) {
  await chrome.scripting.executeScript({
    target: { tabId },
    world: "ISOLATED",
    args: [message],
    func: (errorMessage) => {
      const existing = document.getElementById("__opc_annotation_error");
      if (existing)
        existing.remove();
      const panel = document.createElement("div");
      panel.id = "__opc_annotation_error";
      panel.textContent = `OpenCode annotation failed: ${errorMessage}`;
      panel.style.cssText = [
        "position:fixed",
        "right:16px",
        "bottom:16px",
        "z-index:2147483647",
        "max-width:360px",
        "padding:12px 14px",
        "border-radius:10px",
        "background:#ffe4e6",
        "color:#111111",
        "border:1px solid rgba(0,0,0,0.10)",
        "box-shadow:0 10px 30px rgba(0,0,0,0.35)",
        "font:13px/1.4 ui-sans-serif,system-ui,sans-serif",
        "transform:translateX(calc(100% + 40px))",
        "opacity:0",
        "transition:transform 180ms cubic-bezier(.2,.8,.2,1), opacity 160ms ease"
      ].join(";");
      document.documentElement.appendChild(panel);
      requestAnimationFrame(() => {
        panel.style.transform = "translateX(0)";
        panel.style.opacity = "1";
      });
      setTimeout(() => {
        panel.style.transform = "translateX(calc(100% + 40px))";
        panel.style.opacity = "0";
        setTimeout(() => panel.remove(), 220);
      }, 7000);
    }
  });
}
async function showSendToast(tabId, message) {
  await chrome.scripting.executeScript({
    target: { tabId },
    world: "ISOLATED",
    args: [message],
    func: (successMessage) => {
      const existing = document.getElementById("__opc_annotation_sent");
      if (existing)
        existing.remove();
      const panel = document.createElement("div");
      panel.id = "__opc_annotation_sent";
      panel.textContent = successMessage;
      panel.style.cssText = [
        "position:fixed",
        "right:16px",
        "bottom:16px",
        "z-index:2147483647",
        "max-width:360px",
        "padding:12px 14px",
        "border-radius:10px",
        "background:#d1fae5",
        "color:#111111",
        "border:1px solid rgba(0,0,0,0.10)",
        "box-shadow:0 10px 30px rgba(0,0,0,0.35)",
        "font:13px/1.4 ui-sans-serif,system-ui,sans-serif",
        "transform:translateX(calc(100% + 40px))",
        "opacity:0",
        "transition:transform 180ms cubic-bezier(.2,.8,.2,1), opacity 160ms ease"
      ].join(";");
      document.documentElement.appendChild(panel);
      requestAnimationFrame(() => {
        panel.style.transform = "translateX(0)";
        panel.style.opacity = "1";
      });
      setTimeout(() => {
        panel.style.transform = "translateX(calc(100% + 40px))";
        panel.style.opacity = "0";
        setTimeout(() => panel.remove(), 220);
      }, 3500);
    }
  });
}

function sessionPickerScript(items, context, currentSessionId) {
  const h = globalThis.__opc_h;
  const makeDockable = globalThis.__opc_makeDockable;
  if (typeof h !== "function" || typeof makeDockable !== "function") {
    throw new Error("OpenCode UI helpers are unavailable");
  }
  if (typeof globalThis.__opc_cleanupSessionPicker === "function") {
    globalThis.__opc_cleanupSessionPicker();
  }
  const STYLE = {
    collapsed: [
      "position:fixed",
      "left:50%",
      "z-index:2147483647",
      "transform:translateX(-50%)",
      "display:flex",
      "align-items:center",
      "gap:8px",
      "padding:6px 8px 6px 10px",
      "border-radius:999px",
      "background:rgba(255,255,255,0.97)",
      "color:#111111",
      "border:1px solid rgba(0,0,0,0.12)",
      "box-shadow:0 8px 24px rgba(0,0,0,0.22)",
      "font:12px/1.2 ui-sans-serif,system-ui,sans-serif",
      "pointer-events:auto",
      "backdrop-filter:blur(8px)",
      "cursor:grab",
      "user-select:none",
      "-webkit-user-select:none"
    ].join(";"),
    expanded: [
      "position:fixed",
      "left:50%",
      "z-index:2147483647",
      "transform:translateX(-50%)",
      "display:flex",
      "flex-direction:column",
      "max-height:min(560px,calc(100vh - 64px))",
      "width:min(420px,calc(100vw - 20px))",
      "padding:10px",
      "border-radius:14px",
      "background:rgba(255,255,255,0.97)",
      "color:#111111",
      "border:1px solid rgba(0,0,0,0.12)",
      "box-shadow:0 14px 40px rgba(0,0,0,0.35)",
      "font:12px/1.35 ui-sans-serif,system-ui,sans-serif",
      "pointer-events:auto",
      "backdrop-filter:blur(8px)",
      "cursor:grab",
      "user-select:none",
      "-webkit-user-select:none"
    ].join(";"),
    row: "display:flex;align-items:center;gap:8px;",
    label: "font-weight:600;",
    annotate: "border:0;border-radius:999px;padding:4px 8px;background:#111111;color:#ffffff;font:600 11px/1 ui-sans-serif,system-ui,sans-serif;cursor:pointer;",
    title: "font-weight:700;margin:2px 4px 8px;color:#111111;",
    header: "display:flex;align-items:center;justify-content:space-between;gap:8px;margin:2px 2px 8px;",
    empty: "padding:8px 4px 2px;color:#111111;",
    emptyTitle: "font-weight:700;margin-bottom:6px;",
    emptyText: "margin:0 0 8px;color:#6b7280;line-height:1.45;",
    emptyList: "margin:0;padding-left:18px;color:#6b7280;line-height:1.5;",
    retry: "margin-top:10px;border:0;border-radius:999px;padding:6px 10px;background:#111111;color:#ffffff;font:600 11px/1 ui-sans-serif,system-ui,sans-serif;cursor:pointer;",
    itemButton: [
      "display:block",
      "width:100%",
      "text-align:left",
      "padding:7px 2px 7px 4px",
      "margin:0",
      "border:0",
      "border-radius:0",
      "border-bottom:1px solid rgba(0,0,0,0.08)",
      "background:transparent",
      "color:#111111",
      "cursor:pointer"
    ].join(";"),
    itemButtonFocused: [
      "background:#f3f4f6"
    ].join(";"),
    name: "font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;",
    groupHeader: "display:flex;align-items:baseline;gap:6px;margin:10px 2px 2px;padding-top:6px;border-top:1px solid rgba(0,0,0,0.08);overflow:hidden;",
    groupName: "font-weight:700;color:#111111;font-size:11px;flex:none;max-width:45%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;",
    groupPath: "color:#6b7280;font-size:10px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;",
    meta: "margin-top:2px;color:#6b7280;font-size:11px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;opacity:0.92;",
    chipsRow: "display:flex;flex-wrap:wrap;align-items:center;gap:6px;margin:0 2px 8px;flex:none;",
    chip: "padding:4px 10px;border-radius:999px;border:1px solid rgba(0,0,0,0.12);background:transparent;color:#111111;cursor:pointer;font:600 11px/1 ui-sans-serif,system-ui,sans-serif;white-space:nowrap;max-width:150px;overflow:hidden;text-overflow:ellipsis;",
    chipActive: "background:#111111;color:#ffffff;border-color:#111111;",
    list: "flex:1 1 auto;min-height:0;overflow-y:auto;overflow-x:hidden;margin:0 2px;",
    close: "display:inline-flex;align-items:center;justify-content:center;border:0;background:transparent;color:#111111;cursor:pointer;font:700 14px/1 ui-sans-serif,system-ui,sans-serif;padding:0 2px;"
  };
  function ensureOverlay() {
    let overlay2 = document.getElementById("__opc_connection_overlay");
    const existed2 = !!overlay2;
    if (!overlay2) {
      overlay2 = h("div", { attrs: { id: "__opc_connection_overlay" } });
      document.documentElement.appendChild(overlay2);
    }
    return { overlay: overlay2, existed: existed2 };
  }
  function renderCollapsed(overlay2, labelText) {
    overlay2.innerHTML = "";
    overlay2.style.cssText = STYLE.collapsed;
    const dockable2 = makeDockable(overlay2, { blockDragSelector: "button", snapThreshold: 10 });
    dockable2.applyDockPosition(overlay2.dataset.dock);
    const label = h("span", {
      text: labelText,
      style: STYLE.label,
      attrs: { "data-role": "label" }
    });
    const annotate = h("button", {
      text: "Annotate",
      style: STYLE.annotate,
      attrs: { type: "button" },
      on: {
        click: (event) => {
          event.preventDefault();
          event.stopPropagation();
          try {
            chrome.runtime.sendMessage({ type: "start_annotation_from_overlay" });
          } catch {}
        }
      }
    });
    overlay2.appendChild(h("div", { style: STYLE.row, attrs: { "data-role": "row" } }, [label, annotate]));
    const queueCount = Number(globalThis.__opc_lastQueueCount) || 0;
    if (queueCount > 0) {
      const queueButton = h("button", {
        text: `Queue (${queueCount})`,
        style: "margin-left:8px;border:1px solid rgba(0,0,0,0.12);border-radius:999px;padding:4px 8px;background:transparent;color:#111111;font:600 11px/1 ui-sans-serif,system-ui,sans-serif;cursor:pointer;",
        attrs: { type: "button", "aria-label": "Queued annotations" },
        on: {
          click: (event) => {
            event.preventDefault();
            event.stopPropagation();
            try {
              chrome.runtime.sendMessage({ type: "show_annotation_queue" });
            } catch {}
          }
        }
      });
      const row = overlay2.querySelector("[data-role='row']");
      if (row)
        row.appendChild(queueButton);
      else
        overlay2.appendChild(queueButton);
    }
  }
  function sessionButton(onSelect, item) {
    const isLinked = Boolean(currentSessionId) && item.id === currentSessionId;
    return h("button", {
      style: STYLE.itemButton,
      attrs: { type: "button", "data-role": "session-item", "data-session-id": item.id },
      on: {
        click: () => {
          try {
            chrome.runtime.sendMessage({ type: "connect_tab_to_session", session: item });
          } catch {}
          onSelect();
        }
      }
    }, [
      h("div", { style: "display:flex;align-items:center;gap:6px;" }, [
        h("span", { text: item.title || item.id, style: STYLE.name }),
        isLinked ? h("span", {
          text: "Linked",
          style: "flex:none;padding:1px 6px;border-radius:999px;background:#bfdbfe;color:#111111;font:700 10px/1.4 ui-sans-serif,system-ui,sans-serif;"
        }) : null
      ]),
      h("div", {
        text: item.directory || item.id,
        style: STYLE.meta
      })
    ]);
  }
  function emptyStateContent() {
    if (context.reason === "no-sessions") {
      return {
        title: "No OpenCode session available",
        text: "The local plugin responded, but it did not report an active OpenCode session for this project.",
        steps: [
          "Open OpenCode in the project you want to edit",
          "Make sure the annotation plugin is enabled in that OpenCode config",
          "Restart OpenCode if you just changed the config"
        ]
      };
    }
    return {
      title: "OpenCode plugin not found",
      text: "The extension could not find a local OpenCode annotation server on ports 39240-39260.",
      steps: [
        "Install npm package: opencode-chrome-annotation",
        "Add it to your OpenCode config",
        "Restart OpenCode in your project"
      ]
    };
  }
  function renderEmptyState() {
    const content = emptyStateContent();
    return h("div", { style: STYLE.empty }, [
      h("div", { text: content.title, style: STYLE.emptyTitle }),
      h("p", {
        text: content.text,
        style: STYLE.emptyText
      }),
      h("ol", { style: STYLE.emptyList }, content.steps.map((step) => h("li", { text: step }))),
      h("button", {
        text: "Try again",
        style: STYLE.retry,
        attrs: { type: "button" },
        on: {
          click: () => {
            try {
              chrome.runtime.sendMessage({ type: "refresh_sessions" });
            } catch {}
          }
        }
      })
    ]);
  }
  function createCloseIcon() {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 12 12");
    svg.setAttribute("width", "12");
    svg.setAttribute("height", "12");
    svg.setAttribute("aria-hidden", "true");
    const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    path.setAttribute("d", "M2 2 L10 10 M10 2 L2 10");
    path.setAttribute("stroke", "currentColor");
    path.setAttribute("stroke-width", "1.8");
    path.setAttribute("stroke-linecap", "round");
    svg.appendChild(path);
    return svg;
  }
  function createRefreshIcon() {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 12 12");
    svg.setAttribute("width", "12");
    svg.setAttribute("height", "12");
    svg.setAttribute("aria-hidden", "true");
    const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    path.setAttribute("d", "M10 6a4 4 0 1 1-1.17-2.83M10 1.5V3.5H8");
    path.setAttribute("stroke", "currentColor");
    path.setAttribute("stroke-width", "1.4");
    path.setAttribute("stroke-linecap", "round");
    path.setAttribute("stroke-linejoin", "round");
    path.setAttribute("fill", "none");
    svg.appendChild(path);
    return svg;
  }
  const { overlay, existed } = ensureOverlay();
  const dockable = makeDockable(overlay, { blockDragSelector: "button", snapThreshold: 10 });
  const priorLabel = overlay.querySelector("[data-role='label']")?.textContent || "Connected";
  overlay.style.cssText = STYLE.expanded;
  dockable.applyDockPosition(overlay.dataset.dock);
  overlay.innerHTML = "";
  const close = () => {
    cleanupKeyboard();
    if (!existed) {
      overlay.remove();
      return;
    }
    renderCollapsed(overlay, priorLabel);
  };
  overlay.appendChild(h("div", { style: STYLE.header }, [
    h("div", { text: "Connect this tab to OpenCode", style: STYLE.title }),
    h("div", { style: "display:flex;align-items:center;gap:2px;" }, [
      h("button", {
        style: STYLE.close,
        attrs: { type: "button", "aria-label": "Refresh chat list" },
        on: {
          click: (event) => {
            event.preventDefault();
            event.stopPropagation();
            try {
              chrome.runtime.sendMessage({ type: "refresh_sessions" });
            } catch {}
          }
        }
      }, [createRefreshIcon()]),
      h("button", {
        style: STYLE.close,
        attrs: { type: "button", "aria-label": "Close session picker" },
        on: { click: close }
      }, [createCloseIcon()])
    ])
  ]));
  let sessionButtons = [];
  let focusedIndex = -1;
  function setFocusedIndex(nextIndex, scroll = true) {
    if (!sessionButtons.length) {
      focusedIndex = -1;
      return;
    }
    const count = sessionButtons.length;
    focusedIndex = (nextIndex % count + count) % count;
    sessionButtons.forEach((button, index) => {
      button.style.cssText = STYLE.itemButton + (index === focusedIndex ? `;${STYLE.itemButtonFocused}` : "");
    });
    sessionButtons[focusedIndex].focus({ preventScroll: true });
    if (scroll)
      sessionButtons[focusedIndex].scrollIntoView({ block: "nearest" });
  }
  if (items.length) {
    const groups = [];
    const byDirectory = new Map();
    for (const item of items) {
      const dir = item.directory || "";
      let group = byDirectory.get(dir);
      if (!group) {
        group = { directory: dir, items: [] };
        byDirectory.set(dir, group);
        groups.push(group);
      }
      group.items.push(item);
    }
    function projectNameFor(directory) {
      const segments = directory.split("/").filter(Boolean);
      return segments.length ? segments[segments.length - 1] : directory || "Unknown project";
    }
    let activeProject = "";
    if (groups.length > 1) {
      const chipsRow = h("div", { style: STYLE.chipsRow });
      const chipDefs = [{ label: `All (${items.length})`, value: "" }].concat(groups.map((group) => ({
        label: `${projectNameFor(group.directory)} (${group.items.length})`,
        value: group.directory
      })));
      function syncChips() {
        for (const chipEl of chipsRow.querySelectorAll("[data-role='project-chip']")) {
          const isActive = (chipEl.getAttribute("data-value") || "") === activeProject;
          chipEl.style.cssText = STYLE.chip + (isActive ? `;${STYLE.chipActive}` : "");
          chipEl.setAttribute("aria-pressed", isActive ? "true" : "false");
        }
      }
      for (const def of chipDefs) {
        chipsRow.appendChild(h("button", {
          text: def.label,
          style: STYLE.chip,
          attrs: { type: "button", "data-role": "project-chip", "data-value": def.value },
          on: {
            click: (event) => {
              event.preventDefault();
              event.stopPropagation();
              activeProject = def.value;
              syncChips();
              renderList();
            }
          }
        }));
      }
      syncChips();
      overlay.appendChild(chipsRow);
    }
    const listContainer = h("div", { style: STYLE.list, attrs: { "data-role": "session-list" } });
    overlay.appendChild(listContainer);
    function appendSessionButtons() {
      const visibleGroups = activeProject ? groups.filter((group) => group.directory === activeProject) : groups;
      for (const group of visibleGroups) {
        if (!activeProject && visibleGroups.length > 1) {
          listContainer.appendChild(h("div", { style: STYLE.groupHeader }, [
            h("span", { text: projectNameFor(group.directory), style: STYLE.groupName }),
            h("span", { text: group.directory, style: STYLE.groupPath })
          ]));
        }
        for (const item of group.items) {
          listContainer.appendChild(sessionButton(close, item));
        }
      }
    }
    function renderList() {
      listContainer.innerHTML = "";
      appendSessionButtons();
      sessionButtons = Array.from(listContainer.querySelectorAll("[data-role='session-item']"));
      const linkedIndex = currentSessionId ? sessionButtons.findIndex((button) => button.dataset.sessionId === currentSessionId) : -1;
      listContainer.scrollTop = 0;
      setFocusedIndex(linkedIndex >= 0 ? linkedIndex : 0, false);
    }
    renderList();
  } else {
    overlay.appendChild(renderEmptyState());
  }
  function onKeyDown(event) {
    if (!overlay.isConnected)
      return;
    if (event.key === "Escape") {
      event.preventDefault();
      close();
      return;
    }
    if (!sessionButtons.length)
      return;
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setFocusedIndex(focusedIndex + 1);
      return;
    }
    if (event.key === "ArrowUp") {
      event.preventDefault();
      setFocusedIndex(focusedIndex - 1);
      return;
    }
    if (event.key === "Enter") {
      event.preventDefault();
      if (focusedIndex >= 0)
        sessionButtons[focusedIndex].click();
    }
  }
  function cleanupKeyboard() {
    document.removeEventListener("keydown", onKeyDown, true);
    if (globalThis.__opc_cleanupSessionPicker === cleanupKeyboard) {
      delete globalThis.__opc_cleanupSessionPicker;
    }
  }
  document.addEventListener("keydown", onKeyDown, true);
  globalThis.__opc_cleanupSessionPicker = cleanupKeyboard;
  if (focusedIndex >= 0)
    setFocusedIndex(focusedIndex, false);
}
async function showSessionPicker(tabId, sessions, context = { instanceCount: sessions.length ? 1 : 0 }, currentSessionId = null) {
  if (SIDE_PANEL_SUPPORTED)
    return;
  await chrome.scripting.executeScript({
    target: { tabId },
    world: "ISOLATED",
    files: ["injected/dom.js"]
  });
  await chrome.scripting.executeScript({
    target: { tabId },
    world: "ISOLATED",
    args: [sessions.slice(0, 24), context, currentSessionId],
    func: sessionPickerScript
  });
}

function annotationPickerScript() {
  const h = globalThis.__opc_h;
  if (typeof h !== "function") {
    throw new Error("OpenCode UI helper is unavailable");
  }
  const STYLE = {
    root: "position:fixed;inset:0;z-index:2147483647;pointer-events:none;",
    box: "position:fixed;border:2px solid rgba(165,180,252,0.95);background:rgba(165,180,252,0.18);box-shadow:0 0 0 1px rgba(0,0,0,0.12);pointer-events:none;",
    panel: "position:fixed;right:16px;bottom:16px;width:320px;padding:12px;background:rgba(255,255,255,0.97);color:#111111;border:1px solid rgba(0,0,0,0.12);border-radius:12px;box-shadow:0 10px 30px rgba(0,0,0,0.35);font:12px/1.4 ui-sans-serif,system-ui,sans-serif;pointer-events:auto;display:none;backdrop-filter:blur(8px);",
    title: "font-weight:600;margin-bottom:8px;",
    targetInfo: "margin-bottom:8px;color:#6b7280;word-break:break-word;",
    textarea: "width:100%;min-height:96px;resize:vertical;border-radius:10px;border:1px solid rgba(0,0,0,0.12);background:#ffffff;color:#111111;padding:10px;box-sizing:border-box;",
    actions: "display:flex;gap:8px;justify-content:flex-end;margin-top:10px;",
    cancel: "padding:8px 10px;border-radius:999px;border:1px solid rgba(0,0,0,0.12);background:transparent;color:#111111;cursor:pointer;",
    submit: "padding:8px 12px;border-radius:999px;border:0;background:#111111;color:#ffffff;font-weight:600;cursor:pointer;",
    finish: "padding:8px 12px;border-radius:999px;border:1px solid rgba(0,0,0,0.12);background:#e9e4ff;color:#111111;font-weight:600;cursor:pointer;"
  };
  const ROLE_BY_TAG = {
    A: "link",
    BUTTON: "button",
    INPUT: "textbox",
    SELECT: "combobox",
    TEXTAREA: "textbox"
  };
  function removeExistingRoot() {
    document.getElementById("__opc_annotation_root")?.remove();
  }
  function cssEscape(value) {
    if (window.CSS && typeof window.CSS.escape === "function")
      return window.CSS.escape(value);
    return String(value).replace(/[^a-zA-Z0-9_-]/g, "\\$&");
  }
  function inferRole(el) {
    return el.getAttribute("role") || ROLE_BY_TAG[el.tagName] || "";
  }
  function buildSelector(el) {
    if (!el || el.nodeType !== Node.ELEMENT_NODE)
      return "";
    if (el.id)
      return `#${cssEscape(el.id)}`;
    const parts = [];
    let current = el;
    while (current && current.nodeType === Node.ELEMENT_NODE && parts.length < 5) {
      let part = current.tagName.toLowerCase();
      if (current.classList && current.classList.length) {
        part += "." + Array.from(current.classList).slice(0, 2).map(cssEscape).join(".");
      }
      const parent = current.parentElement;
      if (parent) {
        const currentTag = current.tagName;
        const siblings = Array.from(parent.children).filter((child) => child.tagName === currentTag);
        if (siblings.length > 1) {
          part += `:nth-of-type(${siblings.indexOf(current) + 1})`;
        }
      }
      parts.unshift(part);
      if (current.parentElement?.id) {
        parts.unshift(`#${cssEscape(current.parentElement.id)}`);
        break;
      }
      current = current.parentElement;
    }
    return parts.join(" > ");
  }
  function describeElement(el) {
    const rect = el.getBoundingClientRect();
    return {
      selector: buildSelector(el),
      tag: el.tagName.toLowerCase(),
      role: inferRole(el),
      text: (el.innerText || el.textContent || "").trim().replace(/\s+/g, " ").slice(0, 500),
      ariaLabel: el.getAttribute("aria-label"),
      id: el.id || null,
      className: typeof el.className === "string" ? el.className : "",
      rect: {
        x: Math.round(rect.left),
        y: Math.round(rect.top),
        width: Math.round(rect.width),
        height: Math.round(rect.height)
      }
    };
  }
  function growSelection(node, stack) {
    if (!node || node.nodeType !== Node.ELEMENT_NODE)
      return null;
    const parent = node.parentElement;
    if (!parent || parent === node.ownerDocument?.documentElement)
      return null;
    stack.push(node);
    return parent;
  }
  function shrinkSelection(stack) {
    return stack.length ? stack.pop() : null;
  }
  function describeViewport() {
    return {
      width: window.innerWidth,
      height: window.innerHeight,
      devicePixelRatio: window.devicePixelRatio || 1
    };
  }
  function createUI() {
    const root = h("div", { style: STYLE.root, attrs: { id: "__opc_annotation_root" } });
    root.id = "__opc_annotation_root";
    const box = h("div", { style: STYLE.box });
    const targetInfo = h("div", { style: STYLE.targetInfo });
    const textarea = h("textarea", { style: STYLE.textarea });
    textarea.placeholder = "What should OpenCode change here?";
    const cancelButton = h("button", {
      text: "Cancel",
      style: STYLE.cancel,
      attrs: { type: "button" }
    });
    const queueButton = h("button", {
      text: "Add to queue",
      style: STYLE.submit,
      attrs: { type: "button" }
    });
    const finishButton = h("button", {
      text: "Add & finish",
      style: STYLE.finish,
      attrs: { type: "button" }
    });
    const panel = h("div", { style: STYLE.panel }, [
      h("div", { text: "Annotate selection", style: STYLE.title }),
      targetInfo,
      textarea,
      h("div", { style: STYLE.actions }, [cancelButton, queueButton, finishButton])
    ]);
    root.appendChild(box);
    root.appendChild(panel);
    document.documentElement.appendChild(root);
    return { root, box, panel, targetInfo, textarea, cancelButton, queueButton, finishButton };
  }
  function updateHighlight(box, el) {
    if (!el) {
      box.style.display = "none";
      return;
    }
    const rect = el.getBoundingClientRect();
    box.style.display = "block";
    box.style.top = `${rect.top}px`;
    box.style.left = `${rect.left}px`;
    box.style.width = `${rect.width}px`;
    box.style.height = `${rect.height}px`;
  }
  return new Promise((resolve) => {
    removeExistingRoot();
    const ui = createUI();
    const state = {
      selected: null,
      stack: [],
      locked: false,
      finished: false
    };
    function removeListeners() {
      document.removeEventListener("mousemove", onMouseMove, true);
      document.removeEventListener("click", onClick, true);
      document.removeEventListener("keydown", onKeyDown, true);
    }
    function finish(resultPayload) {
      if (state.finished)
        return;
      state.finished = true;
      removeListeners();
      ui.root.remove();
      resolve(resultPayload);
    }
    function finishWithQueuedAnimation(resultPayload) {
      if (state.finished)
        return;
      state.finished = true;
      removeListeners();
      ui.queueButton.disabled = true;
      ui.finishButton.disabled = true;
      ui.cancelButton.disabled = true;
      ui.textarea.disabled = true;
      ui.queueButton.textContent = "Queued";
      ui.panel.style.transition = "transform 220ms cubic-bezier(.2,.8,.2,1), opacity 180ms ease";
      ui.box.style.transition = "opacity 160ms ease";
      requestAnimationFrame(() => {
        ui.panel.style.transform = "translateX(calc(100% + 40px))";
        ui.panel.style.opacity = "0";
        ui.box.style.opacity = "0";
      });
      setTimeout(() => {
        ui.root.remove();
        resolve(resultPayload);
      }, 240);
    }
    function submitAnnotation(finishMode) {
      if (!state.selected) {
        finish({ cancelled: true });
        return;
      }
      finishWithQueuedAnimation({
        cancelled: false,
        finish: finishMode === true,
        comment: ui.textarea.value.trim(),
        element: describeElement(state.selected),
        viewport: describeViewport()
      });
    }
    function onMouseMove(event) {
      if (state.locked)
        return;
      const el = document.elementFromPoint(event.clientX, event.clientY);
      if (!el || ui.root.contains(el))
        return;
      state.selected = el;
      updateHighlight(ui.box, el);
    }
    function onClick(event) {
      if (event.target instanceof Node && ui.panel.contains(event.target))
        return;
      if (state.locked)
        return;
      const el = document.elementFromPoint(event.clientX, event.clientY);
      if (!el || ui.root.contains(el))
        return;
      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation();
      state.locked = true;
      state.selected = el;
      applySelection();
      ui.panel.style.display = "block";
      ui.textarea.focus();
    }
    function applySelection() {
      updateHighlight(ui.box, state.selected);
      ui.targetInfo.textContent = `${state.selected.tagName.toLowerCase()} ${buildSelector(state.selected)}`.trim();
    }
    function onKeyDown(event) {
      if (event.key === "Escape") {
        event.preventDefault();
        finish({ cancelled: true });
        return;
      }
      if (state.locked && (event.key === "ArrowUp" || event.key === "ArrowDown")
        && (event.altKey || event.target !== ui.textarea)
        && !event.ctrlKey
        && !event.metaKey) {
        event.preventDefault();
        event.stopPropagation();
        const next = event.key === "ArrowUp"
          ? growSelection(state.selected, state.stack)
          : shrinkSelection(state.stack);
        if (next) {
          state.selected = next;
          applySelection();
        }
      }
      if (state.locked && event.key === "Enter" && !event.shiftKey) {
        event.preventDefault();
        event.stopPropagation();
        submitAnnotation(false);
      }
    }
    ui.cancelButton.addEventListener("click", () => finish({ cancelled: true }));
    ui.queueButton.addEventListener("click", () => submitAnnotation(false));
    ui.finishButton.addEventListener("click", () => submitAnnotation(true));
    document.addEventListener("mousemove", onMouseMove, true);
    document.addEventListener("click", onClick, true);
    document.addEventListener("keydown", onKeyDown, true);
  });
}
async function runAnnotationPicker(tabId) {
  logExtension("Starting annotation picker", { tabId });
  await chrome.scripting.executeScript({
    target: { tabId },
    world: "ISOLATED",
    files: ["injected/dom.js"]
  });
  const result = await chrome.scripting.executeScript({
    target: { tabId },
    world: "ISOLATED",
    func: annotationPickerScript
  });
  const picked = result[0]?.result || null;
  if (!picked) {
    warnExtension("Annotation picker returned no result", { tabId });
    return null;
  }
  if (picked.cancelled === true) {
    logExtension("Annotation picker cancelled", { tabId });
  } else {
    logExtension("Annotation picker selected element", {
      tabId,
      selector: picked.element?.selector,
      tag: picked.element?.tag,
      commentLength: typeof picked.comment === "string" ? picked.comment.length : 0
    });
  }
  return picked;
}

async function sendSelectionMessage(tabId, command) {
  try {
    return await chrome.tabs.sendMessage(tabId, { type: command });
  } catch {
    return null;
  }
}
async function sendSelectionCommand(tabId, command) {
  const response = await sendSelectionMessage(tabId, command);
  return response?.ok === true;
}
async function exitSelectionSession(tabId) {
  selectionSessions.delete(tabId);
  await sendSelectionCommand(tabId, "opc_selection_exit");
}
async function startSelectionSession(tabId) {
  const tab = await chrome.tabs.get(tabId);
  if (!tab?.id)
    throw new Error("No active tab found");
  const claim = claimedTabs.get(tabId);
  if (!claim?.baseUrl || !claim?.sessionId)
    throw new Error("Tab is not connected to an OpenCode instance");
  try {
    await postJson(claim.baseUrl, "/claim", claimRequestBody(tabId, claim.sessionId, claim));
  } catch (error) {
    warnExtension("Failed to refresh upstream tab claim before annotating", {
      tabId,
      sessionId: claim.sessionId,
      error: error instanceof Error ? error.message : String(error)
    });
  }
  if (claimedTabs.get(tabId) !== claim)
    throw new Error("The connected chat changed. Start annotation again.");
  await enterSelectionMode(tabId);
}
async function enterSelectionMode(tabId) {
  const previous = selectionSessions.get(tabId);
  if (previous?.saving)
    throw new Error("An annotation is being added.");
  const session = { phase: "hover" };
  selectionSessions.set(tabId, session);
  try {
    await sendSelectionCommand(tabId, "opc_selection_exit");
    const response = await fetch(chrome.runtime.getURL("vendor/astryx/theme.css"));
    if (!response.ok)
      throw new Error("Could not load the annotation theme.");
    const theme = await response.text();
    if (selectionSessions.get(tabId) !== session)
      return;
    await chrome.scripting.executeScript({
      target: { tabId },
      files: ["injected/selection.js"]
    });
    await chrome.scripting.executeScript({
      target: { tabId },
      func: (css) => globalThis.__opc_selection?.mount(css),
      args: [theme]
    });
  } catch (error) {
    if (selectionSessions.get(tabId) === session)
      selectionSessions.delete(tabId);
    throw error;
  }
}
async function captureSelection(tabId, session) {
  const now = Date.now();
  const earliest = selectionCaptureSlots.length === 2 ? selectionCaptureSlots.shift() + 1100 : now;
  const slot = Math.max(now, earliest, selectionCaptureSlots.at(-1) ?? now);
  selectionCaptureSlots.push(slot);
  if (slot > now)
    await new Promise((resolve) => setTimeout(resolve, slot - now));
  const tab = await chrome.tabs.get(tabId);
  if (!tab.active || tab.url !== session.page.url || selectionSessions.get(tabId) !== session)
    throw new Error("Return to the selected page to capture it.");
  const shot = await captureWithoutHighlight(tabId, tab.windowId, session);
  const current = await chrome.tabs.get(tabId);
  if (!current.active || current.url !== tab.url || selectionSessions.get(tabId) !== session)
    throw new Error("The page changed during capture. Select the target again.");
  if (session.element.tag === "viewport")
    return shot;
  const padding = session.element.tag === "region" ? 0 : 12;
  const cropped = await cropScreenshot(tabId, shot, session.element.rect, session.viewport, padding);
  if (!cropped && session.element.tag === "region")
    throw new Error("Could not crop the area. Pick it again.");
  return cropped || shot;
}
async function recropQueueElement(tab, message) {
  if (typeof message.id !== "string" || !message.id)
    throw new Error("id is required");
  if (message.direction !== "grow" && message.direction !== "shrink")
    throw new Error("direction must be grow or shrink");
  const scope = queueScopeForTab(tab?.id);
  if (!scope)
    throw new Error("Tab is not connected to an OpenCode instance");
  const entry = annotationQueues.list(scope).find((item) => item.id === message.id);
  if (!entry)
    throw new Error("This annotation is no longer in the queue.");
  if (!entry.element || isAreaTag(entry.element.tag) || !entry.hasScreenshot)
    throw new Error("Only element picks can be re-cropped.");
  if (!samePageOrigin(entry.page?.url, tab.url))
    throw new Error("The page has changed since the annotation was added.");
  const previousStack = Array.isArray(entry.elementStack) ? entry.elementStack : [];
  let info;
  let nextStack;
  if (message.direction === "shrink") {
    const stack = previousStack.slice();
    info = stack.pop();
    if (!info || typeof info !== "object")
      throw new Error("Nothing earlier to shrink back to.");
    nextStack = stack;
  } else {
    const results = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      world: "ISOLATED",
      func: describeGrownParentElement,
      args: [entry.element.selector]
    });
    const payload = results?.[0]?.result;
    if (!payload?.found) {
      if (payload?.boundary)
        return { ok: true, moved: false };
      throw new Error("Original element is gone from the page");
    }
    info = payload.element;
    nextStack = [...previousStack, entry.element];
  }
  const shot = await captureVisibleTabWithTimeout(tab.windowId);
  const dataUrl = await cropScreenshot(tab.id, shot, info.rect, entry.viewport) || shot;
  const current = await chrome.tabs.get(tab.id);
  if (!current?.active || !samePageOrigin(entry.page?.url, current.url))
    throw new Error("The page has changed since the annotation was added.");
  await doneReplayStore.saveQueued(scope, entry.id, dataUrl);
  const saved = await annotationQueues.replaceElement(scope, entry.id, { element: info, elementStack: nextStack });
  if (!saved)
    throw new Error("This annotation is no longer in the queue.");
  return { ok: true, moved: true, element: info, previewUrl: dataUrl };
}
async function submitPanelAnnotation(tabId, message) {
  const session = selectionSessions.get(tabId);
  if (session?.phase !== "locked" || !session.element)
    throw new Error("Select an element or area first.");
  if (session.saving)
    throw new Error("An annotation is being added.");
  const scope = queueScopeForTab(tabId);
  if (!scope || scope !== session.scope)
    throw new Error("The connected chat changed. Start annotation again.");
  const comment = typeof message.comment === "string" ? message.comment.trim() : "";
  const attachment = message.attachment ?? null;
  const validImage = (dataUrl) => typeof dataUrl === "string" &&
    dataUrl.length <= Math.ceil(2 * 1024 * 1024 / 3) * 4 + 32 &&
    /^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(dataUrl);
  if (attachment !== null && !validImage(attachment) &&
    (!Array.isArray(attachment) || attachment.length < 1 || attachment.length > 3 ||
      !attachment.every((image) => Number.isSafeInteger(image?.number) && image.number > 0 && validImage(image.dataUrl)) ||
      new Set(attachment.map((image) => image.number)).size !== attachment.length))
    throw new Error("Paste up to 3 PNG, JPEG, or WebP images up to 2 MB each.");
  session.saving = true;
  try {
    await session.capture;
    const dataUrl = session.previewUrl || await captureSelection(tabId, session);
    if (selectionSessions.get(tabId) !== session || queueScopeForTab(tabId) !== scope)
      throw new Error("The selection changed. Start annotation again.");
    session.previewUrl = dataUrl;
    try {
      await annotationQueues.add(scope, {
        comment,
        attachment,
        targetMode: normalizeTargetMode(message.targetMode),
        page: session.page,
        element: session.element,
        viewport: session.viewport,
        screenshot: { mime: "image/png", dataUrl },
        createdAt: Date.now()
      });
    } catch (error) {
      warnExtension("Failed to persist annotation queue", {
        tabId,
        error: error instanceof Error ? error.message : String(error)
      });
      throw new Error("Could not save the annotation. Send or remove queued annotations and try again.");
    }
  } finally {
    session.saving = false;
  }
  if (selectionSessions.get(tabId) !== session)
    return;
  if (message.finish === true) {
    await exitSelectionSession(tabId);
  } else {
    await enterSelectionMode(tabId);
  }
}

var lastActivityByTab = new Map();
var panelVisibility = new Map();
function activityBadge(tabId, activity) {
  if (chrome.action?.setBadgeText)
    chrome.action.setBadgeText({ tabId, text: "" }).catch(() => {});
  const labels = {
    working: "Agent is working",
    done: "Agent finished",
    failed: "Agent failed",
    cancelled: "Agent cancelled",
    queued: "Annotation queued"
  };
  if (chrome.action?.setTitle) {
    const title = activity?.state
      ? `Annotate — ${labels[activity.state] || activity.state}`
      : "Annotate";
    chrome.action.setTitle({ tabId, title }).catch(() => {});
  }
}
function notifyActivity(tabId, claim, activity) {
  if (!chrome.notifications?.create)
    return;
  if (activity.state !== "done" && activity.state !== "failed")
    return;
  if (panelVisibility.get(tabId) === true)
    return;
  const chat = claim?.sessionLabel || claim?.sessionId || "your chat";
  chrome.notifications.create(`opencode-annotate-${tabId}-${Date.now()}`, {
    type: "basic",
    iconUrl: "icons/icon128.png",
    title: activity.state === "done" ? "Agent finished" : "Agent failed",
    message: activity.state === "done"
      ? `${chat} is done with your annotation.`
      : `${chat} stopped with an error.`,
    priority: 1
  }).catch(() => {});
}
async function pollAgentActivity(claimedTabs) {
  const entries = Array.from(claimedTabs.entries());
  await Promise.allSettled(entries.map(async ([tabId, claim]) => {
    if (!claim?.baseUrl || !claim?.sessionId)
      return;
    const activity = await fetchClaimActivity(claim, tabId);
    await reconcileSentHistory(claim.sessionId, claim);
    if (!activity?.state)
      return;
    const key = `${tabId}|${claim.baseUrl}|${claim.sessionId}`;
    const fingerprint = `${activity.sessionId || ""}:${activity.state}`;
    const previous = lastActivityByTab.get(key);
    if (previous === fingerprint)
      return;
    lastActivityByTab.set(key, fingerprint);
    activityBadge(tabId, activity);
    broadcastPanelChanged();
    const prevState = typeof previous === "string" && previous.includes(":") ? previous.split(":").slice(1).join(":") : previous;
    if (prevState === "working" && (activity.state === "done" || activity.state === "failed"))
      notifyActivity(tabId, claim, activity);
  }));
}
function createConnectionMonitor({ claimedTabs, removeConnectionOverlay: removeConnectionOverlay2, extensionVersion }) {
  let timer = null;
  let activityTimer = null;
  function heartbeatClaim(tabId, claim) {
    if (!claim?.baseUrl || !claim?.sessionId)
      return null;
    return postJson(claim.baseUrl, "/claim", {
      tabId,
      sessionId: claim.sessionId,
      extensionVersion,
      trackedSessionIds: Array.isArray(claim.trackedSessionIds) ? claim.trackedSessionIds : []
    });
  }
  function stop() {
    if (timer !== null) {
      clearInterval(timer);
      timer = null;
    }
    if (activityTimer !== null) {
      clearInterval(activityTimer);
      activityTimer = null;
    }
  }
  function ensure() {
    if (timer !== null)
      return;
    timer = setInterval(() => {
      check().catch(() => {});
    }, CONNECTION_CHECK_INTERVAL_MS);
    activityTimer = setInterval(() => {
      if (!claimedTabs.size())
        return;
      pollAgentActivity(claimedTabs).catch(() => {});
    }, 2500);
  }
  async function check() {
    if (!claimedTabs.size()) {
      stop();
      return;
    }
    const baseUrls = new Set;
    for (const claim of claimedTabs.values()) {
      if (claim?.baseUrl)
        baseUrls.add(claim.baseUrl);
    }
    const settled = await Promise.allSettled(Array.from(baseUrls).map(async (baseUrl) => ({
      baseUrl,
      ok: await checkServerStatus(baseUrl, CONNECTION_STATUS_TIMEOUT_MS)
    })));
    const disconnected = new Set;
    for (const result of settled) {
      if (result.status !== "fulfilled")
        continue;
      if (!result.value.ok)
        disconnected.add(result.value.baseUrl);
    }
    await Promise.allSettled(Array.from(claimedTabs.entries()).map(([tabId, claim]) => {
      if (disconnected.has(claim?.baseUrl))
        return null;
      return heartbeatClaim(tabId, claim);
    }));
    await pollAgentActivity(claimedTabs);
    if (!disconnected.size)
      return;
    for (const [tabId, claim] of claimedTabs.entries()) {
      if (!disconnected.has(claim?.baseUrl))
        continue;
      claimedTabs.delete(tabId);
      await removeConnectionOverlay2(tabId);
    }
    broadcastPanelChanged();
    warnExtension("Lost connection to OpenCode instance", {
      disconnectedInstances: Array.from(disconnected),
      remainingClaims: claimedTabs.size()
    });
    if (!claimedTabs.size())
      stop();
  }
  return { ensure, stop, check };
}

function createClaimsStore() {
  const claims = new Map;
  const storageKey = "opencodeChromeAnnotationClaims";
  function storage() {
    return chrome.storage?.local || chrome.storage?.session;
  }
  async function save() {
    const area = storage();
    if (!area)
      return;
    await area.set({
      [storageKey]: Array.from(claims.entries())
    });
  }
  return {
    async restore() {
      const area = storage();
      if (!area)
        return;
      const result = await area.get(storageKey);
      const entries = Array.isArray(result?.[storageKey]) ? result[storageKey] : [];
      claims.clear();
      for (const [tabId, claim] of entries) {
        if (Number.isFinite(Number(tabId)) && claim?.sessionId && claim?.baseUrl) {
          claims.set(Number(tabId), claim);
        }
      }
    },
    get(tabId) {
      if (tabId === undefined)
        return;
      return claims.get(tabId);
    },
    set(tabId, claim) {
      claims.set(tabId, claim);
      save().catch(() => {});
    },
    delete(tabId) {
      if (tabId === undefined)
        return false;
      const deleted = claims.delete(tabId);
      if (deleted)
        save().catch(() => {});
      return deleted;
    },
    entries() {
      return claims.entries();
    },
    values() {
      return claims.values();
    },
    size() {
      return claims.size;
    }
  };
}

var MAX_SEND_HISTORY_PER_TAB = 20;
var QUEUED_SCREENSHOT_ATTEMPT_ID = "queued";
function createDoneReplayStore() {
  let databasePromise = null;
  function database() {
    if (databasePromise)
      return databasePromise;
    databasePromise = new Promise((resolve, reject) => {
      if (!globalThis.indexedDB) {
        reject(new Error("Screenshot replay storage is unavailable"));
        return;
      }
      const request = globalThis.indexedDB.open("opcant-done-replay", 1);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains("screenshots"))
          db.createObjectStore("screenshots");
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error || new Error("Could not open screenshot replay storage"));
    });
    return databasePromise;
  }
  function requestValue(request) {
    return new Promise((resolve, reject) => {
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error || new Error("Screenshot replay storage failed"));
    });
  }
  function transactionDone(transaction) {
    return new Promise((resolve, reject) => {
      transaction.oncomplete = resolve;
      transaction.onabort = () => reject(transaction.error || new Error("Screenshot replay storage aborted"));
      transaction.onerror = () => reject(transaction.error || new Error("Screenshot replay storage failed"));
    });
  }
  function key(scope, attemptId, entryId) {
    return JSON.stringify([scope, attemptId, entryId]);
  }
  async function save(scope, attemptId, entryId, dataUrl) {
    const db = await database();
    const transaction = db.transaction("screenshots", "readwrite");
    const done = transactionDone(transaction);
    const storage = transaction.objectStore("screenshots");
    const id = key(scope, attemptId, entryId);
    await Promise.all([requestValue(storage.put({ scope, attemptId, entryId, dataUrl }, id)), done]);
  }
  async function load(scope, attemptId, entryId) {
    const db = await database();
    const transaction = db.transaction("screenshots", "readonly");
    const done = transactionDone(transaction);
    const [result] = await Promise.all([requestValue(transaction.objectStore("screenshots").get(key(scope, attemptId, entryId))), done]);
    return typeof result?.dataUrl === "string" || Array.isArray(result?.dataUrl) ? result.dataUrl : null;
  }
  async function deleteRow(scope, attemptId, entryId) {
    const db = await database();
    const transaction = db.transaction("screenshots", "readwrite");
    const done = transactionDone(transaction);
    await Promise.all([requestValue(transaction.objectStore("screenshots").delete(key(scope, attemptId, entryId))), done]);
  }
  async function deleteAttempt(scope, attemptId) {
    const db = await database();
    const transaction = db.transaction("screenshots", "readwrite");
    const done = transactionDone(transaction);
    const storage = transaction.objectStore("screenshots");
    const rows = await requestValue(storage.getAll());
    const deletes = [];
    for (const row of rows || []) {
      if (row?.scope === scope && row?.attemptId === attemptId)
        deletes.push(requestValue(storage.delete(key(scope, attemptId, row.entryId))));
    }
    await Promise.all([...deletes, done]);
  }
  async function deleteScope(scope) {
    const db = await database();
    const transaction = db.transaction("screenshots", "readwrite");
    const done = transactionDone(transaction);
    const storage = transaction.objectStore("screenshots");
    const rows = await requestValue(storage.getAll());
    const deletes = [];
    for (const row of rows || []) {
      if (row?.scope === scope)
        deletes.push(requestValue(storage.delete(key(scope, row.attemptId, row.entryId))));
    }
    await Promise.all([...deletes, done]);
  }
  async function listByAttempt(attemptId) {
    const db = await database();
    const transaction = db.transaction("screenshots", "readonly");
    const done = transactionDone(transaction);
    const [keys] = await Promise.all([requestValue(transaction.objectStore("screenshots").getAllKeys()), done]);
    const rows = [];
    for (const rowKey of keys || []) {
      try {
        const [scope, rowAttemptId, entryId] = JSON.parse(rowKey);
        if (rowAttemptId === attemptId)
          rows.push({ scope, attemptId: rowAttemptId, entryId });
      } catch {}
    }
    return rows;
  }
  async function saveQueued(scope, entryId, dataUrl) {
    return await save(scope, QUEUED_SCREENSHOT_ATTEMPT_ID, entryId, dataUrl);
  }
  async function loadQueued(scope, entryId) {
    return await load(scope, QUEUED_SCREENSHOT_ATTEMPT_ID, entryId);
  }
  async function deleteQueued(scope, entryId) {
    return await deleteRow(scope, QUEUED_SCREENSHOT_ATTEMPT_ID, entryId);
  }
  async function listQueued() {
    return await listByAttempt(QUEUED_SCREENSHOT_ATTEMPT_ID);
  }
  return {
    save,
    load,
    deleteRow,
    deleteAttempt,
    deleteScope,
    listByAttempt,
    saveQueued,
    loadQueued,
    deleteQueued,
    listQueued
  };
}
var doneReplayStore = createDoneReplayStore();
function reconcileHistoryRecords(records, activities = {}) {
  return (Array.isArray(records) ? records : []).map((record) => {
    const targetSessionIds = Array.isArray(record?.targetSessionIds)
      ? [...new Set(record.targetSessionIds.filter((id) => typeof id === "string" && id))]
      : [];
    if (!["sent", "partial"].includes(record?.status) || !targetSessionIds.length || record.completedAt)
      return record;
    const executionStates = { ...(record.executionStates || {}) };
    for (const sessionId of targetSessionIds) {
      const sentAt = Number(record.targetSentAt?.[sessionId]) || Number(record.timestamp) || 0;
      const baseline = record.targetExecutionIds?.[sessionId];
      if (!baseline || typeof baseline.instanceId !== "string" || !Number.isInteger(baseline.executionId))
        continue;
      const taskCount = Number.isInteger(record.targetTaskCounts?.[sessionId])
        ? record.targetTaskCounts[sessionId]
        : 1;
      let previous = executionStates[sessionId];
      if (previous && ["failed", "cancelled"].includes(previous.state))
        continue;
      const activity = activities[sessionId];
      const updatedAt = typeof activity?.updatedAt === "number" ? activity.updatedAt : Date.parse(activity?.updatedAt || "");
      const executionId = activity?.executionId;
      const instanceId = activity?.instanceId;
      const isNewExecution = typeof instanceId === "string" && Number.isInteger(executionId)
        && (instanceId === baseline.instanceId ? executionId > baseline.executionId : executionId > 0);
      const finalExecutionId = instanceId === baseline.instanceId
        ? baseline.executionId + taskCount
        : taskCount;
      if (!activity?.state || !Number.isFinite(updatedAt) || updatedAt < sentAt || !isNewExecution)
        continue;
      if (["failed", "cancelled"].includes(activity.state)) {
        executionStates[sessionId] = { state: activity.state, updatedAt, instanceId, executionId };
      } else if (activity.state === "working") {
        executionStates[sessionId] = { state: "working", updatedAt, instanceId, executionId };
      } else if (activity.state === "done" && updatedAt >= sentAt && executionId >= finalExecutionId) {
        executionStates[sessionId] = { state: "done", updatedAt, instanceId, executionId };
      } else if (activity.state === "queued") {
        executionStates[sessionId] = { state: "queued", updatedAt, instanceId, executionId };
      }
    }
    const allDone = targetSessionIds.every((sessionId) => executionStates[sessionId]?.state === "done");
    const completionTimes = targetSessionIds.map((sessionId) => executionStates[sessionId]?.updatedAt || 0);
    return {
      ...record,
      executionStates,
      completedAt: record.status === "sent" && allDone ? Math.max(...completionTimes) : record.completedAt || null
    };
  });
}
function nextSendAttemptId() {
  try {
    return crypto.randomUUID();
  } catch {
    return `attempt-${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
  }
}
function createAnnotationQueueStore() {
  const queues = new Map;
  const sendHistory = new Map;
  const inFlightSends = new Map;
  const storageKey = "opencodeChromeAnnotationQueues";
  const historyStorageKey = "opencodeChromeAnnotationSendHistory";
  const inFlightStorageKey = "opencodeChromeAnnotationInFlightSends";
  function storage() {
    return chrome.storage?.local || chrome.storage?.session;
  }
  async function save() {
    const area = storage();
    if (!area)
      return;
    await area.set({
      [storageKey]: Array.from(queues.entries()),
      [historyStorageKey]: Array.from(sendHistory.entries()),
      [inFlightStorageKey]: Array.from(inFlightSends.entries())
    });
  }
  function normalizeEntry(entry) {
    if (!entry || typeof entry !== "object")
      return null;
    const comment = typeof entry.comment === "string" ? entry.comment : "";
    if (!comment && !entry.element)
      return null;
    return {
      id: typeof entry.id === "string" && entry.id ? entry.id : crypto.randomUUID(),
      comment,
      targetMode: normalizeTargetMode(entry.targetMode),
      waitingToSend: entry.waitingToSend === true,
      hasAttachment: entry.hasAttachment === true || typeof entry.attachment === "string" ||
        (Array.isArray(entry.attachment) && entry.attachment.length > 0),
      element: entry.element || null,
      elementStack: Array.isArray(entry.elementStack)
        ? entry.elementStack.filter((item) => item && typeof item === "object")
        : [],
      viewport: entry.viewport || null,
      page: entry.page || null,
      screenshot: null,
      screenshotMime: entry.screenshot && typeof entry.screenshot.mime === "string"
        ? entry.screenshot.mime
        : "image/png",
      hasScreenshot: entry.hasScreenshot === true
        || !!(entry.screenshot && typeof entry.screenshot.dataUrl === "string"),
      createdAt: Number.isFinite(entry.createdAt) ? entry.createdAt : Date.now()
    };
  }
  function normalizeHistorySnapshot(raw) {
    if (!raw || typeof raw !== "object")
      return null;
    const rawElement = raw.element && typeof raw.element === "object" ? raw.element : null;
    const rawPage = raw.page && typeof raw.page === "object" ? raw.page : null;
    const rawRect = rawElement?.rect && typeof rawElement.rect === "object" ? rawElement.rect : null;
    return {
      id: typeof raw.id === "string" && raw.id ? raw.id : undefined,
      comment: typeof raw.comment === "string" ? raw.comment : "",
      targetMode: normalizeTargetMode(raw.targetMode),
      tag: typeof raw.tag === "string" ? raw.tag : rawElement && typeof rawElement.tag === "string" ? rawElement.tag : undefined,
      selector: typeof raw.selector === "string" ? raw.selector : rawElement && typeof rawElement.selector === "string" ? rawElement.selector : undefined,
      page: rawPage ? { url: typeof rawPage.url === "string" ? rawPage.url : "", title: typeof rawPage.title === "string" ? rawPage.title : "" } : null,
      element: rawElement ? {
        selector: typeof rawElement.selector === "string" ? rawElement.selector : "",
        domPath: typeof rawElement.domPath === "string" ? rawElement.domPath : "",
        tag: typeof rawElement.tag === "string" ? rawElement.tag : "",
        role: typeof rawElement.role === "string" ? rawElement.role : "",
        text: typeof rawElement.text === "string" ? rawElement.text : "",
        ariaLabel: rawElement.ariaLabel ?? null,
        id: rawElement.id ?? null,
        className: typeof rawElement.className === "string" ? rawElement.className : "",
        rect: rawRect ? {
          x: rawRect.x ?? rawRect.left ?? 0,
          y: rawRect.y ?? rawRect.top ?? 0,
          width: rawRect.width ?? 0,
          height: rawRect.height ?? 0
        } : null
      } : null,
      viewport: raw.viewport && typeof raw.viewport === "object" ? raw.viewport : null,
      hasAttachment: raw.hasAttachment === true,
      hasScreenshot: raw.hasScreenshot === true,
      createdAt: Number.isFinite(raw.createdAt) ? raw.createdAt : null
    };
  }
  function normalizeHistoryRecord(record) {
    if (!record || typeof record !== "object")
      return null;
    const status = record.status === "sent" || record.status === "partial" || record.status === "failed" ? record.status : "failed";
    const entryIds = Array.isArray(record.entryIds) ? record.entryIds.filter((id) => typeof id === "string" && id) : [];
    const snapshots = Array.isArray(record.snapshots) ? record.snapshots.map(normalizeHistorySnapshot).filter(Boolean) : [];
    const targetSessionIds = Array.isArray(record.targetSessionIds)
      ? [...new Set(record.targetSessionIds.filter((id) => typeof id === "string" && id))]
      : [];
    const executionStates = {};
    if (record.executionStates && typeof record.executionStates === "object") {
      for (const [sessionId, activity] of Object.entries(record.executionStates)) {
        if (!targetSessionIds.includes(sessionId) || !activity || typeof activity.state !== "string")
          continue;
        const updatedAt = typeof activity.updatedAt === "number" ? activity.updatedAt : Date.parse(activity.updatedAt || "");
        executionStates[sessionId] = {
          state: activity.state,
          updatedAt: Number.isFinite(updatedAt) ? updatedAt : 0,
          instanceId: typeof activity.instanceId === "string" ? activity.instanceId : undefined,
          executionId: Number.isInteger(activity.executionId) ? activity.executionId : undefined
        };
      }
    }
    const targetSentAt = {};
    if (record.targetSentAt && typeof record.targetSentAt === "object") {
      for (const [sessionId, value] of Object.entries(record.targetSentAt)) {
        const sentAt = typeof value === "number" ? value : Date.parse(value || "");
        if (targetSessionIds.includes(sessionId) && Number.isFinite(sentAt))
          targetSentAt[sessionId] = sentAt;
      }
    }
    const targetExecutionIds = {};
    if (record.targetExecutionIds && typeof record.targetExecutionIds === "object") {
      for (const [sessionId, baseline] of Object.entries(record.targetExecutionIds)) {
        if (targetSessionIds.includes(sessionId) && typeof baseline?.instanceId === "string" && Number.isInteger(baseline.executionId))
          targetExecutionIds[sessionId] = { instanceId: baseline.instanceId, executionId: baseline.executionId };
      }
    }
    const targetTaskCounts = {};
    if (record.targetTaskCounts && typeof record.targetTaskCounts === "object") {
      for (const [sessionId, count] of Object.entries(record.targetTaskCounts)) {
        if (targetSessionIds.includes(sessionId) && Number.isInteger(count) && count > 0)
          targetTaskCounts[sessionId] = count;
      }
    }
    return {
      attemptId: typeof record.attemptId === "string" && record.attemptId ? record.attemptId : nextSendAttemptId(),
      timestamp: Number.isFinite(record.timestamp) ? record.timestamp : Date.now(),
      status,
      sentCount: Number.isFinite(record.sentCount) && record.sentCount >= 0 ? Math.floor(record.sentCount) : 0,
      totalCount: Number.isFinite(record.totalCount) && record.totalCount >= 0 ? Math.floor(record.totalCount) : entryIds.length,
      error: typeof record.error === "string" ? record.error : "",
      entryIds,
      snapshots,
      targetSessionIds,
      targetSentAt,
      targetExecutionIds,
      targetTaskCounts,
      executionStates,
      completedAt: Number.isFinite(record.completedAt) ? record.completedAt : null
    };
  }
  function normalizeInFlight(snapshot) {
    if (!snapshot || typeof snapshot !== "object")
      return null;
    const entryIds = Array.isArray(snapshot.entryIds) ? snapshot.entryIds.filter((id) => typeof id === "string" && id) : [];
    if (!entryIds.length)
      return null;
    return {
      attemptId: typeof snapshot.attemptId === "string" && snapshot.attemptId ? snapshot.attemptId : nextSendAttemptId(),
      timestamp: Number.isFinite(snapshot.timestamp) ? snapshot.timestamp : Date.now(),
      entryIds,
      totalCount: Number.isFinite(snapshot.totalCount) && snapshot.totalCount >= 0 ? Math.floor(snapshot.totalCount) : entryIds.length
    };
  }
  function pushHistoryRecord(tabId, record) {
    const normalized = normalizeHistoryRecord(record);
    if (!normalized)
      return null;
    const list = sendHistory.get(tabId) || [];
    list.unshift(normalized);
    sendHistory.set(tabId, list.slice(0, MAX_SEND_HISTORY_PER_TAB));
    return normalized;
  }
  async function deleteReplayAttempts(scope, attemptIds) {
    await Promise.all((attemptIds || []).map((attemptId) => doneReplayStore.deleteAttempt(scope, attemptId).catch(() => {})));
  }
  function purgeQueuedBytes(tabId, list) {
    for (const entry of list || []) {
      if (!entry?.id)
        continue;
      if (entry.hasScreenshot)
        doneReplayStore.deleteQueued(tabId, entry.id).catch(() => {});
      if (entry.hasAttachment)
        doneReplayStore.deleteQueued(tabId, attachmentKey(entry.id)).catch(() => {});
    }
  }
  return {
    async restore() {
      const area = storage();
      if (!area)
        return;
      const result = await area.get([storageKey, historyStorageKey, inFlightStorageKey]);
      const legacyKeyByTab = new Map;
      for (const [claimedTabId, claim] of claimedTabs.entries())
        if (claim?.sessionId)
          legacyKeyByTab.set(Number(claimedTabId), claim.sessionId);
      const scopeKeyOf = (key) => {
        const numeric = Number(key);
        if (Number.isFinite(numeric) && legacyKeyByTab.has(numeric))
          return legacyKeyByTab.get(numeric);
        return typeof key === "string" && key ? key : null;
      };
      const entries = Array.isArray(result?.[storageKey]) ? result[storageKey] : [];
      queues.clear();
      for (const [tabId, list] of entries) {
        const scope = scopeKeyOf(tabId);
        if (!scope || !Array.isArray(list))
          continue;
        const normalized = list.map(normalizeEntry).filter(Boolean);
        if (normalized.length) {
          const existing = queues.get(scope) || [];
          queues.set(scope, existing.concat(normalized));
        }
      }
      const historyEntries = Array.isArray(result?.[historyStorageKey]) ? result[historyStorageKey] : [];
      sendHistory.clear();
      for (const [tabId, list] of historyEntries) {
        const scope = scopeKeyOf(tabId);
        if (!scope || !Array.isArray(list))
          continue;
        const normalized = list.map(normalizeHistoryRecord).filter(Boolean).slice(0, MAX_SEND_HISTORY_PER_TAB);
        if (normalized.length) {
          const existing = sendHistory.get(scope) || [];
          sendHistory.set(scope, existing.concat(normalized).slice(0, MAX_SEND_HISTORY_PER_TAB));
        }
      }
      const inFlightEntries = Array.isArray(result?.[inFlightStorageKey]) ? result[inFlightStorageKey] : [];
      inFlightSends.clear();
      let recovered = false;
      for (const [scopeKey, snapshot] of inFlightEntries) {
        const scope = scopeKeyOf(scopeKey);
        if (!scope)
          continue;
        const normalized = normalizeInFlight(snapshot);
        if (!normalized)
          continue;
        const queuedIds = new Set((queues.get(scope) || []).map((entry) => entry.id));
        const stillQueued = normalized.entryIds.filter((id) => queuedIds.has(id)).length;
        const delivered = Math.max(0, normalized.totalCount - stillQueued);
        const recoverySnapshots = (queues.get(scope) || []).filter((entry) => normalized.entryIds.includes(entry.id)).map(toQueueSummary);
        pushHistoryRecord(scope, {
          attemptId: normalized.attemptId,
          timestamp: normalized.timestamp,
          status: stillQueued === 0 ? "sent" : delivered > 0 ? "partial" : "failed",
          sentCount: stillQueued === 0 ? normalized.totalCount : delivered,
          totalCount: normalized.totalCount,
          error: stillQueued === 0 ? "" : `Send interrupted (worker restarted mid-send), ${stillQueued} of ${normalized.totalCount} still queued for retry`,
          entryIds: normalized.entryIds,
          snapshots: recoverySnapshots
        });
        recovered = true;
      }
      if (recovered)
        await save();
    },
    list(tabId) {
      if (tabId == null)
        return [];
      const list = queues.get(tabId);
      return list ? list.slice() : [];
    },
    scopes() {
      return Array.from(queues.entries());
    },
    async withScreenshots(tabId, entries) {
      const list = Array.isArray(entries) ? entries : [];
      return Promise.all(list.map(async (entry) => {
        if (!entry?.id)
          return entry;
        const [dataUrl, attachment] = await Promise.all([
          entry.hasScreenshot && !entry.screenshot?.dataUrl ? doneReplayStore.loadQueued(tabId, entry.id).catch(() => null) : null,
          entry.hasAttachment ? doneReplayStore.loadQueued(tabId, attachmentKey(entry.id)).catch(() => null) : null
        ]);
        return { ...entry, attachment, screenshot: dataUrl ? { mime: entry.screenshotMime || "image/png", dataUrl } : entry.screenshot };
      }));
    },
    async add(tabId, entry) {
      if (tabId == null)
        return null;
      const normalized = normalizeEntry(entry);
      if (!normalized)
        return null;
      const dataUrl = entry?.screenshot && typeof entry.screenshot.dataUrl === "string"
        ? entry.screenshot.dataUrl
        : null;
      try {
        if (dataUrl)
          await doneReplayStore.saveQueued(tabId, normalized.id, dataUrl);
        if (normalized.hasAttachment)
          await doneReplayStore.saveQueued(tabId, attachmentKey(normalized.id), entry.attachment);
      } catch (error) {
        purgeQueuedBytes(tabId, [normalized]);
        throw error;
      }
      const list = queues.get(tabId) || [];
      list.push(normalized);
      queues.set(tabId, list);
      try {
        await save();
      } catch (error) {
        const others = (queues.get(tabId) || []).filter((item) => item.id !== normalized.id);
        if (others.length)
          queues.set(tabId, others);
        else
          queues.delete(tabId);
        purgeQueuedBytes(tabId, [normalized]);
        throw error;
      }
      return normalized.id;
    },
    async setWaiting(tabId, ids, waiting) {
      const entries = (queues.get(tabId) || []).filter((entry) => ids.has(entry.id) && entry.waitingToSend !== waiting);
      if (!entries.length)
        return;
      for (const entry of entries)
        entry.waitingToSend = waiting;
      try {
        await save();
      } catch (error) {
        for (const entry of entries)
          entry.waitingToSend = !waiting;
        throw error;
      }
    },
    async update(tabId, id, patch) {
      if (tabId == null)
        return false;
      const list = queues.get(tabId);
      if (!list)
        return false;
      const entry = list.find((item) => item.id === id);
      if (!entry)
        return false;
      if (typeof patch?.comment === "string")
        entry.comment = patch.comment;
      await save();
      return true;
    },
    async replaceElement(tabId, id, patch) {
      if (tabId == null)
        return false;
      const list = queues.get(tabId);
      if (!list)
        return false;
      const entry = list.find((item) => item.id === id);
      if (!entry)
        return false;
      if (!patch?.element || typeof patch.element !== "object" || !Array.isArray(patch.elementStack))
        return false;
      const previousElement = entry.element;
      const previousStack = entry.elementStack;
      entry.element = patch.element;
      entry.elementStack = patch.elementStack;
      try {
        await save();
      } catch (error) {
        entry.element = previousElement;
        entry.elementStack = previousStack;
        throw error;
      }
      return true;
    },
    async remove(tabId, id) {
      if (tabId == null)
        return false;
      const list = queues.get(tabId);
      if (!list)
        return false;
      const removed = list.find((entry) => entry.id === id);
      const next = list.filter((entry) => entry.id !== id);
      if (next.length === list.length)
        return false;
      if (next.length)
        queues.set(tabId, next);
      else
        queues.delete(tabId);
      await save();
      purgeQueuedBytes(tabId, [removed]);
      return true;
    },
    async clear(tabId) {
      if (tabId == null)
        return false;
      const list = queues.get(tabId);
      if (!list || !queues.delete(tabId))
        return false;
      await save();
      purgeQueuedBytes(tabId, list);
      return true;
    },
    async take(tabId) {
      const list = queues.get(tabId) || [];
      queues.delete(tabId);
      await save();
      purgeQueuedBytes(tabId, list);
      return list;
    },
    listHistory(tabId) {
      if (tabId == null)
        return [];
      const list = sendHistory.get(tabId);
      return list ? list.slice() : [];
    },
    async reconcileHistory(tabId, activities) {
      if (tabId == null)
        return [];
      const list = sendHistory.get(tabId) || [];
      const next = reconcileHistoryRecords(list, activities);
      if (JSON.stringify(list) !== JSON.stringify(next)) {
        sendHistory.set(tabId, next);
        await save();
      }
      return next.slice();
    },
    async clearHistory(tabId) {
      if (tabId == null || !sendHistory.has(tabId))
        return false;
      const attemptIds = sendHistory.get(tabId).map((record) => record.attemptId);
      sendHistory.delete(tabId);
      await save();
      await deleteReplayAttempts(tabId, attemptIds);
      return true;
    },
    async removeHistoryAttempt(tabId, attemptId) {
      if (tabId == null || !sendHistory.has(tabId))
        return false;
      const list = sendHistory.get(tabId);
      const next = list.filter((record) => record.attemptId !== attemptId);
      if (next.length === list.length)
        return false;
      if (next.length)
        sendHistory.set(tabId, next);
      else
        sendHistory.delete(tabId);
      await save();
      await deleteReplayAttempts(tabId, [attemptId]);
      return true;
    },
    async recordAttempt(tabId, record) {
      if (tabId == null)
        return null;
      const previous = sendHistory.get(tabId) || [];
      const stored = pushHistoryRecord(tabId, record);
      await save();
      const retained = new Set((sendHistory.get(tabId) || []).map((item) => item.attemptId));
      await deleteReplayAttempts(tabId, previous.filter((item) => !retained.has(item.attemptId)).map((item) => item.attemptId));
      return stored;
    },
    getInFlight(tabId) {
      if (tabId == null)
        return null;
      return inFlightSends.get(tabId) || null;
    },
    async setInFlight(tabId, snapshot) {
      if (tabId == null)
        return null;
      const normalized = normalizeInFlight(snapshot);
      if (!normalized)
        return null;
      inFlightSends.set(tabId, normalized);
      await save();
      return normalized;
    },
    async clearInFlight(tabId) {
      if (tabId == null || !inFlightSends.has(tabId))
        return false;
      inFlightSends.delete(tabId);
      await save();
      return true;
    },
    async purge(tabId) {
      const attemptIds = (sendHistory.get(tabId) || []).map((record) => record.attemptId);
      queues.delete(tabId);
      sendHistory.delete(tabId);
      inFlightSends.delete(tabId);
      await save();
      await Promise.all([
        deleteReplayAttempts(tabId, attemptIds),
        doneReplayStore.deleteScope(tabId).catch(() => {}),
      ]);
    },
    delete(tabId) {
      queues.delete(tabId);
      save().catch(() => {});
    }
  };
}

var claimedTabs = createClaimsStore();
var annotationQueues = createAnnotationQueueStore();
async function sweepOrphanQueuedScreenshots() {
  try {
    const rows = await doneReplayStore.listQueued();
    const referenced = new Set;
    for (const [scope, list] of annotationQueues.scopes())
      for (const entry of list) {
        if (entry?.hasScreenshot && entry.id)
          referenced.add(JSON.stringify([scope, entry.id]));
        if (entry?.hasAttachment && entry.id)
          referenced.add(JSON.stringify([scope, attachmentKey(entry.id)]));
      }
    for (const row of rows || []) {
      if (!row?.scope || !row?.entryId || referenced.has(JSON.stringify([row.scope, row.entryId])))
        continue;
      if (annotationQueues.list(row.scope).some((entry) => (entry?.id === row.entryId && entry.hasScreenshot) || (entry?.hasAttachment && attachmentKey(entry.id) === row.entryId)))
        continue;
      await doneReplayStore.deleteQueued(row.scope, row.entryId).catch(() => {});
    }
  } catch {}
}
function queueScopeForTab(tabId) {
  if (tabId === undefined || tabId === null)
    return null;
  return claimedTabs.get(tabId)?.sessionId || null;
}
var extensionVersion = chrome.runtime.getManifest().version;
var monitor = createConnectionMonitor({
  claimedTabs,
  removeConnectionOverlay,
  extensionVersion
});
var MESSAGE_TYPE = {
  START_ANNOTATION: "start_annotation_from_overlay",
  CONNECT_TAB: "connect_tab_to_session",
  DISCONNECT_TAB: "disconnect_tab",
  REFRESH_SESSIONS: "refresh_sessions",
  SHOW_QUEUE: "show_annotation_queue",
  REMOVE_QUEUED: "remove_queued_annotation",
  CLEAR_QUEUE: "clear_queue",
  SEND_QUEUE: "send_queued_annotations",
  CLOSE_SESSION: "close_session",
  PANEL_GET_STATE: "panel_get_state",
  PANEL_VISIBILITY: "panel_visibility",
  CLEAR_HISTORY: "clear_history",
  QUEUE_SHOTS: "queue_shots",
  DONE_SHOTS: "done_shots",
  RESEND_DONE: "resend_done_annotation",
  UPDATE_QUEUE: "update_queue",
  UPDATE_QUEUE_ELEMENT: "update_queue_element",
  PANEL_PERMISSIONS: "panel_permissions",
  PANEL_PERMISSION_REPLY: "panel_permission_reply",
  PANEL_START: "panel_start_annotation",
  PANEL_CANCEL: "panel_cancel_selection",
  PANEL_SUBMIT: "panel_submit_annotation",
  PANEL_RESELECT: "panel_reselect_element",
  SELECTION_PICK: "selection_pick",
  SELECTION_CANCEL: "selection_cancel",
  SELECTION_EXITED: "selection_exited",
  SELECTION_NAVIGATE: "selection_navigate",
  GET_QUEUE_COPY: "get_queue_for_copy"
};
function isSupportedMessage(message) {
  const type = typeof message === "object" && message !== null ? message.type : undefined;
  return typeof type === "string" && Object.values(MESSAGE_TYPE).includes(type);
}
function toOriginPattern(url) {
  if (typeof url !== "string" || !url)
    return null;
  try {
    const parsed = new URL(url);
    if (!/^https?:$/.test(parsed.protocol))
      return null;
    return `${parsed.origin}/*`;
  } catch {
    return null;
  }
}
function toUrlOrigin(url) {
  if (typeof url !== "string" || !url)
    return null;
  try {
    const parsed = new URL(url);
    return /^https?:$/.test(parsed.protocol) ? parsed.origin : null;
  } catch {
    return null;
  }
}
function samePageOrigin(urlA, urlB) {
  const originA = toUrlOrigin(urlA);
  const originB = toUrlOrigin(urlB);
  if (originA === null || originB === null)
    return typeof urlA === "string" && typeof urlB === "string" && urlA === urlB;
  return originA === originB;
}
function describeGrownParentElement(selector) {
  const ROLE_BY_TAG = { A: "link", BUTTON: "button", INPUT: "textbox", SELECT: "combobox", TEXTAREA: "textbox" };
  const el = document.querySelector(selector);
  if (!el)
    return { found: false };
  const parent = el.parentElement;
  if (!parent || parent === document.documentElement)
    return { found: false, boundary: true };
  function buildSelector(node) {
    if (!node || node.nodeType !== Node.ELEMENT_NODE)
      return "";
    if (node.id)
      return `#${CSS.escape(node.id)}`;
    const parts = [];
    let current = node;
    while (current && current.nodeType === Node.ELEMENT_NODE && parts.length < 5) {
      let part = current.tagName.toLowerCase();
      if (current.classList && current.classList.length)
        part += "." + Array.from(current.classList).slice(0, 2).map(CSS.escape).join(".");
      const parentNode = current.parentElement;
      if (parentNode) {
        const currentTag = current.tagName;
        const siblings = Array.from(parentNode.children).filter((child) => child.tagName === currentTag);
        if (siblings.length > 1)
          part += `:nth-of-type(${siblings.indexOf(current) + 1})`;
      }
      parts.unshift(part);
      if (current.parentElement?.id) {
        parts.unshift(`#${CSS.escape(current.parentElement.id)}`);
        break;
      }
      current = current.parentElement;
    }
    return parts.join(" > ");
  }
  const rect = parent.getBoundingClientRect();
  const path = [];
  let node = parent;
  for (; node && path.length < 16; node = node.parentElement)
    path.unshift(node.localName);
  if (node)
    path.unshift("…");
  return {
    found: true,
    element: {
      selector: buildSelector(parent),
      domPath: path.join(" > "),
      tag: parent.tagName.toLowerCase(),
      role: parent.getAttribute("role") || ROLE_BY_TAG[parent.tagName] || "",
      text: (parent.innerText || parent.textContent || "").trim().replace(/\s+/g, " ").slice(0, 500),
      ariaLabel: parent.getAttribute("aria-label"),
      id: parent.id || null,
      className: typeof parent.className === "string" ? parent.className : "",
      rect: {
        x: Math.round(rect.left),
        y: Math.round(rect.top),
        width: Math.round(rect.width),
        height: Math.round(rect.height)
      }
    }
  };
}
function sessionLabel(session) {
  return session?.title || session?.id;
}
function claimRequestBody(tabId, sessionId, claim = null) {
  const body = { tabId, sessionId, extensionVersion };
  const tracked = claim?.trackedSessionIds;
  if (Array.isArray(tracked) && tracked.length)
    body.trackedSessionIds = tracked.filter((id) => typeof id === "string" && id && id !== sessionId).slice(-8);
  return body;
}
async function ensureSiteAccess(tab) {
  if (!chrome.permissions?.request)
    return;
  const origin = toOriginPattern(tab?.url);
  if (!origin) {
    throw new Error("This page cannot be annotated. Open an http(s) page and try again.");
  }
  const granted = await chrome.permissions.request({ origins: [origin] });
  if (!granted) {
    throw new Error("Site access was denied for this page.");
  }
}
async function ensureSendTarget(claim, mode) {
  const payload = await postJson(claim.baseUrl, "/session/ensure-target", {
    parentSessionId: claim.sessionId,
    mode
  });
  const sessionId = typeof payload?.sessionId === "string" ? payload.sessionId : "";
  if (!sessionId)
    throw new Error(`OpenCode did not return a ${mode} session id`);
  return sessionId;
}
function rememberTrackedSession(tabId, sessionId) {
  const claim = claimedTabs.get(tabId);
  if (!claim?.sessionId || !sessionId || sessionId === claim.sessionId)
    return;
  const tracked = Array.isArray(claim.trackedSessionIds) ? claim.trackedSessionIds.slice() : [];
  if (!tracked.includes(sessionId))
    tracked.push(sessionId);
  claim.trackedSessionIds = tracked.slice(-8);
  claimedTabs.set(tabId, claim);
}
async function deliverQueueEntries(tab, claim, scope, sessionId, entries) {
  let sent = 0;
  let failure = null;
  for (const entry of entries) {
    try {
      await postJson(claim.baseUrl, "/annotation", {
        ...claimRequestBody(tab.id, claim.sessionId, claim),
        sessionId,
        annotation: {
          comment: entry.comment,
          page: entry.page,
          element: entry.element,
          viewport: entry.viewport,
          screenshot: entry.screenshot,
          attachment: entry.attachment
        }
      });
      rememberTrackedSession(tab.id, sessionId);
      await annotationQueues.remove(scope, entry.id);
      sent += 1;
    } catch (error) {
      failure = error instanceof Error ? error : new Error(String(error));
      break;
    }
  }
  return { sent, failure };
}
var activeSendScopes = new Set;
async function sendQueuedAnnotations(tab, options = {}) {
  const claim = claimedTabs.get(tab?.id);
  const scope = claim?.sessionId;
  if (scope && activeSendScopes.has(scope))
    throw new Error("A send is already running for this target");
  if (scope)
    activeSendScopes.add(scope);
  try {
    return await sendQueuedAnnotationsUnlocked(tab, options);
  } finally {
    if (scope)
      activeSendScopes.delete(scope);
  }
}
function hasPendingExecution(history, sessionId) {
  return history.some((record) =>
    ["sent", "partial"].includes(record?.status) &&
    (record.targetSessionIds || []).includes(sessionId) &&
    !record.completedAt &&
    !["done", "failed", "cancelled"].includes(record.executionStates?.[sessionId]?.state)
  );
}
async function sendQueuedAnnotationsUnlocked(tab, { pageToast = true, waitingOnly = false } = {}) {
  const claim = claimedTabs.get(tab.id);
  if (!claim?.baseUrl || !claim?.sessionId)
    throw new Error("Tab is not connected to an OpenCode instance");
  const scope = claim.sessionId;
  const queued = annotationQueues.list(scope).filter((entry) => !waitingOnly || entry.waitingToSend);
  const hydrated = await annotationQueues.withScreenshots(scope, queued);
  if (!hydrated.length)
    return { ok: true, sent: 0 };
  let entries = hydrated.filter((entry) => (!entry?.hasScreenshot || entry?.screenshot?.dataUrl) && (!entry?.hasAttachment || entry.attachment));
  const missingShots = hydrated.filter((entry) => entry.hasScreenshot && !entry.screenshot?.dataUrl).length;
  const missingAttachments = hydrated.filter((entry) => entry.hasAttachment && !entry.attachment).length;
  const attemptId = nextSendAttemptId();
  const timestamp = Date.now();
  await annotationQueues.setInFlight(scope, {
    attemptId,
    timestamp,
    entryIds: entries.map((entry) => entry.id),
    totalCount: entries.length
  });
  let sent = 0;
  const errors = [];
  const waitingIds = new Set;
  const attemptedIds = new Set;
  if (missingAttachments)
    errors.push("A pasted image is unavailable for a queued annotation");
  if (missingShots > 0)
    errors.push(`Screenshot is unavailable for ${missingShots} queued annotation${missingShots === 1 ? "" : "s"}`);
  try {
    try {
      await postJson(claim.baseUrl, "/claim", claimRequestBody(tab.id, claim.sessionId, claim));
    } catch {}
    const groups = {
      main: entries.filter((entry) => normalizeTargetMode(entry.targetMode) === "main"),
      subagent: entries.filter((entry) => normalizeTargetMode(entry.targetMode) === "subagent")
    };
    const targets = { main: claim.sessionId, subagent: null };
    const targetSentAt = {};
    const targetExecutionIds = {};
    const targetTaskCounts = {};
    if (groups.subagent.length) {
      try {
        targets.subagent = await ensureSendTarget(claim, "subagent");
        rememberTrackedSession(tab.id, targets.subagent);
      } catch (error) {
        errors.push(error instanceof Error ? error.message : String(error));
      }
    }
    const currentHistory = await reconcileSentHistory(scope, claim);
    for (const mode of ["main", "subagent"]) {
      const group = groups[mode];
      if (!group.length)
        continue;
      const sessionId = targets[mode];
      if (!sessionId) {
        if (mode !== "main")
          continue;
        errors.push("Main session is not available");
        continue;
      }
      if (hasPendingExecution(currentHistory, sessionId)) {
        for (const entry of group) waitingIds.add(entry.id);
        continue;
      }
      const baselineActivity = await fetchSessionActivity(claim, sessionId);
      if (baselineActivity?.missing) {
        errors.push("This OpenCode session is gone; reconnect the panel");
        continue;
      }
      if (typeof baselineActivity?.instanceId !== "string" || !Number.isInteger(baselineActivity.executionId)) {
        errors.push("Restart the OpenCode plugin to enable Done tracking");
        continue;
      }
      if (["working", "queued"].includes(baselineActivity.state)) {
        for (const entry of group) waitingIds.add(entry.id);
        continue;
      }
      targetExecutionIds[sessionId] = {
        instanceId: baselineActivity.instanceId,
        executionId: baselineActivity.executionId
      };
      targetSentAt[sessionId] = Date.now();
      const groupIds = new Set(group.map((entry) => entry.id));
      for (const id of groupIds) attemptedIds.add(id);
      await annotationQueues.setWaiting(scope, groupIds, false);
      for (const entry of group) {
        if (entry?.screenshot?.dataUrl && entry.id)
          await doneReplayStore.save(scope, attemptId, entry.id, entry.screenshot.dataUrl).catch(() => {});
        if (entry.attachment)
          await doneReplayStore.save(scope, attemptId, attachmentKey(entry.id), entry.attachment).catch(() => {});
      }
      const result = await deliverQueueEntries(tab, claim, scope, sessionId, group);
      sent += result.sent;
      if (result.sent > 0)
        targetTaskCounts[sessionId] = result.sent;
      else {
        delete targetSentAt[sessionId];
        delete targetExecutionIds[sessionId];
      }
      if (result.failure)
        errors.push(result.failure.message);
    }
    await annotationQueues.setWaiting(scope, waitingIds, true);
    await annotationQueues.setWaiting(scope, new Set(queued.filter((entry) => !waitingIds.has(entry.id) && !attemptedIds.has(entry.id)).map((entry) => entry.id)), false);
    await annotationQueues.clearInFlight(scope);
    entries = entries.filter((entry) => !waitingIds.has(entry.id));
    if (!entries.length && !errors.length)
      return { ok: true, sent: 0, failed: 0, waiting: waitingIds.size };
    const failed = entries.length - sent;
    const errorText = errors.filter(Boolean).join("; ");
    if (failed > 0 || errorText) {
      const record = {
        attemptId,
        timestamp,
        status: sent > 0 ? "partial" : "failed",
        sentCount: sent,
        totalCount: entries.length,
        error: errorText || "Failed to send queued annotations",
        entryIds: entries.map((entry) => entry.id),
        targetSessionIds: [...new Set(Object.keys(targetSentAt))],
        targetSentAt,
        targetExecutionIds,
        targetTaskCounts,
        executionStates: {},
        snapshots: entries.map(toQueueSummary)
      };
      await annotationQueues.recordAttempt(scope, record);
      warnExtension("Failed to send queued annotations", {
        tabId: tab.id,
        sent,
        total: entries.length,
        error: record.error
      });
      await showAnnotationError(tab.id, `Failed to send queued annotations (${sent} of ${entries.length} delivered): ${record.error}`).catch(() => {});
      await injectConnectionOverlay(tab.id, true).catch(() => {});
      const unsent = annotationQueues.list(scope).map(toQueueSummary);
      return { ok: false, sent, failed, waiting: waitingIds.size, error: record.error, unsent, history: record };
    }
    const record = {
      attemptId,
      timestamp,
      status: "sent",
      sentCount: sent,
      totalCount: entries.length,
      error: "",
      entryIds: entries.map((entry) => entry.id),
      targetSessionIds: [...new Set(Object.keys(targetSentAt))],
      targetSentAt,
      targetExecutionIds,
      targetTaskCounts,
      executionStates: {},
      snapshots: entries.map(toQueueSummary)
    };
    await annotationQueues.recordAttempt(scope, record);
    logExtension("Queued annotations delivered to OpenCode instance", {
      tabId: tab.id,
      baseUrl: claim.baseUrl,
      sent
    });
    if (pageToast)
      await showSendToast(tab.id, `Sent ${sent} annotations to OpenCode`).catch(() => {});
    await injectConnectionOverlay(tab.id).catch(() => {});
    return { ok: true, sent, failed: 0, waiting: waitingIds.size, history: record };
  } catch (error) {
    const text = error instanceof Error ? error.message : String(error);
    try {
      await annotationQueues.clearInFlight(scope);
    } catch {}
    try {
      await annotationQueues.recordAttempt(scope, {
        attemptId,
        timestamp,
        status: sent > 0 ? "partial" : "failed",
        sentCount: sent,
        totalCount: entries.length,
        error: text,
        entryIds: entries.map((entry) => entry.id),
        snapshots: entries.map(toQueueSummary)
      });
    } catch {}
    throw error;
  }
}
async function resendDoneAnnotation(tab, attemptId, entryId, comment) {
  const claim = claimedTabs.get(tab?.id);
  const scope = claim?.sessionId;
  if (scope && activeSendScopes.has(scope))
    throw new Error("A send is already running for this target");
  if (scope)
    activeSendScopes.add(scope);
  try {
    return await resendDoneAnnotationUnlocked(tab, attemptId, entryId, comment);
  } finally {
    if (scope)
      activeSendScopes.delete(scope);
  }
}
async function resendDoneAnnotationUnlocked(tab, attemptId, entryId, comment) {
  const claim = claimedTabs.get(tab?.id);
  if (!claim?.baseUrl || !claim?.sessionId)
    throw new Error("Tab is not connected to an OpenCode instance");
  const scope = claim.sessionId;
  const record = annotationQueues.listHistory(scope).find((item) => item.attemptId === attemptId && item.completedAt);
  const snapshot = record?.snapshots?.find((item) => item.id === entryId);
  if (!snapshot)
    throw new Error("Completed annotation is no longer available");
  const dataUrl = await doneReplayStore.load(scope, attemptId, entryId);
  if (!dataUrl)
    throw new Error("Original screenshot is unavailable");
  const targetMode = normalizeTargetMode(snapshot.targetMode);
  const sessionId = targetMode === "subagent" ? await ensureSendTarget(claim, "subagent") : claim.sessionId;
  if (!sessionId)
    throw new Error("Sub target is not available");
  if (targetMode === "subagent")
    rememberTrackedSession(tab.id, sessionId);
  const currentHistory = await reconcileSentHistory(scope, claim);
  const targetBusy = currentHistory.some((item) => {
    if (!["sent", "partial"].includes(item?.status) || !(item.targetSessionIds || []).includes(sessionId))
      return false;
    if (item.completedAt)
      return false;
    return !["done", "failed", "cancelled"].includes(item.executionStates?.[sessionId]?.state);
  });
  if (targetBusy)
    throw new Error("Wait for the previous batch on this target to finish before resending");
  const nextAttemptId = nextSendAttemptId();
  const timestamp = Date.now();
  const baselineActivity = await fetchSessionActivity(claim, sessionId);
  if (baselineActivity?.missing)
    throw new Error("This OpenCode session is gone; reconnect the panel");
  if (typeof baselineActivity?.instanceId !== "string" || !Number.isInteger(baselineActivity.executionId))
    throw new Error("Restart the OpenCode plugin to enable Done tracking");
  if (["working", "queued"].includes(baselineActivity.state))
    throw new Error("Wait until OpenCode is idle before resending to this target");
  const targetSentAt = { [sessionId]: Date.now() };
  const targetExecutionIds = {
    [sessionId]: { instanceId: baselineActivity.instanceId, executionId: baselineActivity.executionId }
  };
  const targetTaskCounts = { [sessionId]: 1 };
  const screenshot = {
    mime: dataUrl.match(/^data:([^;,]+)/)?.[1] || "image/png",
    dataUrl
  };
  const attachment = snapshot.hasAttachment ? await doneReplayStore.load(scope, attemptId, attachmentKey(entryId)) : null;
  if (snapshot.hasAttachment && !attachment)
    throw new Error("The pasted image is unavailable.");
  const prompt = typeof comment === "string" ? comment : snapshot.comment;
  const annotation = {
    comment: prompt,
    page: snapshot.page,
    element: snapshot.element,
    viewport: snapshot.viewport,
    attachment,
    screenshot
  };
  try {
    await doneReplayStore.save(scope, nextAttemptId, entryId, dataUrl);
    if (attachment)
      await doneReplayStore.save(scope, nextAttemptId, attachmentKey(entryId), attachment);
    await postJson(claim.baseUrl, "/claim", claimRequestBody(tab.id, claim.sessionId, claim));
    await postJson(claim.baseUrl, "/annotation", {
      ...claimRequestBody(tab.id, claim.sessionId, claim),
      sessionId,
      annotation
    });
    const history = await annotationQueues.recordAttempt(scope, {
      attemptId: nextAttemptId,
      timestamp,
      status: "sent",
      sentCount: 1,
      totalCount: 1,
      error: "",
      entryIds: [entryId],
      targetSessionIds: [sessionId],
      targetSentAt,
      targetExecutionIds,
      targetTaskCounts,
      executionStates: {},
      snapshots: [{ ...snapshot, comment: prompt, hasScreenshot: true }]
    });
    return { ok: true, sent: 1, history };
  } catch (error) {
    await doneReplayStore.deleteAttempt(scope, nextAttemptId).catch(() => {});
    throw error;
  }
}
async function fetchClaimActivity(claim, tabId) {
  if (!claim?.baseUrl || !claim?.sessionId)
    return null;
  const q = Number.isInteger(tabId)
    ? `tabId=${encodeURIComponent(String(tabId))}`
    : `sessionId=${encodeURIComponent(claim.sessionId)}`;
  const url = `${claim.baseUrl}/activity?${q}`;
  try {
    const response = await fetchJson(url, { timeoutMs: 800, throwOnHttp: false });
    const payload = response?.payload || null;
    const activity = payload?.activity || null;
    if (!activity)
      return null;
    return {
      state: activity.state,
      since: activity.since,
      updatedAt: activity.updatedAt,
      detail: activity.detail || null,
      sessionId: activity.sessionId || claim.sessionId,
      activities: Array.isArray(payload?.activities) ? payload.activities : null,
    };
  } catch {
    return null;
  }
}
async function fetchSessionActivity(claim, sessionId) {
  if (!claim?.baseUrl || typeof sessionId !== "string" || !sessionId)
    return null;
  const url = `${claim.baseUrl}/activity?sessionId=${encodeURIComponent(sessionId)}`;
  try {
    const response = await fetchJson(url, { timeoutMs: 800, throwOnHttp: false });
    if (response?.status === 404)
      return { missing: true };
    const payload = response?.payload;
    if (!payload)
      return null;
    const activity = payload.activity;
    return {
      state: activity?.state || null,
      updatedAt: activity?.updatedAt || activity?.since || null,
      instanceId: activity?.instanceId || payload.activityInstanceId || null,
      executionId: Number.isInteger(activity?.executionId) ? activity.executionId : Number.isInteger(payload.executionId) ? payload.executionId : null
    };
  } catch {
    return null;
  }
}
async function purgeDisconnectedScope(tabId, claim) {
  const scope = claim?.sessionId;
  if (!scope)
    return false;
  await annotationQueues.purge(scope).catch(() => {});
  claimedTabs.delete(tabId);
  return true;
}
async function reconcileSentHistory(scope, claim) {
  if (!scope || !claim?.baseUrl)
    return [];
  const history = annotationQueues.listHistory(scope);
  const targetSessionIds = new Set;
  for (const record of history) {
    if (!["sent", "partial"].includes(record?.status) || record.completedAt)
      continue;
    for (const sessionId of record.targetSessionIds || []) {
      const state = record.executionStates?.[sessionId]?.state;
      if (state !== "done" && state !== "failed" && state !== "cancelled")
        targetSessionIds.add(sessionId);
    }
  }
  if (!targetSessionIds.size)
    return history;
  const entries = await Promise.all([...targetSessionIds].map(async (sessionId) => [sessionId, await fetchSessionActivity(claim, sessionId)]));
  const activities = Object.fromEntries(entries.filter(([, activity]) => activity && !activity.missing));
  return annotationQueues.reconcileHistory(scope, activities);
}

async function runMessageAction(message, tab, sender) {
  if (message.type === "panel_permissions" || message.type === "panel_permission_reply") {
    if (sender.url !== chrome.runtime.getURL("sidepanel.html"))
      throw new Error("Open the side panel to review permissions.");
    const claim = claimedTabs.get(tab?.id);
    if (!claim || claim.sessionId !== message.sessionId)
      throw new Error("Chat is no longer connected.");
    const scope = { tabId: tab.id, sessionId: claim.sessionId };
    if (message.type === "panel_permission_reply")
      return await postJson(claim.baseUrl, "/permissions/reply", {
        ...scope, requestId: message.requestId, decision: message.decision
      });
    const result = await fetchJson(`${claim.baseUrl}/permissions/list`, {
      method: "POST", body: scope, timeoutMs: 1000, throwOnHttp: false
    });
    return { ok: true, requests: result.payload?.requests || [] };
  }
  if (message.type === "update_queue") {
    if (tab?.id === undefined)
      throw new Error("No active tab found");
    if (typeof message.id !== "string" || !message.id)
      throw new Error("id is required");
    const comment = typeof message.comment === "string" ? message.comment : "";
    const scope = queueScopeForTab(tab?.id);
    if (!scope)
      throw new Error("Tab is not connected to an OpenCode instance");
    const updated = await annotationQueues.update(scope, message.id, { comment });
    return { ok: true, updated };
  }
  if (message.type === "update_queue_element") {
    if (tab?.id === undefined)
      throw new Error("No active tab found");
    return await recropQueueElement(tab, message);
  }
  if (message.type === "queue_shots") {
    if (tab?.id === undefined)
      throw new Error("No active tab found");
    const scope = queueScopeForTab(tab?.id);
    const entries = await annotationQueues.withScreenshots(scope, annotationQueues.list(scope));
    const shots = {};
    for (const entry of entries) {
      if (entry?.screenshot?.dataUrl && entry.id)
        shots[entry.id] = entry.screenshot.dataUrl;
    }
    return { ok: true, shots };
  }
  if (message.type === "done_shots") {
    if (tab?.id === undefined)
      throw new Error("No active tab found");
    const scope = queueScopeForTab(tab.id);
    const attemptId = typeof message.attemptId === "string" ? message.attemptId : "";
    const record = scope ? annotationQueues.listHistory(scope).find((item) => item.attemptId === attemptId && item.completedAt) : null;
    const shots = {};
    for (const entry of record?.snapshots || []) {
      if (!entry?.id || !entry.hasScreenshot)
        continue;
      const screenshot = await doneReplayStore.load(scope, attemptId, entry.id).catch(() => null);
      if (screenshot)
        shots[entry.id] = screenshot;
    }
    return { ok: true, shots };
  }
  if (message.type === "resend_done_annotation") {
    if (tab?.id === undefined)
      throw new Error("No active tab found");
    if (typeof message.attemptId !== "string" || typeof message.entryId !== "string")
      throw new Error("attemptId and entryId are required");
    return await resendDoneAnnotation(tab, message.attemptId, message.entryId, message.comment);
  }
  if (message.type === "clear_history") {
    if (tab?.id === undefined)
      throw new Error("No active tab found");
    const attemptId = typeof message.attemptId === "string" ? message.attemptId : "";
    const scope = queueScopeForTab(tab?.id);
    const cleared = !scope
      ? false
      : attemptId
        ? await annotationQueues.removeHistoryAttempt(scope, attemptId)
        : await annotationQueues.clearHistory(scope);
    return { ok: true, cleared };
  }
  if (message.type === "panel_visibility") {
    if (tab?.id !== undefined)
      panelVisibility.set(tab.id, message.visible === true);
    return { ok: true };
  }
  if (message.type === "panel_get_state") {
    const tabId = tab?.id;
    let claim = tabId !== undefined ? claimedTabs.get(tabId) || null : null;
    let self = null;
    if (claim) {
      self = await fetchSessionActivity(claim, claim.sessionId);
      if (self?.missing)
        await purgeDisconnectedScope(tabId, claim);
    }
    claim = tabId !== undefined ? claimedTabs.get(tabId) || null : null;
    const scope = queueScopeForTab(tabId);
    const activity = await fetchClaimActivity(claim, tabId);
    const reconciled = scope ? await reconcileSentHistory(scope, claim) : [];
    const waiting = scope ? annotationQueues.list(scope).filter((entry) => entry.waitingToSend) : [];
    const ready = waiting.some((entry) => normalizeTargetMode(entry.targetMode) === "subagent")
      || (waiting.length && self && !["working", "queued"].includes(self.state) && !hasPendingExecution(reconciled, scope));
    if (ready && !activeSendScopes.has(scope)) {
      try {
        await sendQueuedAnnotations(tab, { waitingOnly: true, pageToast: false });
      } catch {}
    }
    const records = scope ? annotationQueues.listHistory(scope) : [];
    const selection = selectionSessions.get(tabId);
    return {
      ok: true,
      tab: tabId !== undefined ? { id: tabId, url: tab.url, title: tab.title } : null,
      claim,
      activity,
      queue: scope ? annotationQueues.list(scope).map(toQueueSummary) : [],
      history: records.filter((record) => !record.completedAt),
      done: records.filter((record) => !!record.completedAt),
      inFlight: scope ? annotationQueues.getInFlight(scope) : null,
      selection: selection ? {
        phase: selection.phase,
        element: selection.element,
        viewport: selection.viewport,
        page: selection.page,
        previewUrl: selection.previewUrl
      } : null
    };
  }
  if (message.type === "connect_tab_to_session") {
    logExtension("Session picker selection received", {
      tabId: tab?.id,
      sessionId: message.session?.id,
      sessionLabel: sessionLabel(message.session)
    });
    await claimTabForSession(tab, message.session);
    return { ok: true };
  }
  if (message.type === "disconnect_tab") {
    const disconnected = await disconnectTab(tab);
    return { ok: true, disconnected };
  }
  if (message.type === "refresh_sessions") {
    const { sessions, context } = await requestSessionState();
    if (SIDE_PANEL_SUPPORTED)
      return { ok: true, sessions, context };
    if (!tab.id)
      throw new Error("No active tab found");
    await showSessionPicker(tab.id, sessions, context, claimedTabs.get(tab.id)?.sessionId);
    return { ok: true, sessions: sessions.length };
  }
  if (message.type === "panel_start_annotation") {
    if (!tab.id)
      throw new Error("No active tab found");
    await startSelectionSession(tab.id);
    return { ok: true };
  }
  if (message.type === "panel_cancel_selection") {
    if (!tab.id)
      throw new Error("No active tab found");
    await exitSelectionSession(tab.id);
    return { ok: true };
  }
  if (message.type === "panel_reselect_element") {
    if (!tab.id)
      throw new Error("No active tab found");
    if (selectionSessions.has(tab.id))
      await enterSelectionMode(tab.id);
    return { ok: true };
  }
  if (message.type === "selection_navigate") {
    if (!tab.id)
      throw new Error("No active tab found");
    const command = message.direction === "grow" ? "opc_selection_grow" : "opc_selection_shrink";
    const response = await sendSelectionMessage(tab.id, command);
    if (!response)
      throw new Error("Selection is not active on the page.");
    return { ok: true, moved: response.ok === true };
  }
  if (message.type === "panel_submit_annotation") {
    if (!tab.id)
      throw new Error("No active tab found");
    await submitPanelAnnotation(tab.id, message);
    return { ok: true };
  }
  if (message.type === "selection_pick") {
    const tabId = sender?.tab?.id;
    const session = selectionSessions.get(tabId);
    const scope = queueScopeForTab(tabId);
    const reposition = message.reposition === true && session?.phase === "locked" && session.scope === scope
      && !session.saving
      && ((session.element.tag === "region" && message.element?.tag === "region")
        || (!isAreaTag(session.element.tag) && !isAreaTag(message.element?.tag)));
    if (!scope || (session?.phase !== "hover" && !reposition) || !message.element?.rect)
      throw new Error("Start annotation mode before selecting a target.");
    session.phase = "locked";
    session.element = message.element;
    session.previewUrl = null;
    session.viewport = message.viewport;
    session.page = { url: sender.tab.url || "", title: sender.tab.title || "" };
    session.scope = scope;
    broadcastPanelChanged();
    session.capture = captureSelection(tabId, session).then((previewUrl) => {
      session.previewUrl = previewUrl;
    }).catch((error) => {
      if (selectionSessions.get(tabId) === session)
        warnExtension("Preview capture failed", { tabId, error: error.message });
    });
    await session.capture;
    return { ok: true, preview: Boolean(session.previewUrl) };
  }
  if (message.type === "selection_cancel" || message.type === "selection_exited") {
    const selectionTabId = sender?.tab?.id;
    if (selectionTabId !== undefined)
      selectionSessions.delete(selectionTabId);
    return { ok: true };
  }
  if (message.type === "close_session") {
    const sessionId = typeof message.sessionId === "string" ? message.sessionId : "";
    const baseUrl = typeof message.baseUrl === "string" ? message.baseUrl : "";
    if (!sessionId || !baseUrl)
      throw new Error("sessionId and baseUrl are required");
    try {
      await postJson(baseUrl, "/session/close", { sessionId });
    } catch (error) {
      const text = error instanceof Error ? error.message : String(error);
      if (/session deletion/i.test(text))
        throw new Error("This version of OpenCode does not support closing sessions from the extension. Close it in OpenCode instead.");
      if (error?.status === 404 || text === "Not found")
        throw new Error("This version of the opencode-annotate plugin cannot close sessions. Update it and restart OpenCode.");
      throw error;
    }
    logExtension("Closed OpenCode session", { sessionId, baseUrl });
    for (const [claimedTabId, claim] of Array.from(claimedTabs.entries())) {
      if (claim?.sessionId !== sessionId)
        continue;
      await disconnectTab({ id: claimedTabId }).catch(() => {});
    }
    return { ok: true };
  }
  if (message.type === "show_annotation_queue") {
    if (!tab.id)
      throw new Error("No active tab found");
    await injectConnectionOverlay(tab.id, true);
    return { ok: true, queued: annotationQueues.list(queueScopeForTab(tab.id)).length };
  }
  if (message.type === "remove_queued_annotation") {
    if (!tab.id)
      throw new Error("No active tab found");
    await annotationQueues.remove(queueScopeForTab(tab.id), message.id);
    await injectConnectionOverlay(tab.id, true);
    return { ok: true };
  }
  if (message.type === "clear_queue") {
    if (!tab.id)
      throw new Error("No active tab found");
    const scope = queueScopeForTab(tab.id);
    const hadEntries = annotationQueues.list(scope).length > 0;
    await annotationQueues.clear(scope);
    await injectConnectionOverlay(tab.id, hadEntries);
    return { ok: true };
  }
  if (message.type === "send_queued_annotations") {
    if (!tab.id)
      throw new Error("No active tab found");
    return await sendQueuedAnnotations(tab, { pageToast: Boolean(sender?.tab) });
  }
  if (message.type === "get_queue_for_copy") {
    if (!tab.id)
      throw new Error("No active tab found");
    const annotations = annotationQueues.list(queueScopeForTab(tab.id)).map(toQueueSummary);
    const screenshotsRetained = annotations.filter((entry) => entry.hasScreenshot).length;
    return { ok: true, annotations, screenshotsRetained };
  }
  const result = await startAnnotationMode(tab);
  if (tab.id && result?.queued > 0)
    await injectConnectionOverlay(tab.id, true);
  return { ok: true, cancelled: !!result?.cancelled, queued: result?.queued || 0 };
}
async function handleMessage(message, sender) {
  let tab = null;
  const fromPage = sender.tab?.id && !sender.tab.url?.startsWith(chrome.runtime.getURL(""));
  if (fromPage && ["panel_submit_annotation", "panel_reselect_element"].includes(message.type))
    tab = sender.tab;
  if (!tab && Number.isFinite(message?.tabId)) {
    try {
      tab = await chrome.tabs.get(message.tabId);
    } catch {
      tab = null;
    }
  }
  if (!tab && sender.tab?.id)
    tab = sender.tab;
  if (!tab)
    tab = await getActiveTab();
  try {
    return await runMessageAction(message, tab, sender);
  } catch (error) {
    const text = error instanceof Error ? error.message : String(error);
    if (message.type === "connect_tab_to_session") {
      warnExtension("Failed to connect tab to OpenCode session", {
        tabId: tab?.id,
        sessionId: message.session?.id,
        error: text
      });
    }
    if (tab?.id && !(fromPage && ["panel_submit_annotation", "panel_reselect_element", "selection_pick"].includes(message.type)))
      await showAnnotationError(tab.id, text).catch(() => {});
    return { ok: false, error: text };
  }
}
async function claimTabForSession(tab, session) {
  if (!tab.id)
    throw new Error("No active tab found");
  logExtension("Connecting tab to OpenCode session", {
    tabId: tab?.id,
    sessionId: session?.id,
    sessionLabel: sessionLabel(session),
    baseUrl: session?.baseUrl
  });
  await postJson(session.baseUrl, "/claim", claimRequestBody(tab.id, session.id));
  claimedTabs.set(tab.id, {
    sessionId: session.id,
    sessionLabel: sessionLabel(session),
    projectDirectory: session?.directory || "",
    agent: "opencode",
    baseUrl: session.baseUrl,
    origin: toOriginPattern(tab.url),
    extensionVersion,
    trackedSessionIds: []
  });
  await injectConnectionOverlay(tab.id);
  broadcastPanelChanged();
  monitor.ensure();
  logExtension("Connected tab to OpenCode session", {
    tabId: tab?.id,
    sessionId: session?.id,
    sessionLabel: sessionLabel(session),
    baseUrl: session?.baseUrl
  });
}
async function disconnectTab(tab) {
  if (!tab.id)
    return false;
  const claim = claimedTabs.get(tab?.id);
  if (!claim)
    return false;
  if (claim?.baseUrl && claim?.sessionId) {
    try {
      await postJson(claim.baseUrl, "/unclaim", claimRequestBody(tab.id, claim.sessionId));
    } catch (error) {
      warnExtension("Failed to clear upstream tab claim", {
        tabId: tab?.id,
        sessionId: claim?.sessionId,
        error: error instanceof Error ? error.message : String(error)
      });
    }
  }
  claimedTabs.delete(tab.id);
  await exitSelectionSession(tab.id);
  await removeConnectionOverlay(tab.id);
  broadcastPanelChanged();
  if (!claimedTabs.size())
    monitor.stop();
  logExtension("Disconnected tab from OpenCode session", {
    tabId: tab?.id,
    sessionId: claim?.sessionId
  });
  return true;
}
async function cropScreenshot(tabId, dataUrl, rect, viewport, padding = 12) {
  try {
    await chrome.scripting.executeScript({
      target: { tabId },
      world: "ISOLATED",
      files: ["injected/dom.js"]
    });
    const results = await chrome.scripting.executeScript({
      target: { tabId },
      world: "ISOLATED",
      func: (source, rectArg, viewportArg, pad) => globalThis.__opc_cropDataUrl(source, rectArg, viewportArg, pad),
      args: [dataUrl, rect, viewport, padding]
    });
    return results[0]?.result || null;
  } catch {
    return null;
  }
}
async function captureWithoutHighlight(tabId, windowId, session) {
  if (!await sendSelectionCommand(tabId, "opc_selection_hide_highlight"))
    throw new Error("The selection is unavailable. Select the target again.");
  await new Promise((resolve) => setTimeout(resolve, 60));
  try {
    if (selectionSessions.get(tabId) !== session || !(await chrome.tabs.get(tabId)).active)
      throw new Error("Return to the selected page to capture it.");
    return await captureVisibleTabWithTimeout(windowId);
  } finally {
    if (selectionSessions.get(tabId) === session)
      await sendSelectionCommand(tabId, "opc_selection_show_highlight");
  }
}
async function captureVisibleTabWithTimeout(windowId, timeoutMs = 1e4) {
  let timer = null;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error("Screenshot capture timed out. The tab may have navigated. Reconnect and try again.")), timeoutMs);
  });
  try {
    return await Promise.race([chrome.tabs.captureVisibleTab(windowId, { format: "png" }), timeout]);
  } finally {
    if (timer)
      clearTimeout(timer);
  }
}
async function startAnnotationMode(tabOverride) {
  const tab = tabOverride?.id ? tabOverride : await getActiveTab();
  if (!tab?.id || !tab.windowId)
    throw new Error("No active tab found");
  const claim = claimedTabs.get(tab.id);
  if (!claim?.baseUrl || !claim?.sessionId) {
    throw new Error("Tab is not connected to an OpenCode instance");
  }
  try {
    await postJson(claim.baseUrl, "/claim", claimRequestBody(tab.id, claim.sessionId, claim));
  } catch (error) {
    warnExtension("Failed to refresh upstream tab claim before annotating", {
      tabId: tab.id,
      sessionId: claim.sessionId,
      error: error instanceof Error ? error.message : String(error)
    });
  }
  logExtension("Starting annotation queue mode", {
    tabId: tab.id,
    windowId: tab.windowId,
    url: tab.url,
    title: tab.title
  });
  let queued = 0;
  for (;;) {
    const picked = await runAnnotationPicker(tab.id);
    if (!picked || picked.cancelled === true)
      break;
    logExtension("Capturing annotation screenshot", { tabId: tab.id, windowId: tab.windowId });
    const screenshot = await captureVisibleTabWithTimeout(tab.windowId);
    const cropped = await cropScreenshot(tab.id, screenshot, picked.element?.rect, picked.viewport);
    const dataUrl = cropped || screenshot;
    logExtension("Captured annotation screenshot", {
      tabId: tab.id,
      cropped: !!cropped,
      bytesApprox: Math.round(dataUrl.length * 3 / 4)
    });
    try {
      await annotationQueues.add(claim.sessionId, {
        comment: picked.comment || "",
        targetMode: normalizeTargetMode(picked.targetMode),
        page: {
          url: tab.url || "",
          title: tab.title || ""
        },
        element: picked.element,
        viewport: picked.viewport,
        screenshot: {
          mime: "image/png",
          dataUrl
        },
        createdAt: Date.now()
      });
    } catch (error) {
      const text = error instanceof Error ? error.message : String(error);
      warnExtension("Failed to persist annotation queue", { tabId: tab.id, error: text });
      await showAnnotationError(tab.id, "Annotation queue is full - send or remove queued annotations");
      break;
    }
    queued += 1;
    logExtension("Annotation queued", {
      tabId: tab.id,
      selector: picked.element?.selector,
      commentLength: (picked.comment || "").length,
      queued
    });
    await injectConnectionOverlay(tab.id, true);
    if (picked.finish === true)
      break;
  }
  return { cancelled: false, queued };
}
chrome.tabs.onRemoved.addListener((tabId) => {
  selectionSessions.delete(tabId);
  claimedTabs.delete(tabId);
  if (!claimedTabs.size())
    monitor.stop();
});
chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  if (changeInfo.status === "loading" && selectionSessions.delete(tabId))
    broadcastPanelChanged();
  if (changeInfo.status !== "complete")
    return;
  const claim = claimedTabs.get(tabId);
  if (!claim)
    return;
  const nextOrigin = toOriginPattern(tab?.url);
  if (nextOrigin && claim.origin && nextOrigin !== claim.origin) {
    disconnectTab({ ...tab, id: tabId }).catch(() => {});
    return;
  }
  if (SIDE_PANEL_SUPPORTED) {
    removeConnectionOverlay(tabId);
    broadcastPanelChanged();
    return;
  }
  injectConnectionOverlay(tabId);
});
chrome.tabs.onActivated.addListener(({ tabId }) => {
  if (SIDE_PANEL_SUPPORTED) {
    broadcastPanelChanged();
    return;
  }
  const claim = claimedTabs.get(tabId);
  if (claim)
    injectConnectionOverlay(tabId);
});
async function restoreClaimState() {
  await claimedTabs.restore();
  await annotationQueues.restore();
  sweepOrphanQueuedScreenshots().catch(() => {});
  for (const [tabId, claim] of Array.from(claimedTabs.entries())) {
    try {
      const tab = await chrome.tabs.get(tabId);
      const nextOrigin = toOriginPattern(tab?.url);
      if (!nextOrigin || claim.origin && nextOrigin !== claim.origin) {
        claimedTabs.delete(tabId);
        continue;
      }
      await injectConnectionOverlay(tabId);
    } catch {
      claimedTabs.delete(tabId);
    }
  }
  broadcastPanelChanged();
  if (claimedTabs.size())
    monitor.ensure();
}
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (!isSupportedMessage(message))
    return false;
  handleMessage(message, sender).then((response) => {
    if (BROADCAST_MESSAGE_TYPES.has(message.type))
      broadcastPanelChanged();
    sendResponse(response);
  }).catch((error) => {
    sendResponse({ ok: false, error: error instanceof Error ? error.message : String(error) });
  });
  return true;
});
chrome.commands?.onCommand.addListener(async (command) => {
  try {
    const tab = await getActiveTab();
    if (!tab?.id)
      throw new Error("No active tab found");
    if (SIDE_PANEL_SUPPORTED) {
      await chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(() => {});
      await chrome.sidePanel.open({ windowId: tab.windowId });
    } else {
      const { sessions, context } = await requestSessionState();
      await showSessionPicker(tab.id, sessions, context, claimedTabs.get(tab.id)?.sessionId);
    }
    if (command === "annotate-element") {
      setTimeout(() => {
        startSelectionSession(tab.id).then(broadcastPanelChanged).catch((error) => {
          warnExtension("Shortcut could not start selection", {
            tabId: tab.id,
            error: error instanceof Error ? error.message : String(error)
          });
        });
      }, 250);
    }
    logExtension("Keyboard shortcut used", { command, tabId: tab.id });
  } catch (error) {
    warnExtension("Keyboard shortcut failed", {
      command,
      error: error instanceof Error ? error.message : String(error)
    });
  }
});
chrome.action.onClicked.addListener(async (clickedTab) => {
  if (SIDE_PANEL_SUPPORTED) {
    try {
      await chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true });
      await chrome.sidePanel.open({ windowId: clickedTab.windowId });
    } catch (error) {
      warnExtension("Failed to open side panel", {
        error: error instanceof Error ? error.message : String(error)
      });
    }
    return;
  }
  try {
    const tab = clickedTab?.id ? clickedTab : await getActiveTab();
    if (!tab.id)
      throw new Error("No active tab found");
    await ensureSiteAccess(tab);
    const { sessions, context } = await requestSessionState();
    await showSessionPicker(tab.id, sessions, context, claimedTabs.get(tab.id)?.sessionId);
    logExtension(sessions.length ? "Session picker shown" : "OpenCode setup help shown", undefined);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    warnExtension("Failed to show session picker", { error: message });
    const tab = await getActiveTab().catch(() => null);
    if (tab?.id)
      await showAnnotationError(tab.id, message).catch(() => {});
  }
});
if (SIDE_PANEL_SUPPORTED) {
  chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch((error) => {
    warnExtension("Failed to set side panel behavior", {
      error: error instanceof Error ? error.message : String(error)
    });
  });
}
restoreClaimState().catch((error) => {
  warnExtension("Failed to restore tab claims", { error: error instanceof Error ? error.message : String(error) });
});
