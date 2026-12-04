"use strict";

importScripts("background/domain.js", "background/opencode-client.js", "background/activity-service.js", "background/annotation-delivery.js");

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
var annotationQueues;
const openCodeClient = createOpenCodeClient({
  fetchImpl: (...args) => fetch(...args),
  appId: APP_ID,
  portStart: PORT_START,
  portEnd: PORT_END,
  discoveryTimeoutMs: DISCOVERY_TIMEOUT_MS
});
const { fetchJson, postJson, requestSessionState, checkServerStatus } = openCodeClient;
const activityService = createActivityService({ fetchJson });
const { fetchClaimActivity, fetchSessionActivity } = activityService;
const annotationDeliveryService = createAnnotationDeliveryService({
  postJson,
  buildClaimBody: claimRequestBody,
  rememberSession: rememberTrackedSession,
  removeQueued: (scope, id) => annotationQueues.remove(scope, id)
});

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
const attachmentKey = (id) => `${id}:attachment`;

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
      files: ["injected/dom.js", "injected/selection/view.js", "injected/selection/attachments.js", "injected/selection/mention-tokens.js", "injected/selection/hierarchy-view.js", "injected/selection/input-controller.js", "injected/selection/composer-service.js", "injected/selection/pointer-controller.js", "injected/selection/page-scroll-lock.js", "injected/selection.js"]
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
  return await queueRecropService.recrop(tab, message);
}
async function submitPanelAnnotation(tabId, message) {
  return await annotationComposerService.submit(tabId, message);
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
      ? `Anno Pro Max — ${labels[activity.state] || activity.state}`
      : "Anno Pro Max";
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
importScripts("background/connection-monitor.js", "background/claims-store.js", "background/done-replay-store.js", "background/history-store.js", "background/in-flight-store.js", "background/annotation-queue-store.js", "background/persistence.js", "background/tab-lifecycle.js", "background/legacy-annotation-service.js", "background/history-reconciliation-service.js", "background/delivery-policy.js", "background/annotation-send-service.js", "background/done-replay-service.js", "background/screenshot-service.js", "background/queue-recrops-service.js", "background/annotation-composer-service.js", "background/session-service.js", "background/queue-message-handlers.js", "background/selection-message-handlers.js", "background/session-message-handlers.js", "background/permission-message-handlers.js", "background/panel-state-service.js", "background/message-dispatcher.js", "background/message-listener.js", "background/injected-ui-client.js");

annotationQueues = createAnnotationQueueStore({
  storageArea: chrome.storage?.local || chrome.storage?.session,
  claimStore: claimedTabs,
  replayStore: doneReplayStore,
  queueSummary: toQueueSummary,
  attachmentKey,
  normalizeTargetMode,
  reconcileHistory: (records, activities, now) => reconcileHistoryRecords(records, activities, now),
  now: () => Date.now(),
  makeId: () => crypto.randomUUID(),
  makeAttemptId: nextSendAttemptId
});
const injectedUiClient = createInjectedUiClient({
  sidePanelSupported: SIDE_PANEL_SUPPORTED,
  listQueue: (tabId) => annotationQueues.list(tabId),
  getSessionLabel: (tabId) => claimedTabs.get(tabId)?.sessionLabel,
  log: logExtension,
  warn: warnExtension
});
const { injectConnectionOverlay, removeConnectionOverlay, showAnnotationError, showSendToast, showSessionPicker, runAnnotationPicker } = injectedUiClient;

const historyReconciliationService = createHistoryReconciliationService({
  queues: annotationQueues,
  fetchSessionActivity
});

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
const sessionService = createSessionService({
  claims: claimedTabs,
  postJson,
  getExtensionVersion: () => extensionVersion
});
var monitor = createConnectionMonitor({
  claimedTabs,
  removeConnectionOverlay,
  extensionVersion,
  postJson,
  checkServerStatus,
  pollAgentActivity,
  broadcastPanelChanged,
  warn: warnExtension
});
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
  const el = document.querySelector(selector);
  if (!el)
    return { found: false };
  const parent = el.parentElement;
  if (!parent || parent === document.documentElement)
    return { found: false, boundary: true };
  return {
    found: true,
    element: globalThis.__opc_selectionDom.describeElement(parent)
  };
}
function sessionLabel(session) {
  return session?.title || session?.id;
}
function claimRequestBody(tabId, sessionId, claim = null) {
  return sessionService.claimRequestBody(tabId, sessionId, claim);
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
  return await sessionService.ensureTarget(claim, mode);
}
function rememberTrackedSession(tabId, sessionId) {
  return sessionService.rememberTrackedSession(tabId, sessionId);
}
const deliverQueueEntries = annotationDeliveryService.deliver;
var activeSendScopes = new Set;
const annotationSendService = createAnnotationSendService({
  claims: claimedTabs,
  queues: annotationQueues,
  replay: doneReplayStore,
  activeSendScopes,
  nextSendAttemptId,
  buildClaimBody: claimRequestBody,
  postJson,
  groupEntriesByTarget,
  normalizeTargetMode,
  selectSubagentTarget,
  hasPendingExecution,
  reconcileSentHistory,
  fetchSessionActivity,
  ensureSendTarget,
  rememberTrackedSession,
  deliverQueueEntries,
  summarize: toQueueSummary,
  attachmentKey,
  showAnnotationError,
  injectOverlay: injectConnectionOverlay,
  showSendToast,
  log: logExtension,
  warn: warnExtension
});
async function sendQueuedAnnotations(tab, options = {}) {
  return await annotationSendService.send(tab, options);
}
const doneReplayService = createDoneReplayService({
  claims: claimedTabs,
  queues: annotationQueues,
  replay: doneReplayStore,
  attachmentKey
});
async function resendDoneAnnotation(tab, attemptId, entryId, comment) {
  return await doneReplayService.resend(tab, attemptId, entryId, comment);
}
async function purgeDisconnectedScope(tabId, claim) {
  const scope = claim?.sessionId;
  if (!scope)
    return false;
  await annotationQueues.purge(scope).catch(() => {});
  claimedTabs.delete(tabId);
  return true;
}
async function reconcileSentHistory(scope, claim, knownActivity = {}) {
  return await historyReconciliationService.reconcile(scope, claim, knownActivity);
}

const queueMessageHandlers = createQueueMessageHandlers({
  queues: annotationQueues,
  replay: doneReplayStore,
  scopeForTab: queueScopeForTab,
  summarize: toQueueSummary,
  recrop: recropQueueElement,
  resend: resendDoneAnnotation,
  send: sendQueuedAnnotations,
  showOverlay: injectConnectionOverlay
});
const selectionMessageHandlers = createSelectionMessageHandlers({
  sessions: selectionSessions,
  scopeForTab: queueScopeForTab,
  isAreaTag,
  start: startSelectionSession,
  exit: exitSelectionSession,
  enter: enterSelectionMode,
  send: sendSelectionMessage,
  submit: submitPanelAnnotation,
  capture: captureSelection,
  broadcast: broadcastPanelChanged,
  warn: warnExtension
});
const sessionMessageHandlers = createSessionMessageHandlers({
  requestSessions: requestSessionState,
  sidePanelSupported: SIDE_PANEL_SUPPORTED,
  claims: claimedTabs,
  showPicker: showSessionPicker,
  connect: claimTabForSession,
  disconnect: disconnectTab,
  postJson,
  log: logExtension
});
const permissionMessageHandlers = createPermissionMessageHandlers({
  getExtensionUrl: (path) => chrome.runtime.getURL(path),
  claims: claimedTabs,
  postJson,
  fetchJson
});
const panelStateService = createPanelStateService({
  claims: claimedTabs,
  queueScopeForTab,
  fetchSessionActivity,
  purgeDisconnectedScope,
  fetchClaimActivity,
  reconcileSentHistory,
  queues: annotationQueues,
  normalizeTargetMode,
  hasPendingExecution,
  activeSendScopes,
  sendQueuedAnnotations,
  summarize: toQueueSummary,
  selectionSessions
});
const messageDispatcher = createMessageDispatcher([
  queueMessageHandlers,
  selectionMessageHandlers,
  sessionMessageHandlers,
  permissionMessageHandlers,
  {
    panel_visibility: async (message, tab) => {
      if (tab?.id !== undefined)
        panelVisibility.set(tab.id, message.visible === true);
      return { ok: true };
    },
    panel_get_state: (message, tab) => panelStateService.getState(message, tab)
  }
], async (_message, tab) => {
  const result = await startAnnotationMode(tab);
  if (tab.id && result?.queued > 0)
    await injectConnectionOverlay(tab.id, true);
  return { ok: true, cancelled: !!result?.cancelled, queued: result?.queued || 0 };
});

async function runMessageAction(message, tab, sender) {
  return await messageDispatcher.dispatch(message, tab, sender);
}
const handleMessage = createRuntimeMessageHandler({
  chromeApi: chrome,
  getActiveTab,
  dispatch: (message, tab, sender) => runMessageAction(message, tab, sender),
  showAnnotationError,
  warn: warnExtension
});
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
const screenshotService = createScreenshotService({
  scripting: chrome.scripting,
  tabs: chrome.tabs,
  sendSelectionCommand,
  getSelectionSession: (tabId) => selectionSessions.get(tabId),
  delay: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  setTimer: (callback, ms) => setTimeout(callback, ms),
  clearTimer: (timer) => clearTimeout(timer)
});
const { cropScreenshot, captureWithoutHighlight, captureVisibleTabWithTimeout } = screenshotService;
const queueRecropService = createQueueRecropService({
  queues: annotationQueues,
  scopeForTab: queueScopeForTab,
  isAreaTag,
  samePageOrigin,
  findGrownParent: async (tabId, selector) => {
    await chrome.scripting.executeScript({
      target: { tabId },
      world: "ISOLATED",
      files: ["injected/dom.js"]
    });
    const results = await chrome.scripting.executeScript({
      target: { tabId },
      world: "ISOLATED",
      func: describeGrownParentElement,
      args: [selector]
    });
    return results?.[0]?.result;
  },
  captureVisibleTab: screenshotService.captureVisibleTabWithTimeout,
  cropScreenshot: screenshotService.cropScreenshot,
  getCurrentTab: (tabId) => chrome.tabs.get(tabId),
  saveQueuedScreenshot: (scope, entryId, dataUrl) => doneReplayStore.saveQueued(scope, entryId, dataUrl)
});
const annotationComposerService = createAnnotationComposerService({
  sessions: selectionSessions,
  scopeForTab: queueScopeForTab,
  queues: annotationQueues,
  captureSelection,
  normalizeTargetMode,
  now: () => Date.now(),
  warn: warnExtension,
  exit: exitSelectionSession,
  enter: enterSelectionMode
});
const legacyAnnotationService = createLegacyAnnotationService({
  getActiveTab,
  claims: claimedTabs,
  postJson,
  claimRequestBody,
  runPicker: runAnnotationPicker,
  captureScreenshot: (windowId, tabId) => captureVisibleTabWithTimeout(windowId, undefined, tabId),
  cropScreenshot,
  queues: annotationQueues,
  normalizeTargetMode,
  injectOverlay: injectConnectionOverlay,
  showError: showAnnotationError,
  log: logExtension,
  warn: warnExtension,
  now: () => Date.now()
});
async function startAnnotationMode(tabOverride) {
  return await legacyAnnotationService.start(tabOverride);
}
const tabLifecycle = createTabLifecycle({
  chromeApi: chrome,
  claims: claimedTabs,
  queues: annotationQueues,
  selectionSessions,
  monitor,
  sidePanelSupported: SIDE_PANEL_SUPPORTED,
  toOriginPattern,
  disconnectTab,
  removeConnectionOverlay,
  injectConnectionOverlay,
  broadcastPanelChanged,
  sweepOrphanQueuedScreenshots
});
tabLifecycle.register();
tabLifecycle.restore().catch((error) => {
  warnExtension("Failed to restore tab claims", { error: error instanceof Error ? error.message : String(error) });
});
chrome.runtime.onMessage.addListener(createRuntimeMessageListener({
  isSupportedMessage,
  handleMessage,
  broadcastTypes: BROADCAST_MESSAGE_TYPES,
  broadcast: broadcastPanelChanged
}));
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
