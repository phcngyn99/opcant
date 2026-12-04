"use strict";

var QUEUED_SCREENSHOT_ATTEMPT_ID = "queued";
function createDoneReplayStore({ indexedDB = globalThis.indexedDB } = {}) {
  let databasePromise = null;
  function database() {
    if (databasePromise)
      return databasePromise;
    databasePromise = new Promise((resolve, reject) => {
      if (!indexedDB) {
        reject(new Error("Screenshot replay storage is unavailable"));
        return;
      }
      const request = indexedDB.open("opcant-done-replay", 1);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains("screenshots"))
          db.createObjectStore("screenshots");
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error || new Error("Could not open screenshot replay storage"));
    });
    return databasePromise;
  }
  function requestValue(request) {
    return new Promise((resolve, reject) => {
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error || new Error("Screenshot replay storage failed"));
    });
  }
  function transactionDone(transaction) {
    return new Promise((resolve, reject) => {
      transaction.oncomplete = resolve;
      transaction.onabort = () => reject(transaction.error || new Error("Screenshot replay storage aborted"));
      transaction.onerror = () => reject(transaction.error || new Error("Screenshot replay storage failed"));
    });
  }
  function key(scope, attemptId, entryId) {
    return JSON.stringify([scope, attemptId, entryId]);
  }
  async function save(scope, attemptId, entryId, dataUrl) {
    const db = await database();
    const transaction = db.transaction("screenshots", "readwrite");
    const done = transactionDone(transaction);
    const storage = transaction.objectStore("screenshots");
    const id = key(scope, attemptId, entryId);
    await Promise.all([requestValue(storage.put({ scope, attemptId, entryId, dataUrl }, id)), done]);
  }
  async function load(scope, attemptId, entryId) {
    const db = await database();
    const transaction = db.transaction("screenshots", "readonly");
    const done = transactionDone(transaction);
    const [result] = await Promise.all([requestValue(transaction.objectStore("screenshots").get(key(scope, attemptId, entryId))), done]);
    return typeof result?.dataUrl === "string" || Array.isArray(result?.dataUrl) ? result.dataUrl : null;
  }
  async function deleteRow(scope, attemptId, entryId) {
    const db = await database();
    const transaction = db.transaction("screenshots", "readwrite");
    const done = transactionDone(transaction);
    await Promise.all([requestValue(transaction.objectStore("screenshots").delete(key(scope, attemptId, entryId))), done]);
  }
  async function deleteAttempt(scope, attemptId) {
    const db = await database();
    const transaction = db.transaction("screenshots", "readwrite");
    const done = transactionDone(transaction);
    const storage = transaction.objectStore("screenshots");
    const rows = await requestValue(storage.getAll());
    const deletes = [];
    for (const row of rows || []) {
      if (row?.scope === scope && row?.attemptId === attemptId)
        deletes.push(requestValue(storage.delete(key(scope, attemptId, row.entryId))));
    }
    await Promise.all([...deletes, done]);
  }
  async function deleteScope(scope) {
    const db = await database();
    const transaction = db.transaction("screenshots", "readwrite");
    const done = transactionDone(transaction);
    const storage = transaction.objectStore("screenshots");
    const rows = await requestValue(storage.getAll());
    const deletes = [];
    for (const row of rows || []) {
      if (row?.scope === scope)
        deletes.push(requestValue(storage.delete(key(scope, row.attemptId, row.entryId))));
    }
    await Promise.all([...deletes, done]);
  }
  async function listByAttempt(attemptId) {
    const db = await database();
    const transaction = db.transaction("screenshots", "readonly");
    const done = transactionDone(transaction);
    const [keys] = await Promise.all([requestValue(transaction.objectStore("screenshots").getAllKeys()), done]);
    const rows = [];
    for (const rowKey of keys || []) {
      try {
        const [scope, rowAttemptId, entryId] = JSON.parse(rowKey);
        if (rowAttemptId === attemptId)
          rows.push({ scope, attemptId: rowAttemptId, entryId });
      } catch {}
    }
    return rows;
  }
  async function saveQueued(scope, entryId, dataUrl) {
    return await save(scope, QUEUED_SCREENSHOT_ATTEMPT_ID, entryId, dataUrl);
  }
  async function loadQueued(scope, entryId) {
    return await load(scope, QUEUED_SCREENSHOT_ATTEMPT_ID, entryId);
  }
  async function deleteQueued(scope, entryId) {
    return await deleteRow(scope, QUEUED_SCREENSHOT_ATTEMPT_ID, entryId);
  }
  async function listQueued() {
    return await listByAttempt(QUEUED_SCREENSHOT_ATTEMPT_ID);
  }
  return {
    save,
    load,
    deleteRow,
    deleteAttempt,
    deleteScope,
    listByAttempt,
    saveQueued,
    loadQueued,
    deleteQueued,
    listQueued
  };
}
var doneReplayStore = createDoneReplayStore({ indexedDB: globalThis.indexedDB });
