function createConnectionMonitor({
  claimedTabs,
  removeConnectionOverlay,
  extensionVersion,
  postJson,
  checkServerStatus,
  pollAgentActivity,
  broadcastPanelChanged,
  warn,
  setIntervalFn = (callback, delay) => setInterval(callback, delay),
  clearIntervalFn = (timer) => clearInterval(timer)
}) {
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
      clearIntervalFn(timer);
      timer = null;
    }
    if (activityTimer !== null) {
      clearIntervalFn(activityTimer);
      activityTimer = null;
    }
  }

  function ensure() {
    if (timer !== null)
      return;
    timer = setIntervalFn(() => {
      check().catch(() => {});
    }, 10000);
    activityTimer = setIntervalFn(() => {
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
      ok: await checkServerStatus(baseUrl, 1200)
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
      await removeConnectionOverlay(tabId);
    }
    broadcastPanelChanged();
    warn("Lost connection to OpenCode instance", {
      disconnectedInstances: Array.from(disconnected),
      remainingClaims: claimedTabs.size()
    });
    if (!claimedTabs.size())
      stop();
  }

  return { ensure, stop, check };
}

globalThis.createConnectionMonitor = createConnectionMonitor;
