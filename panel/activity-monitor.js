function createPanelActivityMonitor({
  documentApi,
  windowApi,
  locationApi,
  EventSourceConstructor,
  getState,
  refreshState,
  refreshPermissions,
  reportVisibility,
  updateActivityClock,
  refreshSessions,
  now = () => Date.now(),
  setIntervalFn = (callback, delay) => setInterval(callback, delay),
  clearIntervalFn = (timer) => clearInterval(timer)
}) {
  let activityStream = null;
  let activityStreamUrl = "";
  let activityStreamRetryAt = 0;
  let activityUpdatePending = false;
  let pollingActivity = false;
  let lastActivityPollAt = 0;
  let started = false;
  const intervals = [];

  function syncActivityStream() {
    const state = getState();
    const claim = state.claim;
    const url = !documentApi.hidden && state.tab?.id && claim?.baseUrl && locationApi.protocol === "chrome-extension:"
      ? `${claim.baseUrl}/activity/events?tabId=${state.tab.id}&sessionId=${encodeURIComponent(claim.sessionId)}`
      : "";
    if (url === activityStreamUrl && (!url || activityStream?.readyState !== EventSourceConstructor.CLOSED || now() < activityStreamRetryAt))
      return;
    activityStream?.close();
    activityStream = null;
    activityStreamUrl = url;
    if (!url)
      return;
    activityStreamRetryAt = now() + 10000;
    activityStream = new EventSourceConstructor(url);
    activityStream.onmessage = () => { void pollActivity(true); };
  }

  async function pollActivity(pushed = false) {
    activityUpdatePending ||= pushed;
    const state = getState();
    if (!state.claim || state.loading || state.pending || documentApi.hidden || pollingActivity)
      return;
    const active = documentApi.activeElement;
    if (active && (active.isContentEditable || active.tagName === "TEXTAREA" || active.tagName === "INPUT"))
      return;
    const activeWork = state.activity?.state === "working" || state.activity?.state === "queued" ||
      state.queue.some((entry) => entry.waitingToSend) ||
      state.history.some((record) => record.status === "sent" || record.status === "partial");
    const time = now();
    const interval = activeWork && activityStream?.readyState !== EventSourceConstructor.OPEN ? 250 : 1000;
    if (!activityUpdatePending && time - lastActivityPollAt < interval)
      return;
    activityUpdatePending = false;
    lastActivityPollAt = time;
    pollingActivity = true;
    try {
      await refreshState();
    } finally {
      pollingActivity = false;
      if (activityUpdatePending)
        void pollActivity();
    }
  }

  function onVisibilityChange() {
    void reportVisibility();
    syncActivityStream();
    if (!documentApi.hidden)
      void pollActivity(true);
  }

  function onPageHide() {
    stop();
  }

  function onSessionRefresh() {
    const state = getState();
    if (!state.claim && !state.connectingId && !state.loading && !documentApi.hidden && documentApi.activeElement?.tagName !== "INPUT")
      void refreshSessions({ quiet: true });
  }

  function onClock() {
    const state = getState();
    if (state.claim && state.activity && !documentApi.hidden)
      updateActivityClock();
  }

  function start() {
    if (started)
      return;
    started = true;
    documentApi.addEventListener("visibilitychange", onVisibilityChange);
    windowApi.addEventListener("pagehide", onPageHide);
    void reportVisibility();
    syncActivityStream();
    intervals.push(setIntervalFn(() => { void pollActivity(); }, 250));
    intervals.push(setIntervalFn(onClock, 1000));
    intervals.push(setIntervalFn(refreshPermissions, 2500));
    intervals.push(setIntervalFn(onSessionRefresh, 10000));
  }

  function stop() {
    if (!started)
      return;
    started = false;
    documentApi.removeEventListener("visibilitychange", onVisibilityChange);
    windowApi.removeEventListener("pagehide", onPageHide);
    for (const timer of intervals.splice(0))
      clearIntervalFn(timer);
    activityStream?.close();
    activityStream = null;
    activityStreamUrl = "";
  }

  return { start, stop, pollActivity, syncActivityStream };
}
