"use strict";

function createTabLifecycle({
  chromeApi,
  claims,
  queues,
  selectionSessions,
  monitor,
  sidePanelSupported,
  toOriginPattern,
  disconnectTab,
  removeConnectionOverlay,
  injectConnectionOverlay,
  broadcastPanelChanged,
  sweepOrphanQueuedScreenshots
}) {
  async function restore() {
    await claims.restore();
    await queues.restore();
    sweepOrphanQueuedScreenshots().catch(() => {});
    for (const [tabId, claim] of Array.from(claims.entries())) {
      try {
        const tab = await chromeApi.tabs.get(tabId);
        const nextOrigin = toOriginPattern(tab?.url);
        if (!nextOrigin || claim.origin && nextOrigin !== claim.origin) {
          claims.delete(tabId);
          continue;
        }
        await injectConnectionOverlay(tabId);
      } catch {
        claims.delete(tabId);
      }
    }
    broadcastPanelChanged();
    if (claims.size())
      monitor.ensure();
  }

  function register() {
    chromeApi.tabs.onRemoved.addListener((tabId) => {
      selectionSessions.delete(tabId);
      claims.delete(tabId);
      if (!claims.size())
        monitor.stop();
    });

    chromeApi.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
      if (changeInfo.status === "loading" && selectionSessions.delete(tabId))
        broadcastPanelChanged();
      if (changeInfo.status !== "complete")
        return;
      const claim = claims.get(tabId);
      if (!claim)
        return;
      const nextOrigin = toOriginPattern(tab?.url);
      if (nextOrigin && claim.origin && nextOrigin !== claim.origin) {
        disconnectTab({ ...tab, id: tabId }).catch(() => {});
        return;
      }
      if (sidePanelSupported) {
        removeConnectionOverlay(tabId);
        broadcastPanelChanged();
        return;
      }
      injectConnectionOverlay(tabId);
    });

    chromeApi.tabs.onActivated.addListener(({ tabId }) => {
      if (sidePanelSupported) {
        broadcastPanelChanged();
        return;
      }
      if (claims.get(tabId))
        injectConnectionOverlay(tabId);
    });
  }

  return { register, restore };
}
