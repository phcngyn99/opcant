const state = {
  loading: true,
  queueOpen: true,
  historyOpen: true,
  queueShots: {},
  editingQueueId: null,
  editHeight: 0,
  lightbox: null,
  editComment: "",
  tab: null,
  claim: null,
  activity: null,
  activityClaim: null,
  activityFresh: false,
  activityFreshTimer: null,
  lastSignature: null,
  queue: [],
  history: [],
  done: [],
  doneOpen: true,
  openAttemptId: null,
  doneShots: {},
  doneShotErrors: {},
  editingDoneId: null,
  editingDoneEntryId: null,
  editDonePrompt: "",
  focusDoneEdit: false,
  doneBusy: false,
  selection: null,
  sessions: null,
  sessionsContext: null,
  fetchingSessions: false,
  fetchingSessionsStarted: false,
  activeProject: "",
  searchQuery: "",
  showAllProjects: false,
  chipFit: null,
  animateChips: false,
  animateChipsTimer: null,
  animateList: false,
  animateListTimer: null,
  lastView: null,
  pending: false,
  connectingId: null,
  sendFailed: null,
  copying: false,
  toast: null,
  toastTimer: null
};

let permissionRequests = [];
let permissionScope = "";
let permissionBusy = false;

const app = document.body;

function h(tag, props = {}, children = []) {
  const node = document.createElement(tag);
  if (props.text !== undefined)
    node.textContent = props.text;
  if (props.className)
    node.className = props.className;
  if (props.disabled)
    node.disabled = true;
  if (props.checked !== undefined)
    node.checked = Boolean(props.checked);
  if (props.attrs) {
    for (const [key, value] of Object.entries(props.attrs)) {
      if (value === false || value === null || value === undefined) {
        node.removeAttribute(key);
        continue;
      }
      node.setAttribute(key, value === true ? "" : String(value));
    }
  }
  if (props.on) {
    for (const [event, handler] of Object.entries(props.on))
      node.addEventListener(event, handler);
  }
  for (const child of children) {
    if (child)
      node.appendChild(child);
  }
  return node;
}


const ICON_PATHS = {
  refresh: '<path d="M10 6a4 4 0 1 1-1.17-2.83M10 1.5V3.5H8"/>',
  crosshair: '<circle cx="6" cy="6" r="3.2"/><path d="M6 .8v2.4M6 8.8v2.4M.8 6h2.4M8.8 6h2.4"/>',
  send: '<path d="M11 1L1 5.5l3.5 2L6 11l5-10z"/><path d="M4.5 7.5L11 1"/>',
  check: '<path d="M2 6.4l2.6 2.6L10 3.4"/>',
  trash: '<path d="M1.8 3.2h8.4M4.4 3.2V2.2h3.2v1M2.8 3.2l.5 6.8h5.4l.5-6.8M4.9 5.4v2.8M7.1 5.4v2.8"/>',
  plug: '<path d="M4.2 1.2v2.6M7.8 1.2v2.6M2.6 3.8h6.8v1.8a3.4 3.4 0 0 1-6.8 0V3.8zM6 9v1.8"/>',
  sun: '<circle cx="6" cy="6" r="2.4"/><path d="M6 .6v1.6M6 9.8v1.6M.6 6h1.6M9.8 6h1.6M2.2 2.2l1.1 1.1M8.7 8.7l1.1 1.1M9.8 2.2L8.7 3.3M3.3 8.7L2.2 9.8"/>',
  moon: '<path d="M9.6 7.4A4.2 4.2 0 0 1 4.6 2.4a4.6 4.6 0 1 0 5 5z"/>',
  auto: '<circle cx="6" cy="6" r="4.6"/><path d="M6 1.4v9.2" /><path d="M6 1.4a4.6 4.6 0 0 1 0 9.2z" fill="currentColor" stroke="none"/>',
  spinner: '<circle cx="6" cy="6" r="4.4" stroke-dasharray="18 8" stroke-linecap="round"/>',
  alert: '<path d="M6 1.4L11 10.6H1z"/><path d="M6 4.6v2.6M6 8.6v.1"/>',
  dash: '<path d="M2.4 6h7.2"/>',
  chevron: '<path d="M3 4.5L6 7.5L9 4.5"/>',
  clock: '<circle cx="6" cy="6" r="4.6"/><path d="M6 3.4V6l1.8 1.2"/>',
  dot: '<circle cx="6" cy="6" r="2"/>',
  back: '<path d="M10 6H2M5.2 2.8L2 6l3.2 3.2"/>',
  more: '<circle cx="2.6" cy="6" r=".9"/><circle cx="6" cy="6" r=".9"/><circle cx="9.4" cy="6" r=".9"/>',
  copy: '<rect x="3.5" y="3.5" width="7" height="7" rx="1.2"/><path d="M8.5 3.5v-1a1 1 0 0 0-1-1h-5a1 1 0 0 0-1 1v5a1 1 0 0 0 1 1h1"/>',
  pencil: '<path d="m2 8.7-.5 2 2-.5 6.7-6.7-1.5-1.5L2 8.7z"/><path d="m7.8 2.9 1.5 1.5"/>'
};

function icon(name, size = 14) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 12 12");
  svg.setAttribute("width", String(size));
  svg.setAttribute("height", String(size));
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("class", "ic");
  svg.innerHTML = ICON_PATHS[name] || "";
  return svg;
}



const ANIMALS = [
  "🦊","🐼","🦉","🐙","🦁","🐨","🐸","🦄","🐝","🦕",
  "🐳","🦔","🐧","🦩","🐢","🦋","🐺","🦖","🐬","🦥",
  "🐘","🦒","🐇","🐿️","🦌","🐑","🐎","🦜","🐠","🦀"
];

function sessionIcon(id) {
  const text = typeof id === "string" ? id : "";
  let hash = 0;
  for (let i = 0; i < text.length; i++)
    hash = (hash * 31 + text.charCodeAt(i)) >>> 0;
  return ANIMALS[hash % ANIMALS.length];
}

const AGENTS = {
  opencode: { label: "OpenCode", icon: "opencode", closable: true }
};

function agentOf(agent) {
  return AGENTS[agent] || AGENTS.opencode;
}

function agentLabel(agent) {
  return agentOf(agent).label;
}


function toast(kind, text, ttl = 4500) {
  state.toast = { kind, text };
  render();
  if (state.toastTimer)
    clearTimeout(state.toastTimer);
  state.toastTimer = setTimeout(() => {
    state.toast = null;
    render();
  }, ttl);
}

async function currentTab() {
  const win = await chrome.windows.getCurrent();
  const [tab] = await chrome.tabs.query({ active: true, windowId: win.id });
  return tab || null;
}

async function sendPanelMessage(payload) {
  const tab = await currentTab();
  return chrome.runtime.sendMessage({ ...payload, tabId: tab?.id });
}

async function ensureOriginAccess() {
  const requested = await chrome.permissions.request({ origins: ["<all_urls>"] });
  if (!requested)
    throw new Error("Site access was denied. The extension needs access to pages to select elements and capture screenshots.");
}

function startQueueEdit(entry) {
  const node = document.querySelector(`[data-queue-id="${entry.id}"]`);
  const height = node ? Math.round(node.getBoundingClientRect().height) : 0;
  state.editingQueueId = entry.id;
  state.editComment = typeof entry.comment === "string" ? entry.comment : "";
  state.editHeight = height;
  state.focusEdit = true;
  render();
}

function cancelQueueEdit() {
  if (state.editTimer)
    clearTimeout(state.editTimer);
  state.editTimer = null;
  state.editingQueueId = null;
  state.editComment = "";
  render();
}

let queueEditSave = Promise.resolve();

async function saveQueueEdit(finish = true) {
  const id = state.editingQueueId;
  const comment = state.editComment;
  const tabId = state.tab?.id;
  const entry = state.queue.find((item) => item.id === id);
  if (!id || !entry)
    return true;
  const save = async () => {
    if (comment !== entry.comment) {
      const response = await chrome.runtime.sendMessage({ type: "update_queue", tabId, id, comment });
      if (!response?.ok || response.updated === false)
        throw new Error(response?.error || "Could not save");
      entry.comment = comment;
    }
  };
  queueEditSave = queueEditSave.catch(() => {}).then(save);
  try {
    await queueEditSave;
    if (state.editingQueueId !== id || state.editComment !== comment)
      return true;
    if (finish) {
      state.editingQueueId = null;
      state.editComment = "";
      render();
    }
    return true;
  } catch (error) {
    toast("error", error instanceof Error ? error.message : "Could not save");
    return false;
  }
}

const sentPreviews = new Map();

async function loadQueueShots() {
  const wanted = state.queue.filter((entry) => entry?.hasScreenshot && entry.id && !state.queueShots[entry.id]);
  if (!wanted.length)
    return;
  try {
    const response = await sendPanelMessage({ type: "queue_shots" });
    if (!response?.ok || !response.shots)
      return;
    let changed = false;
    for (const entry of wanted) {
      const shot = response.shots[entry.id];
      if (shot && state.queueShots[entry.id] !== shot) {
        state.queueShots[entry.id] = shot;
        changed = true;
      }
    }
    if (changed)
      render();
  } catch {}
}

async function refreshState() {
  try {
    const tab = await currentTab();
    if (tab?.id) {
      const response = await chrome.runtime.sendMessage({
        type: "panel_get_state",
        tabId: tab.id,
        editingQueued: state.queue.some((entry) => entry.id === state.editingQueueId && entry.waitingToSend)
      });
      if (response?.ok) {
        const hadClaim = Boolean(state.claim);
        const previousActivityState = state.activity?.state || null;
        state.tab = response.tab;
        state.claim = response.claim;
        state.activity = response.activity || null;
        state.queue = Array.isArray(response.queue) ? response.queue : [];
        state.history = Array.isArray(response.history) ? response.history : [];
        state.done = Array.isArray(response.done) ? response.done : [];
        if (!state.queue.length) {
          state.sendFailed = null;
          state.queueShots = {};
        }
        state.selection = response.selection;
        if (permissionScope !== currentPermissionScope())
          void refreshPermissions();
        if (hadClaim && !response.claim && !state.fetchingSessions)
          void fetchSessions();
        applyActivityChange(previousActivityState);
        void loadQueueShots();
      }
    }
  } catch {}
  state.loading = false;
  syncActivityStream();
  syncActivityTitle();
  const signature = stateSignature();
  if (signature === state.lastSignature) {
    updateActivityClock();
  } else {
    state.lastSignature = signature;
    render();
  }
}

function stateSignature() {
  const claim = state.claim;
  return JSON.stringify({
    tab: state.tab?.id ?? null,
    claim: claim ? [claim.sessionId, claim.sessionLabel, claim.agent, claim.projectDirectory] : null,
    activity: state.activity
      ? [state.activity.state, state.activity.since, state.activity.detail]
      : null,
    queue: state.queue,
    history: state.history,
    done: state.done,
    selection: state.selection,
    sendFailed: state.sendFailed
  });
}

function applyActivityChange(previousState) {
  const nextState = state.activity?.state || null;
  const claimKey = state.claim?.sessionId || null;
  const firstRead = claimKey !== state.activityClaim;
  state.activityClaim = claimKey;
  if (firstRead || nextState === previousState)
    return;
  const noteworthy = nextState === "done" || nextState === "failed";
  if (!noteworthy)
    return;
  if (state.activityFreshTimer)
    clearTimeout(state.activityFreshTimer);
  state.activityFresh = true;
  state.activityFreshTimer = setTimeout(() => {
    state.activityFresh = false;
  }, 400);

}

async function disconnectTab() {
  try {
    const response = await sendPanelMessage({ type: "disconnect_tab" });
    if (!response?.ok) {
      toast("error", response?.error || "Failed to disconnect");
      return;
    }
    render();
  } catch (error) {
    toast("error", error?.message || String(error));
  }
}

async function startAnnotationOnTab(tabId) {
  const response = await chrome.runtime.sendMessage({ type: "panel_start_annotation", tabId });
  if (!response?.ok)
    throw new Error(response?.error || "Failed to start selection");
}

async function startAnnotation() {
  try {
    await ensureOriginAccess();
    const tab = await currentTab();
    await startAnnotationOnTab(tab?.id);
  } catch (error) {
    toast("error", error?.message || String(error));
  }
  render();
}

async function cancelSelection() {
  try {
    const response = await sendPanelMessage({ type: "panel_cancel_selection" });
    if (!response?.ok) {
      toast("error", response?.error || "Failed to cancel selection");
      return;
    }
    state.selection = null;
    render();
  } catch (error) {
    toast("error", error?.message || String(error));
  }
}

async function reselectElement() {
  if (state.pending)
    return;
  try {
    const response = await sendPanelMessage({ type: "panel_reselect_element" });
    if (!response?.ok) {
      toast("error", response?.error || "Failed to reselect");
      return;
    }
    if (state.selection)
      state.selection = { phase: "hover", element: null, viewport: null };
    render();
  } catch (error) {
    toast("error", error?.message || String(error));
  }
}

async function sendQueue(event) {
  const launchPlane = event?.currentTarget?.classList.contains("send");
  if (state.pending)
    return;
  if (!todoEntries().length) {
    toast("error", "No queued annotations to send");
    return;
  }
  state.pending = true;
  render();
  try {
    clearTimeout(state.editTimer);
    state.editTimer = null;
    if (!await saveQueueEdit() || !await queueEditSave.then(() => true, () => false))
      return;
    await loadQueueShots();
    const previews = { ...state.queueShots };
    if (launchPlane)
      flySendPlane();
    const response = await sendPanelMessage({ type: "send_queued_annotations" });
    for (const entry of response?.history?.snapshots?.slice(0, response.sent) || []) {
      if (previews[entry.id])
        sentPreviews.set(entry.id, previews[entry.id]);
    }
    while (sentPreviews.size > 12)
      sentPreviews.delete(sentPreviews.keys().next().value);
    if (response?.ok) {
      state.sendFailed = null;
    } else {
      state.sendFailed = {
        sent: response?.sent || 0,
        failed: response?.failed || state.queue.length,
        error: response?.error || "Failed to send annotations"
      };
    }
  } catch (error) {
    state.sendFailed = { sent: 0, failed: state.queue.length, error: error?.message || String(error) };
  } finally {
    state.pending = false;
    render();
    refreshState();
  }
}

async function clearQueue() {
  try {
    const response = await sendPanelMessage({ type: "clear_queue", todoOnly: true });
    if (!response?.ok) {
      toast("error", response?.error || "Failed to clear queue");
      return;
    }
    state.sendFailed = null;
    await refreshState();
  } catch (error) {
    toast("error", error?.message || String(error));
  }
}

async function removeQueued(id) {
  try {
    const response = await sendPanelMessage({ type: "remove_queued_annotation", id });
    if (!response?.ok)
      toast("error", response?.error || "Failed to remove annotation");
    else
      await refreshState();
  } catch (error) {
    toast("error", error?.message || String(error));
  }
}

function asText(value, fallback = "") {
  if (typeof value === "string")
    return value;
  if (value === null || value === undefined)
    return fallback;
  return String(value);
}

function formatRect(rect) {
  if (!rect || typeof rect !== "object")
    return "";
  const x = rect.x ?? rect.left ?? "";
  const y = rect.y ?? rect.top ?? "";
  const width = rect.width ?? "";
  const height = rect.height ?? "";
  if (x === "" && y === "" && width === "" && height === "")
    return "";
  return `x=${x}, y=${y}, width=${width}, height=${height}`;
}

function formatAnnotationBlock(entry, index, total) {
  const element = entry?.element || {};
  const page = entry?.page || {};
  const comment = asText(entry?.comment, "");
  const lines = [];
  lines.push(`## Annotation ${index + 1}/${total}`);
  lines.push("");
  lines.push(`Comment: ${comment || "(no comment)"}`);
  lines.push(`Page: ${asText(page.title, "(untitled)")}`);
  lines.push(`URL: ${asText(page.url, "")}`);
  lines.push(`Selector: ${asText(element.selector, "")}`);
  if (element.domPath)
    lines.push(`DOM path: ${element.domPath}`);
  lines.push(`Tag: ${asText(element.tag, "")}`);
  lines.push(`Role: ${asText(element.role, "")}`);
  lines.push(`Text: ${asText(element.text, "")}`);
  lines.push(`Aria-label: ${element.ariaLabel ?? ""}`);
  lines.push(`Id: ${element.id ?? ""}`);
  const rect = formatRect(element.rect);
  if (rect)
    lines.push(`Rect: ${rect}`);
  lines.push(`Class: ${asText(element.className, "")}`);
  lines.push(`Screenshot: ${entry?.hasScreenshot ? "retained in queue for retry (not embedded in clipboard)" : "none"}`);
  return lines.join("\n");
}

function formatUnsentMarkdown(entries) {
  const list = Array.isArray(entries) ? entries : [];
  const screenshotsRetained = list.filter((entry) => entry?.hasScreenshot).length;
  const header = [
    `# Unsent annotations (${list.length}), paste into your chat`,
    screenshotsRetained
      ? `${screenshotsRetained} screenshot(s) retained in queue for retry (screenshots are not embedded in clipboard).`
      : "No screenshots retained for these annotations.",
    ""
  ].join("\n");
  const blocks = list.map((entry, index) => formatAnnotationBlock(entry, index, list.length));
  return `${header}\n${blocks.join("\n\n---\n\n")}\n`;
}

async function copyTextToClipboard(text) {
  if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return;
    } catch {}
  }
  const textarea = document.createElement("textarea");
  textarea.value = text;
  textarea.setAttribute("readonly", "");
  textarea.style.position = "fixed";
  textarea.style.top = "-9999px";
  textarea.style.opacity = "0";
  document.body.appendChild(textarea);
  textarea.focus();
  textarea.select();
  try {
    const ok = document.execCommand("copy");
    if (!ok)
      throw new Error("Copy command failed");
  } finally {
    textarea.remove();
  }
}

async function getCopyEntries() {
  try {
    const response = await sendPanelMessage({ type: "get_queue_for_copy" });
    if (response?.ok && Array.isArray(response.annotations) && response.annotations.length)
      return response.annotations;
  } catch {}
  return Array.isArray(state.queue) ? state.queue : [];
}

async function copyUnsent() {
  if (state.copying)
    return;
  const entries = await getCopyEntries();
  if (!entries.length) {
    toast("error", "No queued annotations to copy");
    return;
  }
  state.copying = true;
  render();
  try {
    await copyTextToClipboard(formatUnsentMarkdown(entries));
    toast("success", entries.length === 1 ? "Copied 1 annotation" : `Copied ${entries.length} annotations`);
  } catch (error) {
    toast("error", error?.message ? `Copy failed: ${error.message}` : "Copy failed. Select and copy manually.");
  }
  state.copying = false;
  render();
}

async function copySingle(id) {
  if (state.copying)
    return;
  const entries = await getCopyEntries();
  const entry = entries.find((item) => item?.id === id) || entries[0];
  if (!entry) {
    toast("error", "No queued annotations to copy");
    return;
  }
  state.copying = true;
  render();
  try {
    await copyTextToClipboard(formatUnsentMarkdown([entry]));
    toast("success", "Copied 1 annotation");
  } catch (error) {
    toast("error", error?.message ? `Copy failed: ${error.message}` : "Copy failed. Select and copy manually.");
  }
  state.copying = false;
  render();
}

function projectNameFor(directory) {
  const segments = (directory || "").split("/").filter(Boolean);
  return segments.length ? segments[segments.length - 1] : directory || "Unknown project";
}

function projectHue(directory) {
  let hash = 2166136261;
  for (const ch of directory || "")
    hash = Math.imul(hash ^ ch.charCodeAt(0), 16777619);
  return Math.round(((hash >>> 0) * 137.508) % 360);
}

function formatRelative(ts) {
  const value = Number(ts);
  if (!Number.isFinite(value) || value <= 0)
    return "";
  const diff = Date.now() - value;
  if (diff < 0)
    return "now";
  const minutes = Math.floor(diff / 60000);
  if (minutes < 1)
    return "now";
  if (minutes < 60)
    return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24)
    return `${hours}h`;
  const days = Math.floor(hours / 24);
  if (days < 7)
    return `${days}d`;
  return new Date(value).toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

function toastNode() {
  return h("div", {
    className: `inline-notice ${state.toast.kind}`,
    text: state.toast.text,
    attrs: { role: state.toast.kind === "error" ? "alert" : "status" }
  });
}

function currentPermissionScope() {
  return state.claim && state.tab ? `${state.tab.id}:${state.claim.sessionId}` : "";
}

async function refreshPermissions() {
  const scope = currentPermissionScope();
  if (!scope || permissionBusy || document.hidden)
    return;
  const { id: tabId } = state.tab;
  const { sessionId } = state.claim;
  try {
    const response = await chrome.runtime.sendMessage({ type: "panel_permissions", tabId, sessionId });
    if (!response?.ok || scope !== currentPermissionScope() || permissionBusy)
      return;
    const requests = Array.isArray(response.requests) ? response.requests : [];
    if (scope !== permissionScope || JSON.stringify(requests) !== JSON.stringify(permissionRequests)) {
      permissionScope = scope;
      permissionRequests = requests;
      render();
    }
  } catch {}
}

async function replyToPermission(requestId, decision) {
  if (permissionBusy || permissionScope !== currentPermissionScope())
    return;
  const { id: tabId } = state.tab;
  const { sessionId } = state.claim;
  permissionBusy = true;
  render();
  try {
    const response = await chrome.runtime.sendMessage({
      type: "panel_permission_reply", tabId, sessionId, requestId, decision
    });
    if (!response?.ok)
      throw new Error(response?.error || "Could not send permission reply.");
    permissionRequests = permissionRequests.filter((request) => request.id !== requestId);
  } catch (error) {
    toast("error", error.message);
  } finally {
    permissionBusy = false;
    render();
    void refreshPermissions();
  }
}

function permissionNode() {
  const request = permissionScope === currentPermissionScope() ? permissionRequests[0] : null;
  if (!request)
    return null;
  return h("section", { className: "card permission-card", attrs: { "aria-label": "OpenCode permission request" } }, [
    h("div", { className: "title", text: "Allow access?" }),
    h("div", { className: "permission-detail", text: [request.action, ...(request.resources || []), request.message].filter(Boolean).join("\n") }),
    h("div", { className: "row" }, [
      h("button", { className: "btn", text: "Deny", disabled: permissionBusy,
        on: { click: () => replyToPermission(request.id, "reject") } }),
      h("button", { className: "btn primary", text: "Allow once", disabled: permissionBusy,
        on: { click: () => replyToPermission(request.id, "once") } })
    ])
  ]);
}

function actionNode() {
  const selection = state.selection;
  if (selection?.phase === "hover") {
    return h("div", { className: "picking capture-action" }, [
      h("button", {
        className: "btn picking-done",
        text: "Done",
        attrs: { type: "button", "aria-label": "Done picking", title: "Done" },
        on: { click: cancelSelection }
      })
    ]);
  }
  if (selection)
    return null;
  return h("div", { className: "row" }, [
    h("button", {
      className: "btn grow capture-action primary",
      attrs: { type: "button" },
      on: { click: startAnnotation }
    }, [icon("crosshair"), h("span", { text: "Pick" })])
  ]);
}

let panelVersion = chrome.runtime.getManifest?.().version || "";

function versionNode() {
  return panelVersion ? h("small", {
    className: "panel-version",
    text: `v${panelVersion}`,
    attrs: { "aria-label": `Anno Pro Max version ${panelVersion}` }
  }) : null;
}

function sendBarNode() {
  const count = todoEntries().length;
  const label = state.pending ? "Sending…" : "Send";
  return h("div", { className: "send-bar" }, [
    h("button", {
      className: "btn full send",
      attrs: { type: "button", title: `Send ${count} ${count === 1 ? "annotation" : "annotations"}` },
      disabled: !count || state.pending,
      on: { click: sendQueue }
    }, [h("span", { text: label })]),
    versionNode()
  ]);
}

function startDoneEdit(attempt, entry) {
  state.editingDoneId = attempt.attemptId;
  state.editingDoneEntryId = entry.id;
  state.editDonePrompt = entry.comment || "";
  state.focusDoneEdit = true;
  const key = `${attempt.attemptId}:${entry.id}`;
  if (!state.doneShots[key]) {
    void sendPanelMessage({ type: "done_shots", attemptId: attempt.attemptId }).then((response) => {
      if (response?.ok && response.shots?.[entry.id]) {
        state.doneShots[key] = response.shots[entry.id];
        render();
      } else {
        state.doneShotErrors[key] = true;
        render();
        toast("error", "Original screenshot is unavailable");
      }
    }).catch(() => {
      state.doneShotErrors[key] = true;
      render();
      toast("error", "Original screenshot is unavailable");
    });
  }
  render();
}

function cancelDoneEdit() {
  if (state.doneBusy)
    return;
  state.editingDoneId = null;
  state.editingDoneEntryId = null;
  state.editDonePrompt = "";
  render();
}

async function resendDone() {
  if (state.doneBusy || !state.editDonePrompt.trim())
    return;
  state.doneBusy = true;
  render();
  try {
    const response = await sendPanelMessage({
      type: "resend_done_annotation",
      attemptId: state.editingDoneId,
      entryId: state.editingDoneEntryId,
      comment: state.editDonePrompt
    });
    if (!response?.ok)
      throw new Error(response?.error || "Could not resend annotation");
    state.editingDoneId = null;
    state.editingDoneEntryId = null;
    state.editDonePrompt = "";
    toast("success", response.waiting ? "Annotation queued" : "Annotation resent");
  } catch (error) {
    toast("error", error instanceof Error ? error.message : "Could not resend annotation");
  } finally {
    state.doneBusy = false;
    await refreshState();
  }
}

function doneEditButton(attempt, entry) {
  return h("button", {
    className: "icon-btn",
    attrs: {
      type: "button",
      "aria-label": `Edit prompt for ${entry.tag || "annotation"}`,
      title: "Edit prompt"
    },
    on: { click: () => startDoneEdit(attempt, entry) }
  }, [icon("pencil")]);
}

function annotationCards(attempt) {
  const snapshots = Array.isArray(attempt.snapshots) ? attempt.snapshots : [];
  if (attempt.status !== "sent" || snapshots.length <= 1)
    return [{ attempt, snapshots, singleRecord: true }];
  return snapshots.map((entry) => ({
    attempt,
    snapshots: [entry],
    singleRecord: false
  }));
}

function recentDoneRecords(records) {
  return records.slice().sort((a, b) => b.completedAt - a.completedAt).flatMap(annotationCards).slice(0, 10);
}

function doneNode() {
  const done = recentDoneRecords(state.done);
  const root = h("div", { className: "section done-section" });
  root.appendChild(h("div", { className: "section-head" }, [
    sectionToggleNode("done", state.doneOpen !== false),
    h("div", { className: "title grow" }, [
      h("span", { text: "Done" }),
      h("span", { className: "count quiet", text: String(done.length) })
    ]),
    h("button", {
      className: "btn small ghost",
      text: "Clear",
      attrs: { type: "button", title: "Clear completed annotations", "aria-label": "Clear completed annotations" },
      disabled: !done.length || state.doneBusy,
      on: { click: () => clearHistory(true) }
    })
  ]));
  if (!done.length) {
    root.appendChild(h("div", { className: `section-empty${state.doneOpen === false ? " collapsed" : ""}`, text: "We're good", attrs: { role: "status" } }));
    return root;
  }
  const list = h("div", { className: `list cards${state.doneOpen === false ? " collapsed" : ""}`, attrs: { "data-task-scroll": "done", tabindex: 0, role: "region", "aria-label": "Done tasks" } });
  for (const { attempt, snapshots, singleRecord } of done) {
    const editing = state.editingDoneId === attempt.attemptId && snapshots.some((entry) => entry.id === state.editingDoneEntryId);
    const row = h("div", { className: "history-item done-item", attrs: motionCardAttrs("done", snapshots.map((entry) => entry.id)) }, [
      !editing && snapshots.length ? doneEditButton(attempt, snapshots[0]) : h("span"),
      h("div", { className: "history-content" }, [
        historySummaryNode(historySummary(snapshots, attempt.totalCount), false),
        h("div", { className: "history-meta", text: historyMetaText({ ...attempt, totalCount: snapshots.length }, "sent", { label: "Done", mark: "✓" }, null) })
      ]),
      editing || singleRecord ? historyDismissNode(historySummary(snapshots, attempt.totalCount), attempt, editing) : h("span"),
      editing ? h("div", { className: "sent-details", attrs: { role: "region", "aria-label": "Done annotation details" } }, snapshots.map((entry) => {
        const key = `${attempt.attemptId}:${entry.id}`;
        const editing = state.editingDoneId === attempt.attemptId && state.editingDoneEntryId === entry.id;
        if (!editing)
          return null;
        return h("div", { className: "sent-detail done-detail" }, [
          editing && state.doneShots[key] ? sentPreviewNode(state.doneShots[key], "Enlarge original screenshot") : null,
          editing
            ? donePromptEditor(entry)
            : null,
          editing && state.doneShotErrors[key]
            ? h("div", { className: "done-shot-error", text: "Original screenshot unavailable. Resend is disabled." , attrs: { role: "status" } })
            : null,
          editing
            ? h("button", {
              className: "btn full done-resend",
              text: state.doneBusy ? "Resending…" : "Resend",
              attrs: {
                type: "button",
                "aria-label": "Resend edited prompt with original screenshot",
                title: "Resend edited prompt with original screenshot"
              },
              disabled: state.doneBusy || !state.editDonePrompt.trim() || !state.doneShots[key],
              on: { click: resendDone }
            })
            : null
        ]);
      })) : null
    ]);
    list.appendChild(row);
  }
  root.appendChild(list);
  return root;
}

function selectionNode() {
  const selection = state.selection;
  if (!selection)
    return null;
  if (selection.phase !== "locked")
    return null;
  const root = h("div", { className: "card" });
  const info = selection.element || {};
  const label = info.tag === "viewport" ? "Full screen" : info.tag === "region"
    ? "Area" : info.tag || "Element";
  const path = info.selector || label;
  const displayPath = path.split(/\s*>\s*/).map((part, index, parts) =>
    index === parts.length - 1 ? part : part.length > 1 ? `${part.slice(0, 1)}..` : part
  ).join(" > ");
  root.appendChild(h("div", { className: "element-row" }, [
    h("button", {
      className: "element-info grow",
      text: displayPath,
      attrs: { type: "button", title: `${path} — click to copy` },
      disabled: state.pending,
      on: {
        click: async () => {
          try {
            await copyTextToClipboard(path);
          } catch (error) {
            toast("error", error?.message ? `Copy failed: ${error.message}` : "Copy failed");
          }
        }
      }
    }),
    h("button", {
      className: "icon-btn",
      text: "×",
      attrs: { type: "button", title: "Discard draft", "aria-label": "Discard draft" },
      disabled: state.pending,
      on: { click: reselectElement }
    })
  ]));
  if (selection.previewUrl)
    root.appendChild(h("button", {
      className: "selection-preview-button",
      attrs: { type: "button", "aria-label": "Enlarge selection preview" },
      on: { click: () => { state.lightbox = selection.previewUrl; render(); } }
    }, [h("img", {
      className: "selection-preview",
      attrs: { src: selection.previewUrl, alt: "" }
    })]));
  const viewport = selection.viewport;
  const details = [
    ["Page URL", selection.page?.url],
    ["Selector", info.selector],
    ["DOM path", info.domPath],
    ["Role", info.role],
    ["ARIA label", info.ariaLabel],
    ["Text", info.text],
    ["Bounds", formatRect(info.rect)],
    ["Viewport", viewport?.width && viewport?.height ? `${viewport.width} × ${viewport.height}` : ""]
  ].filter(([, value]) => value);
  if (details.length) {
    const detailsChildren = [
      h("summary", { text: "Selection details" }),
      h("dl", { attrs: { "aria-live": "polite" } }, details.flatMap(([name, value]) => [
        h("dt", { text: name }),
        h("dd", { text: value })
      ]))
    ];
    root.appendChild(h("details", {
      className: "selection-details",
      attrs: { open: app.querySelector(".selection-details")?.open === true }
    }, detailsChildren));
  }
  return root;
}

function todoEntries() {
  return state.queue.filter((entry) => !entry.waitingToSend);
}

function queueNode() {
  const queue = todoEntries();
  const root = h("div", { className: "section" });
  root.appendChild(h("div", { className: "section-head" }, [
    sectionToggleNode("queue", state.queueOpen),
    h("div", { className: "title grow" }, [
      h("span", { text: "To do" }),
      h("span", { className: "count quiet", text: String(queue.length) })
    ]),
    h("button", {
      className: "btn small ghost",
      text: "Clear",
      attrs: {
        type: "button",
        title: "Clear",
        "aria-label": "Clear",
        disabled: state.pending || !queue.length
      },
      on: { click: clearQueue }
    })
  ]));
  if (state.sendFailed) {
    const delivered = state.sendFailed.sent || 0;
    const failed = state.sendFailed.failed || queue.length;
    const total = delivered + failed;
    root.appendChild(h("div", { className: "send-failure", attrs: { role: "alert" } }, [
      h("div", {
        className: "send-failure-text",
        text: total > 0
          ? `Send failed (${delivered} of ${total} delivered): ${state.sendFailed.error}.`
          : `Send failed: ${state.sendFailed.error}.`
      }),
      h("button", {
        className: "btn small",
        attrs: { type: "button" },
        disabled: state.copying || state.pending || !queue.length,
        on: { click: copyUnsent }
      }, [icon("copy"), h("span", { text: queue.length === 1 ? "Copy unsent" : `Copy ${queue.length} unsent` })])
    ]));
  }
  if (!queue.length) {
    root.appendChild(h("div", {
      className: `section-empty${state.queueOpen ? "" : " collapsed"}`,
      text: "We're good",
      attrs: { role: "status" }
    }));
    return root;
  }
  const listContainer = h("div", { className: `list queue-review${state.queueOpen ? "" : " collapsed"}`, attrs: { "data-task-scroll": "todo", tabindex: 0, role: "region", "aria-label": "To do tasks" } });
  queue.forEach((entry, index) => listContainer.appendChild(queueItemNode(entry, index)));
  root.appendChild(listContainer);
  return root;
}

function queueEntryLabel(entry) {
  const rect = entry?.element?.rect;
  if (entry?.tag === "viewport")
    return "Full screen";
  if (entry?.tag === "region")
    return rect ? `Area · ${rect.width} × ${rect.height}` : "Area";
  return entry?.tag || entry?.element?.tag || "Element";
}

function queueShotNode(entry, index) {
  const preview = state.queueShots[entry?.id];
  if (!preview)
    return h("div", { className: "queue-mark", attrs: { "aria-hidden": "true" } });
  return h("button", {
    className: "queue-shot-btn",
    attrs: { type: "button", "aria-label": `Enlarge screenshot for annotation ${index + 1}`, title: "Enlarge" },
    on: { click: () => { state.lightbox = preview; render(); } }
  }, [h("img", {
    className: "queue-shot",
    attrs: { src: preview, alt: "", loading: "lazy" }
  })]);
}

function queueCommentNode(entry, index) {
  const rawComment = typeof entry?.comment === "string" ? entry.comment.trim() : "";
  if (state.editingQueueId === entry.id) {
    return h("textarea", {
      className: "queue-edit",
      attrs: {
        "aria-label": "Edit annotation text",
        "data-queue-id": entry.id,
        style: state.editHeight ? `min-height:${state.editHeight}px` : null
      },
      on: {
        input: (event) => {
          state.editComment = event.target.value;
          if (state.editTimer)
            clearTimeout(state.editTimer);
          state.editTimer = setTimeout(() => { state.editTimer = null; saveQueueEdit(false); }, 700);
        },
        blur: (event) => {
          if (!event.target.isConnected)
            return;
          if (state.editTimer)
            clearTimeout(state.editTimer);
          state.editTimer = null;
          saveQueueEdit();
        },
        keydown: (event) => {
          if (event.key === "Escape") {
            event.preventDefault();
            event.stopPropagation();
            cancelQueueEdit();
          }
          if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
            event.preventDefault();
            clearTimeout(state.editTimer);
            state.editTimer = null;
            saveQueueEdit();
          }
        }
      }
    });
  }
  return h("div", {
    className: `queue-comment${rawComment ? "" : " empty"}`,
    attrs: {
      role: "button",
      tabindex: "0",
      title: "Click to edit",
      "aria-label": `Edit annotation ${index + 1}`,
      "data-queue-id": entry.id
    },
    on: {
      click: () => startQueueEdit(entry),
      keydown: (event) => {
        if (event.key === "Enter") {
          event.preventDefault();
          startQueueEdit(entry);
        }
      }
    }
  }, promptDisplayNodes(rawComment || "No comment"));
}

function queueTargetModeLabel(entry) {
  return entry?.targetMode === "subagent" ? "Sub" : "Main";
}

function queueMetaNode(entry) {
  const label = queueEntryLabel(entry);
  const modeLabel = queueTargetModeLabel(entry);
  return h("div", { className: "queue-meta-row" }, [
    h("span", {
      className: `queue-mode queue-mode-${modeLabel.toLowerCase()}`,
      text: modeLabel,
      attrs: { title: `Target: ${modeLabel}` }
    }),
    h("div", {
      className: "queue-meta",
      text: label,
      attrs: { title: entry?.selector || label }
    })
  ]);
}

function queueDismissNode(entry, index) {
  return h("div", { className: "queue-dismiss" }, [
    h("button", {
      className: "icon-btn",
      text: "×",
      attrs: {
        type: "button",
        "aria-label": `Remove queued annotation ${index + 1}`,
        title: "Remove"
      },
      disabled: state.pending,
      on: { click: () => removeQueued(entry.id) }
    })
  ]);
}

function queueItemNode(entry, index) {
  return h("div", { className: "queue-item", attrs: motionCardAttrs("todo", [entry.id]) }, [
    queueShotNode(entry, index),
    h("div", { className: "queue-content" }, [
      queueCommentNode(entry, index),
      queueMetaNode(entry)
    ]),
    queueDismissNode(entry, index)
  ]);
}

function historyStatus(attempt) {
  if (attempt?.status === "sent" || attempt?.status === "partial")
    return attempt.status;
  return "failed";
}

const HISTORY_BADGES = {
  sent: { label: "Queued" },
  partial: { label: "Partly sent", mark: "~" },
  failed: { label: "Failed", mark: "!" }
};

function historyCountLabel(count) {
  const n = Number(count) || 0;
  return n === 1 ? "1 annotation" : `${n} annotations`;
}

function historySummary(snapshots, totalCount) {
  const list = Array.isArray(snapshots) ? snapshots : [];
  const count = list.length || Number(totalCount) || 0;
  const first = list.find((entry) => typeof entry?.comment === "string" && entry.comment.trim());
  if (!first)
    return historyCountLabel(count);
  const text = first.comment.trim();
  if (count > 1)
    return `${text} (+${count - 1} more)`;
  return text;
}

function readDonePrompt(editor) {
  const readNode = (node) => {
    if (node.nodeType === Node.TEXT_NODE)
      return node.textContent;
    if (node.dataset?.promptToken)
      return node.dataset.promptToken;
    if (node.nodeName === "BR")
      return "\n";
    const text = Array.from(node.childNodes, readNode).join("");
    return node !== editor && ["DIV", "P"].includes(node.nodeName) ? "\n" + (text === "\n" ? "" : text) : text;
  };
  return readNode(editor);
}

function donePromptEditor(entry) {
  return h("div", {
    className: "done-prompt",
    attrs: {
      contenteditable: "plaintext-only",
      role: "textbox",
      "aria-multiline": "true",
      "aria-label": `Edit prompt for ${entry.tag || "annotation"}`
    },
    on: {
      input: (event) => { state.editDonePrompt = readDonePrompt(event.currentTarget); },
      keydown: (event) => { if (event.key === "Escape") cancelDoneEdit(); }
    }
  }, promptDisplayNodes(state.editDonePrompt, true));
}

function promptDisplayNodes(prompt, editing = false) {
  const nodes = [];
  let offset = 0;
  for (const match of prompt.matchAll(/@<((?: > |[^>\n])+)>|\[(IMG #\d+|Image(?: \d+)?)\]/g)) {
    const [token, selector, image] = match;
    const tag = selector?.split(" > ").at(-1).match(/^[a-z][\w-]*/i)?.[0];
    nodes.push(document.createTextNode(prompt.slice(offset, match.index)));
    const label = image?.replace(/^Image (\d+)$/, "IMG #$1") || tag || "element";
    nodes.push(h("span", {
      className: `prompt-pill ${image ? "prompt-image" : "prompt-mention"}`,
      text: label,
      attrs: { title: selector || image, "data-prompt-token": editing ? token : null, contenteditable: editing ? "false" : null }
    }));
    offset = match.index + token.length;
  }
  nodes.push(document.createTextNode(prompt.slice(offset)));
  return nodes;
}

function entryPromptText(entry) {
  const text = typeof entry?.comment === "string" ? entry.comment.trim() : "";
  return text || "No comment";
}

function sentPreviewNode(preview, label = "Enlarge sent screenshot") {
  if (!preview)
    return null;
  return h("button", {
    className: "selection-preview-button",
    attrs: { type: "button", "aria-label": label },
    on: { click: (event) => {
      event.stopPropagation();
      state.lightbox = preview;
      render();
    } }
  }, [h("img", {
    className: "selection-preview",
    attrs: { src: preview, alt: "Annotation screenshot" }
  })]);
}

function sentPromptNode(prompt) {
  return h("div", {
    className: "sent-prompt",
    attrs: { title: prompt }
  }, promptDisplayNodes(prompt));
}

function sentDetailNode(entry) {
  const preview = sentPreviews.get(entry?.id);
  const prompt = entryPromptText(entry);
  return h("div", { className: "sent-detail" }, [
    sentPreviewNode(preview),
    sentPromptNode(prompt)
  ]);
}

function sentDetailsNode(snapshots) {
  if (!Array.isArray(snapshots) || !snapshots.length)
    return null;
  return h("div", {
    className: "sent-details",
    attrs: { role: "region", "aria-label": "In-progress annotation details" }
  }, snapshots.map(sentDetailNode));
}

function historyMarkNode(status, working, badge) {
  return h("div", {
    className: `history-mark ${working ? "working" : status}`,
    attrs: { "aria-hidden": "true" }
  }, [
    working
      ? h("span", { className: "spinner" }, [icon("spinner")])
      : status === "sent"
        ? icon("clock")
        : h("span", { text: badge.mark })
  ]);
}

function historyMetaText(attempt, status, badge, working) {
  const sentCount = Number(attempt?.sentCount) || 0;
  const totalCount = Number(attempt?.totalCount) || 0;
  const when = formatRelative(attempt?.timestamp);
  let meta = working ? "Working" : badge.label;
  if (status !== "sent")
    meta += ` · ${sentCount} of ${totalCount}`;
  else if (totalCount > 1)
    meta += ` · ${totalCount}`;
  if (when)
    meta += ` · ${when}`;
  return meta;
}

function historyErrorNode(attempt, status) {
  if (status === "sent" || !attempt?.error)
    return null;
  const message = String(attempt.error);
  return h("div", {
    className: "history-error",
    text: message.length > 160 ? `${message.slice(0, 160)}…` : message,
    attrs: { title: message }
  });
}

function historyRetryNode(status) {
  if (status === "sent")
    return null;
  return h("button", {
    className: "btn small",
    attrs: { type: "button", title: "Re-send the still-queued entries" },
    disabled: state.pending || state.copying || !todoEntries().length,
    on: { click: sendQueue }
  }, [icon("send"), h("span", { text: "Retry" })]);
}

function historySummaryNode(summary, expandable, expanded, toggle) {
  if (!expandable)
    return h("div", { className: "history-summary", attrs: { title: summary } }, promptDisplayNodes(summary));
  return h("button", {
    className: "history-summary history-toggle",
    attrs: { type: "button", title: summary, "aria-expanded": String(expanded) },
    on: { click: toggle }
  }, promptDisplayNodes(summary));
}

function historyDismissNode(summary, attempt, editing = false) {
  return h("div", { className: "history-dismiss" }, [
    h("button", {
      className: "icon-btn",
      text: "×",
      attrs: { type: "button", "aria-label": editing ? "Cancel prompt edit" : `Clear sent record for ${summary}`, title: editing ? "Cancel editing" : "Clear record" },
      disabled: state.pending || (editing && state.doneBusy),
      on: { click: () => editing ? cancelDoneEdit() : clearHistoryAttempt(attempt) }
    })
  ]);
}

function annotationExecutionLabel(attempt, entry, mainSessionId) {
  if (!entry || !mainSessionId)
    return "Queued";
  const mode = queueTargetModeLabel(entry);
  const target = attempt.targetSessionIds?.find((id) =>
    mode === "Main" ? id === mainSessionId : id !== mainSessionId);
  const execution = attempt.executionStates?.[target];
  const baseline = attempt.targetExecutionIds?.[target];
  if (execution?.state === "done")
    return "Finished";
  if (execution?.state === "failed" || execution?.state === "cancelled")
    return "Awaiting confirmation";
  if (!execution || !baseline || execution.instanceId !== baseline.instanceId)
    return "Queued";
  const activeIndex = execution.executionId - baseline.executionId - 1;
  const entries = attempt.snapshots.filter((snapshot) => queueTargetModeLabel(snapshot) === mode);
  const index = entries.findIndex((snapshot) => snapshot.id === entry.id);
  if (index < 0 || activeIndex < 0 || activeIndex >= entries.length)
    return "Awaiting confirmation";
  if (execution.state === "working" && index === activeIndex)
    return "Working";
  if (index < activeIndex || (index === activeIndex && execution.state === "between"))
    return "Awaiting confirmation";
  return "Queued";
}

function historyItemNode({ attempt, snapshots, singleRecord }) {
  const status = historyStatus(attempt);
  const badge = status === "sent"
    ? { label: annotationExecutionLabel(attempt, snapshots[0], state.claim?.sessionId) }
    : HISTORY_BADGES[status];
  const working = badge.label === "Working";
  const stamp = Number(attempt?.timestamp) ? new Date(attempt.timestamp).toLocaleString() : "";
  const summary = snapshots.length
    ? snapshots.map(entryPromptText).join("\n")
    : historyCountLabel(attempt?.totalCount);
  const expandable = snapshots.length > 0;
  const rowId = singleRecord ? attempt.attemptId : JSON.stringify([attempt.attemptId, snapshots[0].id]);
  const expanded = expandable && state.openAttemptId === rowId;
  const toggle = () => {
    state.openAttemptId = expanded ? null : rowId;
    render();
  };
  return h("div", {
    className: `history-item ${status}${expandable ? " expandable" : ""}`,
    attrs: status === "failed" ? undefined : motionCardAttrs("progress", singleRecord ? attempt.entryIds : [snapshots[0].id]),
    on: expandable ? { click: (event) => { if (!event.target.closest("button, a, .sent-details")) toggle(); } } : undefined
  }, [
    historyMarkNode(status, working, badge),
    h("div", { className: "history-content" }, [
      historySummaryNode(summary, expandable, expanded, toggle),
      h("div", {
        className: "history-meta",
        text: historyMetaText(singleRecord ? attempt : { ...attempt, totalCount: 1 }, status, badge, working),
        attrs: { title: stamp || null }
      }),
      historyErrorNode(attempt, status),
      historyRetryNode(status)
    ]),
    singleRecord ? historyDismissNode(summary, attempt) : h("span"),
    expanded ? sentDetailsNode(snapshots) : null
  ]);
}

function waitingItemNode(entry, index) {
  const summary = entryPromptText(entry);
  return h("div", { className: "history-item", attrs: motionCardAttrs("progress", [entry.id]) }, [
    h("div", { className: "history-mark queued" }, [icon("clock")]),
    h("div", { className: "history-content" }, [
      queueCommentNode(entry, index),
      h("div", { className: "history-meta", text: `Queued · ${queueTargetModeLabel(entry)}` })
    ]),
    h("div", { className: "history-dismiss" }, [
      h("button", {
        className: "icon-btn",
        text: "×",
        attrs: { type: "button", "aria-label": `Remove queued annotation: ${summary}`, title: "Remove queued annotation" },
        disabled: state.pending,
        on: { click: () => removeQueued(entry.id) }
      })
    ])
  ]);
}

function visibleProgressHistory(history, todo) {
  const todoIds = new Set(todo.map((entry) => entry.id));
  return history.filter((attempt) =>
    historyStatus(attempt) !== "failed" ||
    !attempt.entryIds?.length ||
    attempt.entryIds.some((id) => todoIds.has(id))
  );
}

function historyNode() {
  const history = visibleProgressHistory(state.history, todoEntries());
  const waiting = state.queue.filter((entry) => entry.waitingToSend);
  const cards = history.flatMap(annotationCards);
  const count = cards.length + waiting.length;
  const root = h("div", { className: "section" });
  root.appendChild(h("div", { className: "section-head" }, [
    sectionToggleNode("sent", state.historyOpen),
    h("div", { className: "title grow" }, [
      h("span", { text: "In progress" }),
      h("span", { className: "count quiet", text: String(count) })
    ]),
    h("button", {
      className: "btn small ghost",
      text: "Clear",
      attrs: {
        type: "button",
        title: "Clear sent history for this tab",
        "aria-label": "Clear sent history",
        disabled: !history.length
      },
      on: { click: clearHistory }
    })
  ]));
  if (!count) {
    root.appendChild(h("div", {
      className: `section-empty${state.historyOpen ? "" : " collapsed"}`,
      text: "We're good",
      attrs: { role: "status" }
    }));
    return root;
  }
  const listContainer = h("div", { className: `list cards${state.historyOpen ? "" : " collapsed"}`, attrs: { "data-task-scroll": "progress", tabindex: 0, role: "region", "aria-label": "In progress tasks" } });
  for (const card of cards)
    listContainer.appendChild(historyItemNode(card));
  waiting.forEach((entry, index) => listContainer.appendChild(waitingItemNode(entry, index)));
  root.appendChild(listContainer);
  return root;
}

const ACTIVITY_LABELS = {
  queued: "Queued",
  working: "Working",
  done: "Finished",
  failed: "Failed",
  cancelled: "Stopped"
};

function formatActivityTime(activity, now = Date.now()) {
  const since = activity?.since ? Date.parse(activity.since) : NaN;
  if (!Number.isFinite(since))
    return "";
  if (activity.state !== "working")
    return "";
  const seconds = Math.max(0, Math.round((now - since) / 1000));
  const elapsed = seconds < 60
    ? `${seconds}s`
    : seconds < 3600
      ? `${Math.round(seconds / 60)}m`
      : `${Math.round(seconds / 3600)}h`;
  return seconds > 1 ? elapsed : "";
}

function activityStale(activity) {
  if (!activity?.state)
    return true;
  if (activity.state !== "done" && activity.state !== "failed" && activity.state !== "cancelled")
    return false;
  const since = activity.since ? Date.parse(activity.since) : NaN;
  return Number.isFinite(since) && Date.now() - since > 600000;
}

const ACTIVITY_ICONS = { done: "check", failed: "alert", cancelled: "dash", queued: "clock" };

function workingGlyphNode() {
  return h("span", {
    className: "status-glyph working-glyph",
    attrs: { "aria-hidden": "true" }
  });
}

function activityNode() {
  const activity = state.activity;
  if (activityStale(activity))
    return null;
  const label = ACTIVITY_LABELS[activity.state] || activity.state;
  const time = formatActivityTime(activity);
  const attrs = {
    "data-state": activity.state,
    role: "status",
    "aria-live": "polite",
    "aria-atomic": "false",
    title: activity.detail || label
  };
  if (state.activityFresh)
    attrs["data-fresh"] = "true";
  const glyph = activity.state === "working"
    ? workingGlyphNode()
    : h("span", { className: "status-glyph", attrs: { "aria-hidden": "true" } }, [icon(ACTIVITY_ICONS[activity.state] || "dot", 13)]);
  return h("span", { className: "status", attrs }, [
    glyph,
    activity.state === "working" && time
      ? h("span", { className: "status-time", attrs: { "aria-live": "off" }, text: time })
      : null
  ]);
}

async function clearHistoryAttempt(attempt) {
  const attemptId = attempt?.attemptId;
  if (!attemptId)
    return;
  try {
    const response = await sendPanelMessage({ type: "clear_history", attemptId });
    if (!response?.ok)
      throw new Error(response?.error || "Could not clear sent record");
    await refreshState();
  } catch (error) {
    toast("error", error instanceof Error ? error.message : "Could not clear sent record");
  }
}

async function clearHistory(doneOnly = false) {
  try {
    const response = await sendPanelMessage({ type: "clear_history", doneOnly: doneOnly === true });
    if (!response?.ok)
      throw new Error(response?.error || "Could not clear history");
    cancelDoneEdit();
    toast("success", doneOnly ? "Done cleared" : "History cleared");
    await refreshState();
  } catch (error) {
    toast("error", error instanceof Error ? error.message : "Could not clear history");
  }
}

async function reloadPage() {
  const tabId = state.tab?.id;
  if (!tabId) {
    toast("error", "No tab to reload");
    return;
  }
  try {
    await chrome.tabs.reload(tabId, { bypassCache: true });
  } catch (error) {
    toast("error", error instanceof Error ? error.message : "Reload failed");
  }
}

function syncActivityTitle() {
  const base = "Anno Pro Max";
  const stateName = state.claim ? state.activity?.state : null;
  const suffix = stateName === "working"
    ? " · working"
    : stateName === "done"
      ? " · finished"
      : stateName === "failed"
        ? " · failed"
        : "";
  const next = `${base}${suffix}`;
  if (document.title !== next)
    document.title = next;
}

function brainPlaybackRate(activity, now = Date.now()) {
  const started = Date.parse(activity?.updatedAt || activity?.since || "");
  const elapsed = activity?.state === "working" && Number.isFinite(started)
    ? Math.max(0, now - started)
    : 0;
  const seconds = Math.floor(elapsed / 1000);
  if (seconds <= 60)
    return 1 + seconds / 60;
  return Math.min(8, 2 + (seconds - 60) / 20);
}

function updateActivityClock() {
  const status = document.querySelector(".status");
  if (!status)
    return;
  if (activityStale(state.activity)) {
    status.remove();
    return;
  }
  const brain = status.querySelector(".working-glyph");
  const turn = brain?.getAnimations().find((animation) => animation.animationName === "brain-turn");
  const rate = brainPlaybackRate(state.activity);
  if (turn && turn.playbackRate !== rate)
    turn.updatePlaybackRate(rate);
  const time = status.querySelector(".status-time");
  if (!time)
    return;
  const next = formatActivityTime(state.activity);
  if (time.textContent !== next)
    time.textContent = next;
}

function splitSessionTitleParts(label) {
  const text = String(label || "").trim() || "Connected";
  const raw = text.split(/([\/\\|_>:·•·]+|\s+-\s+|\s+)/).filter((part) => part !== "");
  const parts = [];
  for (const piece of raw) {
    if (/^[\/\\|_>:·•·]+$/.test(piece) || piece === " - ") {
      if (parts.length)
        parts[parts.length - 1].sep = piece.trim() || piece;
      continue;
    }
    if (/^\s+$/.test(piece)) {
      if (parts.length && !parts[parts.length - 1].sep)
        parts[parts.length - 1].sep = " ";
      continue;
    }
    parts.push({ text: piece, sep: "" });
  }
  if (!parts.length)
    parts.push({ text, sep: "" });
  return parts;
}

function linkedTitleNode(label) {
  const text = String(label || "").trim() || "Connected";
  const parts = splitSessionTitleParts(text);
  const children = [];
  parts.forEach((part, index) => {
    children.push(h("span", { className: "linked-title-part", text: part.text }));
    if (index < parts.length - 1) {
      const sep = part.sep && part.sep.trim() ? part.sep.trim() : "·";
      children.push(h("span", {
        className: "linked-title-sep",
        text: sep,
        attrs: { "aria-hidden": "true" }
      }));
    }
  });
  return h("span", {
    className: "linked-title",
    attrs: { title: text }
  }, children);
}

function headerSlotNode(child) {
  return h("div", { className: "header-slot" }, child ? [child] : []);
}

function panelHeaderNode({ titleChildren, startAction = null, endAction = null }) {
  return h("div", { className: "chat-header" }, [
    h("div", { className: "header panel-header" }, [
      h("div", { className: "row header-title" }, titleChildren || []),
      h("div", { className: "header-actions", attrs: { role: "group", "aria-label": "Panel actions" } }, [
        headerSlotNode(startAction),
        headerSlotNode(endAction)
      ])
    ])
  ]);
}

function linkedChatNode() {
  const claim = state.claim;
  const label = claim?.sessionLabel || claim?.sessionId || "Connected";
  const reload = state.activity?.state === "done"
    ? h("button", {
      className: "icon-btn",
      attrs: { type: "button", title: "Reload the page to see the changes", "aria-label": "Reload the page" },
      on: { click: reloadPage }
    }, [icon("refresh")])
    : null;
  const back = h("button", {
    className: "icon-btn",
    attrs: { type: "button", title: "Back to chats", "aria-label": "Back to chats" },
    on: { click: disconnectTab }
  }, [icon("back")]);
  return panelHeaderNode({
    titleChildren: [
      h("div", { className: "linked-label" }, [
        linkedTitleNode(label),
        activityNode()
      ])
    ],
    startAction: reload,
    endAction: back
  });
}

function connectedNode() {
  const root = h("div", { className: "chat-contents" });
  root.appendChild(linkedChatNode());
  if (state.toast)
    root.appendChild(toastNode());
  const permission = permissionNode();
  if (permission)
    root.appendChild(permission);
  const action = actionNode();
  if (action)
    root.appendChild(action);
  const selection = selectionNode();
  if (selection)
    root.appendChild(selection);
  const queue = queueNode();
  if (queue)
    root.appendChild(queue);
  const history = historyNode();
  if (history)
    root.appendChild(history);
  root.appendChild(doneNode());
  return root;
}

function lightboxNode() {
  return h("div", {
    className: "lightbox",
    attrs: { role: "dialog", "aria-modal": "true", "aria-label": "Screenshot preview" },
    on: { click: () => { state.lightbox = null; render(); } }
  }, [
    h("button", {
      className: "lightbox-close",
      text: "×",
      attrs: { type: "button", "aria-label": "Close screenshot preview" }
    }),
    h("img", { className: "lightbox-img", attrs: { src: state.lightbox, alt: "Annotation screenshot" } })
  ]);
}

function buildUI() {
  const root = h("div", { className: state.claim ? "root connected-root" : "root" });
  if (state.loading) {
    root.appendChild(h("div", { className: "hint", text: "Loading…", attrs: { role: "status" } }));
    return root;
  }
  if (state.claim) {
    root.appendChild(connectedNode());
    root.appendChild(sendBarNode());
  } else {
    root.appendChild(sessionsNode());
    const version = versionNode();
    if (version)
      root.appendChild(version);
  }
  if (state.lightbox)
    root.appendChild(lightboxNode());
  if (!state.claim && state.toast)
    root.prepend(toastNode());
  return root;
}

const FOCUSABLE = "button, input, textarea, select, .done-prompt, [data-task-scroll]";

function motionCardAttrs(section, ids = []) {
  return { "data-motion-section": section, "data-motion-ids": JSON.stringify(ids) };
}

function visibleMotionCards(root) {
  return Array.from(root.querySelectorAll("[data-motion-section]"))
    .filter((node) => node.getClientRects().length);
}

function taskPositions() {
  const positions = new Map();
  for (const card of visibleMotionCards(app)) {
    const rect = card.getBoundingClientRect();
    for (const id of JSON.parse(card.dataset.motionIds))
      positions.set(id, { section: card.dataset.motionSection, rect });
  }
  return positions;
}

function animateTaskMoves(ui, previous) {
  for (const card of visibleMotionCards(ui)) {
    const section = card.dataset.motionSection;
    const source = JSON.parse(card.dataset.motionIds).map((id) => previous.get(id)).find((position) =>
      position && ((section === "progress" && position.section === "todo") ||
        (section === "done" && position.section === "progress"))
    );
    if (!source)
      continue;
    const { top, left } = card.getBoundingClientRect();
    const x = source.rect.left - left;
    const y = source.rect.top - top;
    card.animate([
      { transform: `translate(${x}px, ${y}px)`, opacity: 0.65 },
      { transform: "translateY(4px)", opacity: 1, offset: 0.84 },
      { transform: "translateY(0)", opacity: 1 }
    ], { duration: 380, easing: "cubic-bezier(.2,.65,.35,1)" });
  }
}

function flySendPlane() {
  const button = app.querySelector(".send-bar .send");
  if (!button || window.matchMedia("(prefers-reduced-motion: reduce)").matches)
    return;
  const rect = button.getBoundingClientRect();
  const plane = h("div", { className: "send-flight", attrs: { "aria-hidden": "true" } }, [icon("send", 24)]);
  plane.style.left = `${rect.left + rect.width / 2}px`;
  plane.style.top = `${rect.top + rect.height / 2}px`;
  app.appendChild(plane);
  const flight = plane.animate([
    { transform: "translate(-50%, -50%) scale(.65)", opacity: 0 },
    { transform: "translate(12px, -40px) scale(1.1)", opacity: 1, offset: 0.22 },
    { transform: "translate(160px, -200px) rotate(-18deg) scale(.7)", opacity: 0 }
  ], { duration: 620, easing: "cubic-bezier(.25,.55,.4,1)" });
  flight.finished.then(() => plane.remove(), () => plane.remove());
}

const taskScrollPositions = new Map();
const CHAT_SCROLL_REGIONS = ".chat-contents, [data-task-scroll]:not(.collapsed)";
let taskScrollSessionId = null;

function render() {
  const sessionId = state.claim?.sessionId ?? null;
  if (sessionId === taskScrollSessionId) {
    for (const list of app.querySelectorAll(CHAT_SCROLL_REGIONS))
      taskScrollPositions.set(list.dataset.taskScroll || "chat", list.scrollTop);
  } else {
    taskScrollPositions.clear();
    taskScrollSessionId = sessionId;
  }
  const active = document.activeElement;
  let focusIndex = -1;
  let selStart = null;
  let selEnd = null;
  if (active && active !== document.body && app.contains(active)) {
    focusIndex = Array.from(app.querySelectorAll(FOCUSABLE)).indexOf(active);
    if (active.tagName === "TEXTAREA" || active.tagName === "INPUT") {
      selStart = active.selectionStart;
      selEnd = active.selectionEnd;
    }
  }
  const activeTag = active?.tagName;
  const scrollTop = document.scrollingElement?.scrollTop || 0;
  const previousLightbox = app.querySelector(".lightbox");
  if (state.lightbox && !previousLightbox)
    state.previewReturnLabel = active?.getAttribute("aria-label");
  const view = state.claim ? "chat" : "picker";
  const viewChanged = state.lastView != null && state.lastView !== view;
  state.lastView = view;
  const previousTasks = !viewChanged && view === "chat" &&
    !window.matchMedia("(prefers-reduced-motion: reduce)").matches ? taskPositions() : null;
  const ui = buildUI();
  if (viewChanged) {
    const direction = view === "chat" ? "view-chat" : "view-picker";
    ui.classList.add("view-anim", direction);
    setTimeout(() => {
      if (ui.isConnected)
        ui.classList.remove("view-anim", direction);
    }, 260);
  }
  if (app.querySelector(".send-flight"))
    app.firstElementChild.replaceWith(ui);
  else
    app.replaceChildren(ui);
  if (document.scrollingElement)
    document.scrollingElement.scrollTop = scrollTop;
  for (const list of ui.querySelectorAll(CHAT_SCROLL_REGIONS))
    list.scrollTop = taskScrollPositions.get(list.dataset.taskScroll || "chat") || 0;
  if (previousTasks?.size)
    animateTaskMoves(ui, previousTasks);
  const focusDoneEdit = state.focusDoneEdit;
  if (focusDoneEdit) {
    state.focusDoneEdit = false;
    const donePrompt = ui.querySelector(".done-prompt");
    donePrompt?.focus({ preventScroll: true });
    if (donePrompt)
      window.getSelection()?.collapse(donePrompt, donePrompt.childNodes.length);
  }
  const queueEdit = ui.querySelector(".queue-edit");
  if (queueEdit) {
    queueEdit.value = state.editComment;
    if (state.focusEdit) {
      state.focusEdit = false;
      queueEdit.focus({ preventScroll: true });
      queueEdit.setSelectionRange(queueEdit.value.length, queueEdit.value.length);
    }
  }
  if (!focusDoneEdit && focusIndex >= 0) {
    const next = ui.querySelectorAll(FOCUSABLE)[focusIndex];
    if (next && next.tagName === activeTag && !next.disabled) {
      next.focus({ preventScroll: true });
      if (selStart !== null && next.setSelectionRange)
        next.setSelectionRange(selStart, selEnd);
    }
  }
  if (state.lightbox) {
    for (const child of ui.children)
      child.inert = !child.classList.contains("lightbox");
    ui.querySelector(".lightbox-close").focus({ preventScroll: true });
  } else if (previousLightbox && state.previewReturnLabel) {
    Array.from(ui.querySelectorAll("button")).find((button) =>
      button.getAttribute("aria-label") === state.previewReturnLabel)?.focus({ preventScroll: true });
  }
  fitProjectChips();
  updateActivityClock();
}

chrome.runtime.onMessage.addListener((message) => {
  if (message?.type === "panel_state_changed")
    refreshState();
});

chrome.tabs.onActivated.addListener(() => {
  refreshState();
});

let resizeFrame = 0;
window.addEventListener("resize", () => {
  if (resizeFrame)
    return;
  resizeFrame = requestAnimationFrame(() => {
    resizeFrame = 0;
    state.chipFit = null;
    render();
  });
});

document.addEventListener("keydown", (event) => {
  if (state.lightbox && event.key === "Tab") {
    event.preventDefault();
    document.querySelector(".lightbox-close")?.focus();
    return;
  }
  if (event.code === "Space" && state.claim && !state.selection && !state.pending && !state.lightbox &&
    !event.repeat && !event.defaultPrevented && !event.isComposing &&
    !event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey &&
    !event.target.closest?.("button, input, textarea, select, summary, a[href], [contenteditable]")) {
    event.preventDefault();
    void startAnnotation();
    return;
  }
  if (event.key !== "Escape")
    return;
  if (state.lightbox) {
    event.preventDefault();
    state.lightbox = null;
    render();
    return;
  }
  if (!state.selection)
    return;
  event.preventDefault();
  cancelSelection();
});

async function readSectionPrefs() {
  try {
    const stored = await chrome.storage?.local?.get?.("sectionsOpen");
    const open = stored?.sectionsOpen || {};
    state.queueOpen = open.queue !== false;
    state.historyOpen = open.sent !== false;
  } catch {}
}

async function writeSectionPrefs() {
  try {
    await chrome.storage?.local?.set?.({
      sectionsOpen: { queue: state.queueOpen, sent: state.historyOpen }
    });
  } catch {}
}

function toggleSection(section) {
  if (section === "queue")
    state.queueOpen = !state.queueOpen;
  else if (section === "done")
    state.doneOpen = !state.doneOpen;
  else
    state.historyOpen = !state.historyOpen;
  void writeSectionPrefs();
  render();
}

function sectionToggleNode(section, open) {
  return h("button", {
    className: `icon-btn section-toggle${open ? "" : " closed"}`,
    attrs: {
      type: "button",
      "aria-expanded": String(open),
      "aria-label": open ? "Collapse" : "Expand",
      title: open ? "Collapse" : "Expand"
    },
    on: { click: () => toggleSection(section) }
  }, [icon("chevron")]);
}

(async () => {
  if (!panelVersion) {
    try {
      const response = await fetch("manifest.json");
      if (response.ok)
        panelVersion = (await response.json()).version || "";
    } catch {}
  }
  await readSectionPrefs();
  await refreshState();
  fetchSessions();
})();

async function reportVisibility() {
  try {
    await sendPanelMessage({ type: "panel_visibility", visible: !document.hidden });
  } catch {}
}
document.addEventListener("visibilitychange", () => {
  void reportVisibility();
  syncActivityStream();
  if (!document.hidden)
    void pollActivity(true);
});
reportVisibility();
setInterval(refreshPermissions, 2500);

let activityStream = null;
let activityStreamUrl = "";
let activityStreamRetryAt = 0;
let activityUpdatePending = false;

function syncActivityStream() {
  const claim = state.claim;
  const url = !document.hidden && state.tab?.id && claim?.baseUrl && location.protocol === "chrome-extension:"
    ? `${claim.baseUrl}/activity/events?tabId=${state.tab.id}&sessionId=${encodeURIComponent(claim.sessionId)}`
    : "";
  if (url === activityStreamUrl && (!url || activityStream?.readyState !== EventSource.CLOSED ||
    Date.now() < activityStreamRetryAt))
    return;
  activityStream?.close();
  activityStream = null;
  activityStreamUrl = url;
  if (!url)
    return;
  activityStreamRetryAt = Date.now() + 10_000;
  activityStream = new EventSource(url);
  activityStream.onmessage = () => { void pollActivity(true); };
}

let pollingActivity = false;
let lastActivityPollAt = 0;
async function pollActivity(pushed = false) {
  activityUpdatePending ||= pushed;
  if (!state.claim || state.loading || state.pending || document.hidden || pollingActivity)
    return;
  const active = document.activeElement;
  if (active && (active.isContentEditable || active.tagName === "TEXTAREA" || active.tagName === "INPUT"))
    return;
  const activeWork = state.activity?.state === "working" || state.activity?.state === "queued" ||
    state.queue.some((entry) => entry.waitingToSend) ||
    state.history.some((record) => record.status === "sent" || record.status === "partial");
  const now = Date.now();
  const interval = activeWork && activityStream?.readyState !== EventSource.OPEN ? 250 : 1000;
  if (!activityUpdatePending && now - lastActivityPollAt < interval)
    return;
  activityUpdatePending = false;
  lastActivityPollAt = now;
  pollingActivity = true;
  try {
    await refreshState();
  } finally {
    pollingActivity = false;
    if (activityUpdatePending)
      void pollActivity();
  }
}
setInterval(pollActivity, 250);

setInterval(() => {
  if (!state.claim && !state.connectingId && !state.loading && !document.hidden
    && document.activeElement?.tagName !== "INPUT")
    void fetchSessions({ quiet: true });
}, 10000);

setInterval(() => {
  if (!state.claim || !state.activity || document.hidden)
    return;
  updateActivityClock();
}, 1000);
