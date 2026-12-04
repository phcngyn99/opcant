"use strict";

function createAnnotationSendService({
  claims,
  queues,
  replay,
  activeSendScopes,
  nextSendAttemptId,
  now = () => Date.now(),
  buildClaimBody,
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
  summarize,
  attachmentKey,
  showAnnotationError,
  injectOverlay,
  showSendToast,
  log,
  warn
}) {
  async function archiveReplay(scope, attemptId, entry) {
    try {
      if (entry?.screenshot?.dataUrl && entry.id)
        await replay.save(scope, attemptId, entry.id, entry.screenshot.dataUrl);
      if (entry.attachment)
        await replay.save(scope, attemptId, attachmentKey(entry.id), entry.attachment);
    } catch (error) {
      const keys = [entry.id, ...(entry.attachment ? [attachmentKey(entry.id)] : [])];
      await Promise.all(keys.map((key) => replay.deleteRow(scope, attemptId, key).catch(() => {})));
      throw error;
    }
  }

  async function send(tab, options = {}) {
    const claim = claims.get(tab?.id);
    const scope = claim?.sessionId;
    if (scope && activeSendScopes.has(scope))
      throw new Error("A send is already running for this target");
    if (scope)
      activeSendScopes.add(scope);
    try {
      return await sendUnlocked(tab, options);
    } finally {
      if (scope)
        activeSendScopes.delete(scope);
    }
  }

  async function sendUnlocked(tab, { pageToast = true, waitingOnly = false } = {}) {
    const claim = claims.get(tab.id);
    if (!claim?.baseUrl || !claim?.sessionId)
      throw new Error("Tab is not connected to an OpenCode instance");
    const scope = claim.sessionId;
    const queued = queues.list(scope).filter((entry) => !waitingOnly || entry.waitingToSend);
    const hydrated = await queues.withScreenshots(scope, queued);
    if (!hydrated.length)
      return { ok: true, sent: 0 };
    let entries = hydrated.filter((entry) => (!entry?.hasScreenshot || entry?.screenshot?.dataUrl) && (!entry?.hasAttachment || entry.attachment));
    const missingShots = hydrated.filter((entry) => entry.hasScreenshot && !entry.screenshot?.dataUrl).length;
    const missingAttachments = hydrated.filter((entry) => entry.hasAttachment && !entry.attachment).length;
    const attemptId = nextSendAttemptId();
    const timestamp = now();
    await queues.setInFlight(scope, {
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
        await postJson(claim.baseUrl, "/claim", buildClaimBody(tab.id, claim.sessionId, claim));
      } catch {}
      const groups = groupEntriesByTarget(entries, normalizeTargetMode);
      const targets = { main: claim.sessionId, subagent: null };
      const targetSentAt = {};
      const targetExecutionIds = {};
      const targetTaskCounts = {};
      const currentHistory = await reconcileSentHistory(scope, claim);
      if (groups.subagent.length) {
        const pendingSub = selectSubagentTarget({
          history: currentHistory,
          mainSessionId: claim.sessionId,
          waitingEntry: groups.subagent[0],
          hasPendingExecution: (history, sessionId) => hasPendingExecution(history, sessionId)
        });
        try {
          targets.subagent = pendingSub || await ensureSendTarget(claim, "subagent");
          rememberTrackedSession(tab.id, targets.subagent);
        } catch (error) {
          errors.push(error instanceof Error ? error.message : String(error));
        }
      }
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
        const baselineActivity = await fetchSessionActivity(claim, sessionId);
        if (baselineActivity?.missing) {
          errors.push("This OpenCode session is gone; reconnect the panel");
          continue;
        }
        if (typeof baselineActivity?.instanceId !== "string" || !Number.isInteger(baselineActivity.executionId)) {
          errors.push("Restart the OpenCode plugin to enable Done tracking");
          continue;
        }
        if (["working", "queued"].includes(baselineActivity.state) || hasPendingExecution(currentHistory, sessionId, baselineActivity)) {
          for (const entry of group)
            waitingIds.add(entry.id);
          continue;
        }
        targetExecutionIds[sessionId] = {
          instanceId: baselineActivity.instanceId,
          executionId: baselineActivity.executionId
        };
        targetSentAt[sessionId] = now();
        const [entry, ...remainder] = group;
        attemptedIds.add(entry.id);
        await queues.setWaiting(scope, new Set([entry.id]), false);
        try {
          await archiveReplay(scope, attemptId, entry);
        } catch (error) {
          delete targetSentAt[sessionId];
          delete targetExecutionIds[sessionId];
          errors.push(`Could not save replay data: ${error instanceof Error ? error.message : String(error)}`);
          continue;
        }
        const result = await deliverQueueEntries(tab, claim, scope, sessionId, [entry]);
        sent += result.sent;
        if (result.sent > 0) {
          targetTaskCounts[sessionId] = result.sent;
          for (const waiting of remainder)
            waitingIds.add(waiting.id);
        } else {
          delete targetSentAt[sessionId];
          delete targetExecutionIds[sessionId];
        }
        if (result.failure)
          errors.push(result.failure.message);
      }
      await queues.setWaiting(scope, waitingIds, true);
      await queues.setWaiting(scope, new Set(queued.filter((entry) => !waitingIds.has(entry.id) && !attemptedIds.has(entry.id)).map((entry) => entry.id)), false);
      await queues.clearInFlight(scope);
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
          snapshots: entries.map(summarize)
        };
        await queues.recordAttempt(scope, record);
        warn("Failed to send queued annotations", {
          tabId: tab.id,
          sent,
          total: entries.length,
          error: record.error
        });
        await showAnnotationError(tab.id, `Failed to send queued annotations (${sent} of ${entries.length} delivered): ${record.error}`).catch(() => {});
        await injectOverlay(tab.id, true).catch(() => {});
        const unsent = queues.list(scope).map(summarize);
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
        snapshots: entries.map(summarize)
      };
      await queues.recordAttempt(scope, record);
      log("Queued annotations delivered to OpenCode instance", {
        tabId: tab.id,
        baseUrl: claim.baseUrl,
        sent
      });
      if (pageToast)
        await showSendToast(tab.id, `Sent ${sent} annotations to OpenCode`).catch(() => {});
      await injectOverlay(tab.id).catch(() => {});
      return { ok: true, sent, failed: 0, waiting: waitingIds.size, history: record };
    } catch (error) {
      const text = error instanceof Error ? error.message : String(error);
      try {
        await queues.clearInFlight(scope);
      } catch {}
      try {
        await queues.recordAttempt(scope, {
          attemptId,
          timestamp,
          status: sent > 0 ? "partial" : "failed",
          sentCount: sent,
          totalCount: entries.length,
          error: text,
          entryIds: entries.map((entry) => entry.id),
          snapshots: entries.map(summarize)
        });
      } catch {}
      throw error;
    }
  }

  return Object.freeze({ send });
}
