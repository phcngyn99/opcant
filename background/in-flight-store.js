"use strict";

function createInFlightStore({ makeAttemptId, now, persist }) {
  const sendsByScope = new Map;

  function normalize(snapshot) {
    if (!snapshot || typeof snapshot !== "object")
      return null;
    const entryIds = Array.isArray(snapshot.entryIds) ? snapshot.entryIds.filter((id) => typeof id === "string" && id) : [];
    if (!entryIds.length)
      return null;
    return {
      attemptId: typeof snapshot.attemptId === "string" && snapshot.attemptId ? snapshot.attemptId : makeAttemptId(),
      timestamp: Number.isFinite(snapshot.timestamp) ? snapshot.timestamp : now(),
      entryIds,
      totalCount: Number.isFinite(snapshot.totalCount) && snapshot.totalCount >= 0 ? Math.floor(snapshot.totalCount) : entryIds.length
    };
  }

  function restore(entries, scopeKeyOf) {
    sendsByScope.clear();
    for (const [key, snapshot] of entries || []) {
      const scope = scopeKeyOf(key);
      const normalized = normalize(snapshot);
      if (scope && normalized)
        sendsByScope.set(scope, normalized);
    }
  }

  return {
    restore,
    snapshot: () => Array.from(sendsByScope.entries()),
    entries: () => sendsByScope.entries(),
    dropScope: (scope) => sendsByScope.delete(scope),
    get(scope) {
      return scope == null ? null : sendsByScope.get(scope) || null;
    },
    async set(scope, snapshot) {
      if (scope == null)
        return null;
      const normalized = normalize(snapshot);
      if (!normalized)
        return null;
      sendsByScope.set(scope, normalized);
      await persist();
      return normalized;
    },
    async clear(scope) {
      if (scope == null || !sendsByScope.has(scope))
        return false;
      sendsByScope.delete(scope);
      await persist();
      return true;
    }
  };
}
