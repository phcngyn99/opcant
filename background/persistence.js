"use strict";

function nextSendAttemptId() {
  try {
    return crypto.randomUUID();
  } catch {
    return `attempt-${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
  }
}

function createAnnotationPersistenceAdapter({ storageArea } = {}) {
  const storageKeys = {
    queues: "opencodeChromeAnnotationQueues",
    history: "opencodeChromeAnnotationSendHistory",
    inFlight: "opencodeChromeAnnotationInFlightSends"
  };
  let snapshotProvider = () => ({ queues: [], history: [], inFlight: [] });
  let writeTail = Promise.resolve();

  return {
    setSnapshotProvider(provider) {
      snapshotProvider = provider;
    },
    async load() {
      if (!storageArea)
        return null;
      return await storageArea.get(Object.values(storageKeys));
    },
    save() {
      if (!storageArea)
        return Promise.resolve();
      const source = snapshotProvider();
      const state = globalThis.structuredClone
        ? globalThis.structuredClone(source)
        : JSON.parse(JSON.stringify(source));
      const write = writeTail.then(() => storageArea.set({
        [storageKeys.queues]: state.queues,
        [storageKeys.history]: state.history,
        [storageKeys.inFlight]: state.inFlight
      }));
      writeTail = write.catch(() => {});
      return write;
    }
  };
}

function createAnnotationQueueStore(dependencies = {}) {
  const storageArea = dependencies.storageArea || globalThis.chrome?.storage?.local || globalThis.chrome?.storage?.session;
  const claimStore = dependencies.claimStore || claimedTabs;
  const replayStore = dependencies.replayStore || doneReplayStore;
  const persistence = createAnnotationPersistenceAdapter({ storageArea });
  const makeAttemptId = dependencies.makeAttemptId || nextSendAttemptId;
  const now = dependencies.now || (() => Date.now());
  const stores = {};

  persistence.setSnapshotProvider(() => ({
    queues: stores.queue.snapshot(),
    history: stores.history.snapshot(),
    inFlight: stores.inFlight.snapshot()
  }));
  const persist = () => persistence.save();
  stores.history = createSendHistoryStore({
    normalizeTargetMode: dependencies.normalizeTargetMode || normalizeTargetMode,
    makeAttemptId,
    now,
    reconcileHistory: dependencies.reconcileHistory || reconcileHistoryRecords,
    persist,
    replayStore
  });
  stores.inFlight = createInFlightStore({ makeAttemptId, now, persist });
  stores.queue = createAnnotationQueueRepository({
    persistence,
    claimStore,
    replayStore,
    historyStore: stores.history,
    inFlightStore: stores.inFlight,
    queueSummary: dependencies.queueSummary || toQueueSummary,
    attachmentKey: dependencies.attachmentKey || attachmentKey,
    normalizeTargetMode: dependencies.normalizeTargetMode || normalizeTargetMode,
    makeId: dependencies.makeId || (() => crypto.randomUUID()),
    now
  });
  return stores.queue;
}
