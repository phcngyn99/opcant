export function createActivityService({
  activities,
  activityStreams,
  claims,
  instanceId,
  maxActivities = 200,
  now = () => new Date().toISOString()
}) {
  function setActivity(sessionID, state, detail, executionId) {
    if (typeof sessionID !== "string" || !sessionID) return;
    const previous = activities.get(sessionID);
    const updatedAt = now();
    activities.set(sessionID, {
      sessionId: sessionID,
      instanceId,
      state,
      since: state === previous?.state ? previous.since : updatedAt,
      updatedAt,
      executionId: Number.isInteger(executionId) ? executionId : Number(previous?.executionId) || 0,
      detail: detail || null
    });
    for (const [stream, { tabId, sessionId }] of activityStreams) {
      const claim = claims.get(tabId);
      if (claim?.sessionId !== sessionId) {
        stream.end();
      } else if (sessionID === sessionId || claim.trackedSessionIds?.includes(sessionID)) {
        if (!stream.write("data: activity\n\n")) stream.end();
      }
    }
    if (activities.size > maxActivities) {
      const oldest = [...activities.entries()]
        .sort((a, b) => Date.parse(a[1].updatedAt) - Date.parse(b[1].updatedAt));
      for (const [id] of oldest.slice(0, activities.size - maxActivities)) activities.delete(id);
    }
  }

  function activityFor(sessionID) {
    return typeof sessionID === "string" ? activities.get(sessionID) || null : null;
  }

  function applyExecutionEvent(event) {
    const sessionID = event?.data?.sessionID;
    switch (event?.type) {
      case "session.execution.started": {
        const previous = activities.get(sessionID);
        setActivity(sessionID, "working", null, (Number(previous?.executionId) || 0) + 1);
        return true;
      }
      case "session.execution.succeeded":
        setActivity(sessionID, "done");
        return true;
      case "session.execution.failed":
        setActivity(sessionID, "failed", event.data.error ? String(event.data.error) : null);
        return true;
      case "session.execution.cancelled":
      case "session.execution.aborted":
        setActivity(sessionID, "cancelled");
        return true;
      case "session.execution.queued":
      case "session.inbox.enqueued": {
        const current = activities.get(sessionID);
        if (!current || current.state !== "working") setActivity(sessionID, "queued");
        return true;
      }
      default:
        return false;
    }
  }

  return { setActivity, activityFor, applyExecutionEvent };
}
