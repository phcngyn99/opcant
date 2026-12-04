"use strict";

function groupEntriesByTarget(entries, normalizeMode) {
  return {
    main: entries.filter((entry) => normalizeMode(entry.targetMode) === "main"),
    subagent: entries.filter((entry) => normalizeMode(entry.targetMode) === "subagent")
  };
}

function selectSubagentTarget({ history, mainSessionId, waitingEntry, hasPendingExecution }) {
  const previousTargets = history.flatMap((record) =>
    (record.targetSessionIds || []).filter((id) => id !== mainSessionId));
  const activeTarget = previousTargets.find((id) => hasPendingExecution(history, id));
  return activeTarget || (waitingEntry?.waitingToSend ? previousTargets[0] : null) || null;
}
