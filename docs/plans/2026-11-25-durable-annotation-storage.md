# Durable Annotation Storage Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** All panel data — to-do, in-progress, done history, tab↔session claims, and queued screenshots — survives a browser restart, until the user removes it or the OpenCode session is gone.

**Architecture:** Move metadata (claims, queues, send history, in-flight markers) from `chrome.storage.session` to `chrome.storage.local`. Move queued screenshot bytes out of metadata into the existing IndexedDB store (`opcant-done-replay`), keyed `[scope, "queued", entryId]`, so the 700 ms autosave never re-serializes image bytes. Dead OpenCode sessions are detected lazily via the plugin's `/activity` endpoint (404) and purged.

**Tech Stack:** Chrome MV3 service worker (`background.js`), `chrome.storage.local`, IndexedDB, existing verify harness (`scripts/verify-send-loss-proof.mjs`, vm sandbox).

---

## Design summary (from brainstorming, user-confirmed)

- Everything persists across browser restart unless the user removes it or the OpenCode session is gone.
- Metadata in `chrome.storage.local`; screenshot bytes in IndexedDB (autosave must not rewrite images).
- Screenshot bytes are saved **before** the queue entry is enqueued; enqueue failure removes the bytes (no entry without its image, no image without its entry).
- Dead-session purge is lazy (plugin not reachable at browser startup ≠ session gone). A 404 from `/activity?sessionId=...` purges claim + queue + history + in-flight + IndexedDB rows for that scope.
- Startup orphan sweep deletes IndexedDB "queued" rows with no matching queue entry (crash-between-writes protection).
- Non-goals: no export/archive UI, no sync, no new message types, no panel-side changes.

## Decision log

| Decision | Alternatives | Why |
|---|---|---|
| Metadata in `chrome.storage.local` | Keep session storage | Feature requires restart survival |
| Screenshot bytes in IndexedDB | Bytes inline in local storage | `save()` rewrites the whole blob every edit; inline images make every keystroke re-serialize megabytes |
| Save bytes before enqueue metadata | Metadata first | A queued entry without its image is worse than no entry |
| Lazy purge on `/activity` 404 | Startup sweep of claims | Plugin is often not running when the browser starts; startup sweep would drop live sessions |
| Orphan sweep at worker startup | None | Protects against crash between byte-write and metadata-write |
| Failed IndexedDB write rejects enqueue | Silent image-less queue | Matches "queue survives failed send" spirit; user sees toast and can retry |
| No data migration from session storage | Migrate on first restore | Session storage is empty after a browser restart; migration is impossible and unnecessary |

## Key facts about the current code (verify before editing)

- `createClaimsStore` (background.js:1566) and `createAnnotationQueueStore` (background.js:1762) each have a private `storage()` returning `chrome.storage?.session || chrome.storage?.local`.
- Queues are keyed by **scope = OpenCode session id**, not tab id (`queueScopeForTab`, background.js:2145). Tab close deletes the claim but not the queue data, so data already survives reconnects to the same session.
- `toQueueSummary` (background.js:59) sets `hasScreenshot` from `entry.screenshot.dataUrl`.
- `add()` (background.js:1998) normalizes + pushes + `save()`. On `save()` failure it rolls the entry back and rethrows.
- `remove()` (background.js:2033), `clear()` (2049), `take()` (2057) drop entries; none touch IndexedDB today.
- `recordAttempt` (2104) prunes replay rows for evicted history attempts via `deleteReplayAttempts` (1920).
- `deliverQueueEntries` (2242) POSTs `entry.screenshot` and removes each delivered entry from the queue.
- `sendQueuedAnnotationsUnlocked` (2283) copies `entry.screenshot.dataUrl` into the attempt keys of `doneReplayStore` **before** sending (2295-2296), sets in-flight, sends, records history.
- `queue_shots` handler (2643) returns `{ [entryId]: dataUrl }` read inline from entries.
- `done_shots` handler (2653) already loads from `doneReplayStore`.
- `panel_get_state` (2693) calls `fetchClaimActivity` (2548, queries by tabId) and `reconcileSentHistory`.
- `fetchSessionActivity` (2573) queries `/activity?sessionId=...` with `throwOnHttp: false`. The plugin returns **404 "Session is closed or not available"** for an unknown session (plugin/v2/index.js:428) and 200 with `activity: null` when the session exists but is idle. 404 is the only reliable "session gone" signal.
- `submitPanelAnnotation` (≈2500) builds `screenshot` and calls `annotationQueues.add` — inherits the new behavior automatically.
- The verify harness (scripts/verify-send-loss-proof.mjs) stubs `chrome.storage.session` only, and provides no `indexedDB` in the vm sandbox. `doneReplayStore.database()` rejects without it; today every IDB call in tests silently fails-and-is-caught.

## Convention reminders for the implementer

- **No code comments** anywhere (repo hard rule; record decisions in this plan/commits instead).
- Styles/DOM: not touched by this plan.
- Run checks after every task:

```bash
for file in background.js sidepanel.js sidepanel-picker.js sidepanel-dev.js injected/*.js plugin/v2/index.js; do node --check "$file" || exit 1; done
node scripts/verify-send-loss-proof.mjs
```

- Work on branch `feature/durable-annotation-storage` created from `develop`. Commit after every task.

---

### Task 1: Flip metadata storage to `chrome.storage.local`

**Files:**
- Modify: `background.js:1569-1571` (createClaimsStore.storage)
- Modify: `background.js:1769-1771` (createAnnotationQueueStore.storage)
- Modify: `scripts/verify-send-loss-proof.mjs:82` (stub `chrome.storage`)
- Test: `scripts/verify-send-loss-proof.mjs` (add restart case)

**Step 1: Update the test stub so `storage.local` exists (and keep `session` for contrast).**

In `scripts/verify-send-loss-proof.mjs`, replace:

```js
  storage: { session: sessionArea },
```

with:

```js
  storage: { session: sessionArea, local: localArea },
```

and rename/define `localArea` as a **separate** backing store from `sessionArea` so tests prove the code reads `local`:

```js
const sessionData = {};
const localData = {};
const sessionArea = { /* existing get/set bound to sessionData */ };
const localArea = {
  async get(keys) {
    if (typeof keys === "string") return { [keys]: localData[keys] };
    if (Array.isArray(keys)) return Object.fromEntries(keys.map((k) => [k, localData[k]]));
    return { ...localData };
  },
  async set(obj) { Object.assign(localData, obj); },
};
```

(Rename the old `storeData` uses inside `sessionArea` to `sessionData`.)

**Step 2: Add a failing test** at the end of the verify script (before the final success log):

```js
{
  const store = createAnnotationQueueStore();
  await store.restore();
  await store.add("sess-restart", seedEntryBody("restart-1"));
  const fresh = createAnnotationQueueStore();
  await fresh.restore();
  const list = fresh.list("sess-restart");
  assert.equal(list.length, 1, "queue survives a fresh restore");
  assert.equal(list[0].comment, "restart-1");
}
```

Note: `seedEntry` in the harness is keyed by tab scope helpers — reuse its body shape; `seedEntryBody(comment)` just returns the entry object (`page`, `element`, `viewport`, `screenshot`). If the harness's existing `seedEntry` writes through `annotationQueues.add(scopeOf(tabId), ...)`, add a plain helper instead:

```js
function seedEntryBody(comment) {
  return {
    comment,
    page: { url: "https://example.com/", title: "Example" },
    element: { selector: "#x", tag: "div", role: null, text: "hi", className: "a b" },
    viewport: null,
    screenshot: { mime: "image/png", dataUrl: "data:image/png;base64,AAA" },
  };
}
```

**Step 3: Run.** Expected: FAIL (restore reads `session`, which the new store no longer writes).

**Step 4: Implement.** In both stores change:

```js
  function storage() {
    return chrome.storage?.local || chrome.storage?.session;
  }
```

**Step 5: Run.** Expected: PASS (all cases).

**Step 6: Commit** `feat: persist annotation metadata in chrome.storage.local`

---

### Task 2: Fake IndexedDB in the test harness + `doneReplayStore` queued-key API

**Files:**
- Modify: `scripts/verify-send-loss-proof.mjs` (add fake `indexedDB` to sandbox)
- Modify: `background.js:1624-1705` (`createDoneReplayStore`)

**Step 1: Add the fake to the harness** (before `vm.createContext`), and add `indexedDB` to the sandbox object:

```js
function createFakeIndexedDB() {
  const rows = new Map();
  const req = (value) => {
    const r = { result: value, onsuccess: null, onerror: null, onupgradeneeded: null };
    queueMicrotask(() => { if (r.onsuccess) r.onsuccess(); else if (r.onerror) r.onerror(); });
    return r;
  };
  return {
    rows,
    open(name, version) {
      const db = {
        objectStoreNames: { contains: () => true },
        transaction(_store, _mode) {
          const doneP = { oncomplete: null, onabort: null, onerror: null };
          const finish = () => { if (doneP.oncomplete) doneP.oncomplete(); };
          const store = {
            put(value, key) {
              const r = req(undefined);
              queueMicrotask(() => { rows.set(key, value); r.onsuccess(); });
              return r;
            },
            get(key) {
              const r = req(rows.get(key));
              return r;
            },
            getAll() {
              const r = req([...rows.values()]);
              return r;
            },
            delete(key) {
              const r = req(undefined);
              queueMicrotask(() => { rows.delete(key); r.onsuccess(); });
              return r;
            },
          };
          queueMicrotask(finish);
          return { objectStore: () => store, oncomplete: null, set oncomplete(v) {}, ...doneP, get oncomplete() { return doneP.oncomplete; } };
        },
      };
      const request = { result: db, onerror: null, onupgradeneeded: null };
      queueMicrotask(() => { if (request.onsuccess) request.onsuccess(); });
      request.onsuccess = null;
      return request;
    },
  };
}
```

Simpler and sufficient — the fake must satisfy exactly these calls in `createDoneReplayStore`: `open(...)` with `onupgradeneeded`/`onsuccess`; `transaction(...)` with `objectStore(...)` returning `put/get/getAll/delete` request objects whose `onsuccess` fires asynchronously; and `transaction.oncomplete` firing after the last request. If the version above misbehaves, write the minimal fake that makes the existing store's four operations work — do not modify the store to fit the fake.

Add `indexedDB: createFakeIndexedDB(),` to the `sandbox` object.

**Step 2: Refactor `createDoneReplayStore` to named internal functions** and expose queued-key helpers. Keep the object-store name, db name, version, and key format (`JSON.stringify([scope, attemptId, entryId])`) exactly as they are. New public surface:

```js
const QUEUED_SCREENSHOT_ATTEMPT_ID = "queued";
```

declared at module level next to `MAX_SEND_HISTORY_PER_TAB`. Inside the store:

```js
async function saveQueued(scope, entryId, dataUrl) {
  return save(scope, QUEUED_SCREENSHOT_ATTEMPT_ID, entryId, dataUrl);
}
async function loadQueued(scope, entryId) {
  return load(scope, QUEUED_SCREENSHOT_ATTEMPT_ID, entryId);
}
async function deleteQueued(scope, entryId) {
  return deleteRow(scope, QUEUED_SCREENSHOT_ATTEMPT_ID, entryId);
}
async function deleteRow(scope, attemptId, entryId) {
  const db = await database();
  const transaction = db.transaction("screenshots", "readwrite");
  const done = transactionDone(transaction);
  await requestValue(transaction.objectStore("screenshots").delete(key(scope, attemptId, entryId)));
  await done;
}
async function listByAttempt(attemptId) {
  const db = await database();
  const transaction = db.transaction("screenshots", "readonly");
  const result = await requestValue(transaction.objectStore("screenshots").getAll());
  await done2(transaction);
  return (result || []).filter((row) => row && row.attemptId === attemptId);
}
```

(`deleteRow` is the per-row primitive; the existing `deleteAttempt(scope, attemptId)` stays and can be reimplemented on top of it or left as is.)

Also add, for the orphan sweep:

```js
async function listQueued() {
  return listByAttempt(QUEUED_SCREENSHOT_ATTEMPT_ID);
}
```

**Step 3: Run** both checks. Expected: PASS (existing behavior unchanged; fake IDB makes previously-swallowed IDB errors real — if any existing case now fails because it relied on silent IDB failure, fix the case, not the store).

**Step 4: Commit** `feat: queued-screenshot keys and row primitives in replay store`

---

### Task 3: Queue entries persist bytes out-of-line

**Files:**
- Modify: `background.js:1782-1800` (`normalizeEntry`)
- Modify: `background.js:59-88` (`toQueueSummary`)
- Modify: `background.js:1998-2018` (`add`)
- Test: `scripts/verify-send-loss-proof.mjs`

**Step 1: Write the failing tests:**

```js
{
  const store = createAnnotationQueueStore();
  await store.add("sess-bytes", seedEntryBody("with shot"));
  const localRaw = localData.opencodeChromeAnnotationQueues;
  const serialized = JSON.stringify(localRaw);
  assert.ok(!serialized.includes("data:image/png;base64,AAA"), "dataUrl must not live in chrome.storage");
  const rows = [...indexedDBFake.rows.values()];
  assert.ok(rows.some((r) => r.scope === "sess-bytes" && r.attemptId === "queued"), "byte saved under queued key");
}
```

And a rollback case: make the fake IDB throw once (add a `failNextPut` flag to the fake), assert `store.add` rejects and no metadata entry exists, then assert no byte row was left behind.

**Step 2: Implement.**

`normalizeEntry` — replace the screenshot branch:

```js
      screenshot: null,
      screenshotMime: entry.screenshot && typeof entry.screenshot.mime === "string"
        ? entry.screenshot.mime
        : "image/png",
      hasScreenshot: entry.hasScreenshot === true
        || !!(entry.screenshot && typeof entry.screenshot.dataUrl === "string"),
```

`add` — after `normalizeEntry`, before the map push:

```js
      const dataUrl = entry?.screenshot && typeof entry.screenshot.dataUrl === "string"
        ? entry.screenshot.dataUrl
        : null;
      if (dataUrl)
        await doneReplayStore.saveQueued(tabId, normalized.id, dataUrl);
```

and in the existing `catch` around `save()`, add `await doneReplayStore.deleteQueued(tabId, normalized.id).catch(() => {});` before the rethrow.

`toQueueSummary` line 85:

```js
    hasScreenshot: entry?.hasScreenshot === true || !!(entry?.screenshot && typeof entry.screenshot.dataUrl === "string"),
```

**Step 3: Run.** Existing cases that seed via `seedEntry` keep working (add saves bytes to the fake, metadata has no dataUrl). Expected: PASS.

**Step 4: Commit** `feat: store queued screenshots in IndexedDB, metadata only in chrome.storage`

---

### Task 4: Delete paths remove the bytes

**Files:**
- Modify: `background.js:2033-2062` (`remove`, `clear`, `take`)
- Test: verify script

**Step 1: Failing tests** — after `remove` / `clear` / `take`, assert the fake IDB has no remaining row with `attemptId === "queued"` for that scope, while history rows (attempt UUIDs) are untouched.

**Step 2: Implement.**

`remove`: capture the entry before filtering, then:

```js
      const removed = list.find((entry) => entry.id === id);
      ...
      if (removed?.hasScreenshot)
        doneReplayStore.deleteQueued(tabId, removed.id).catch(() => {});
```

(fire-and-forget is fine here — the sweep covers orphans; do not fail the removal if bytes are gone.)

`clear` / `take`: before dropping the map entry, collect ids and delete:

```js
      const ids = list.filter((e) => e?.hasScreenshot && e.id).map((e) => e.id);
      for (const id of ids)
        doneReplayStore.deleteQueued(tabId, id).catch(() => {});
```

**Step 3: Run.** PASS all.

**Step 4: Commit** `feat: queue delete paths purge screenshot bytes`

---

### Task 5: Hydration — `queue_shots` and the send path read bytes back

**Files:**
- Modify: `background.js:2643-2652` (`queue_shots` handler)
- Modify: `background.js:2283-2300` (`sendQueuedAnnotationsUnlocked` entries acquisition)
- Add store method: `withScreenshots(tabId, entries)` next to `list`
- Test: verify script

**Step 1: Failing tests:**
- `queue_shots` behavior: call the background `runMessageAction`-equivalent if exposed, or directly assert `withScreenshots` returns entries with `screenshot.dataUrl` restored from IDB and `screenshotMime` respected.
- Send path: existing send cases must still deliver the screenshot to `/annotation` bodies (`annotationBodies` assertions). Add one case where the entry came through `restore()` (no inline dataUrl) and assert the POSTed annotation still contains the screenshot dataUrl.

**Step 2: Implement the store method:**

```js
    async withScreenshots(tabId, entries) {
      const list = Array.isArray(entries) ? entries : [];
      return Promise.all(list.map(async (entry) => {
        if (!entry?.id || !entry.hasScreenshot || entry.screenshot?.dataUrl)
          return entry;
        const dataUrl = await doneReplayStore.loadQueued(tabId, entry.id).catch(() => null);
        if (!dataUrl)
          return entry;
        return { ...entry, screenshot: { mime: entry.screenshotMime || "image/png", dataUrl } };
      }));
    },
```

`queue_shots` handler:

```js
  if (message.type === "queue_shots") {
    if (tab?.id === undefined)
      throw new Error("No active tab found");
    const scope = queueScopeForTab(tab?.id);
    const entries = await annotationQueues.withScreenshots(scope, annotationQueues.list(scope));
    const shots = {};
    for (const entry of entries) {
      if (entry?.screenshot?.dataUrl && entry.id)
        shots[entry.id] = entry.screenshot.dataUrl;
    }
    return { ok: true, shots };
  }
```

`sendQueuedAnnotationsUnlocked` line 2288:

```js
  const entries = await annotationQueues.withScreenshots(scope, annotationQueues.list(scope));
```

Everything downstream (archive copy at 2295, `deliverQueueEntries`, snapshots) works unchanged.

**Step 3: Run.** PASS all.

**Step 4: Commit** `feat: hydrate queued screenshots from IndexedDB for panel and send`

---

### Task 6: Dead-session purge

**Files:**
- Modify: `background.js:2573-2592` (`fetchSessionActivity`)
- Add: `purge(scope)` method on the queue store; `purgeDisconnectedScope(tabId, claim)` helper near `fetchSessionActivity`
- Modify: `background.js:2693-2719` (`panel_get_state`)
- Test: verify script

**Step 1: Failing tests** — stub `/activity?sessionId=sess-X` to return 404 `jsonResponse(404, { ok: false, error: "Session is closed or not available in this OpenCode instance" })`; seed a claim + queue + history + IDB rows for that scope; invoke `panel_get_state` (via `sandbox.runMessageAction` if exposed, else replicate: call `fetchSessionActivity` and the purge helper). Assert: claim gone from `claimedTabs`, queue/history/in-flight gone, all IDB rows for the scope gone. Second test: plugin unreachable (fetch throws) → nothing purged.

**Step 2: Implement.**

`fetchSessionActivity` — right after `const response = await fetchJson(...)`:

```js
    if (response?.status === 404)
      return { missing: true };
```

`reconcileSentHistory` (2610) filter:

```js
  const activities = Object.fromEntries(entries.filter(([, activity]) => activity && !activity.missing));
```

Store method `purge`:

```js
    async purge(tabId) {
      const attemptIds = (sendHistory.get(tabId) || []).map((record) => record.attemptId);
      const queuedIds = (queues.get(tabId) || []).filter((e) => e?.hasScreenshot && e.id).map((e) => e.id);
      queues.delete(tabId);
      sendHistory.delete(tabId);
      inFlightSends.delete(tabId);
      await save();
      await Promise.all([
        deleteReplayAttempts(tabId, attemptIds),
        Promise.all(queuedIds.map((id) => doneReplayStore.deleteQueued(tabId, id).catch(() => {}))),
        doneReplayStore.deleteScope(tabId).catch(() => {}),
      ]);
    },
```

Helper (place near `fetchSessionActivity`):

```js
async function purgeDisconnectedScope(tabId, claim) {
  const scope = claim?.sessionId;
  if (!scope)
    return false;
  await annotationQueues.purge(scope).catch(() => {});
  claimedTabs.delete(tabId);
  return true;
}
```

`panel_get_state` — after `const claim = ...` and before `const scope = ...`:

```js
    if (claim) {
      const self = await fetchSessionActivity(claim, claim.sessionId);
      if (self?.missing)
        await purgeDisconnectedScope(tabId, claim);
    }
    const activeClaim = claimedTabs.get(tabId) || null;
    const scope = activeClaim ? queueScopeForTab(tabId) : null;
```

and use `activeClaim` in place of `claim` for the response body and `fetchClaimActivity`.

**Step 3: Run.** PASS all.

**Step 4: Commit** `feat: purge scope data when the OpenCode session is gone`

---

### Task 7: Startup orphan sweep

**Files:**
- Modify: background.js worker-init section (find the existing `annotationQueues.restore()` / `claimedTabs.restore()` call site and run the sweep right after)
- Test: verify script

**Step 1: Failing test** — put rows into the fake IDB under `queued` with scopes/ids that have no queue entries; run the sweep (export it on sandbox as `sweepOrphanQueuedScreenshots`); assert orphans gone, referenced rows kept.

**Step 2: Implement** (module level, after `annotationQueues` declaration):

```js
async function sweepOrphanQueuedScreenshots() {
  try {
    const rows = await doneReplayStore.listQueued();
    const referenced = new Set;
    for (const [scope, list] of annotationQueues.scopes())
      for (const entry of list)
        if (entry?.hasScreenshot && entry.id)
          referenced.add(JSON.stringify([scope, entry.id]));
    for (const row of rows || []) {
      if (row?.scope && row?.entryId && !referenced.has(JSON.stringify([row.scope, row.entryId])))
        await doneReplayStore.deleteQueued(row.scope, row.entryId).catch(() => {});
    }
  } catch {}
}
```

Add a read-only `scopes()` accessor to the store returning `Array.from(queues.entries())`.

Call it in the init path after restores (fire-and-forget with `.catch(() => {})` is acceptable; the sweep is itself try/catch'd).

**Step 3: Run.** PASS all.

**Step 4: Commit** `feat: sweep orphaned queued screenshots at worker startup`

---

### Task 8: Manifest permission + version + docs

**Files:**
- Modify: `manifest.json` (add `"unlimitedStorage"` to `permissions`; bump `version`/`version_name` to `1.12.0`)
- Modify: `README.md` (behavior note: queue, history, and connection survive a browser restart; data is removed by Clear/delete or when the OpenCode session is gone)
- Modify: `MEMORY.md` (append one line: storage layout decision and why)
- Test: full check suite

**Step 1:** Make the edits. Confirm `permissions` array in `manifest.json` gains `"unlimitedStorage"` without removing anything.

**Step 2:** Run full checks + preview smoke test (`python3 -m http.server 4180`, open `sidepanel.html?activity=done`) — the dev stub is storage-free, expect no change.

**Step 3:** Commit `feat: durable annotation storage across browser restarts (1.12.0)`

---

## Completion checklist

- [ ] All verify cases pass (`node scripts/verify-send-loss-proof.mjs`)
- [ ] `node --check` clean on all JS files
- [ ] No comments added to code files
- [ ] `chrome.storage.local` holds no base64 image data (grep `background.js` for inline `dataUrl` persistence)
- [ ] Manual: queue note → quit Chrome → reopen → to-do/in-progress/done intact, images render, send works
- [ ] Manual: stop OpenCode plugin → panel refresh → claim purged, panel shows disconnected
- [ ] README + MEMORY.md updated, version bumped

## Review-driven addenda

1. Legacy entries queued before this feature carry inline bytes in storage; on first restore after the upgrade they keep `hasScreenshot: true` but the bytes are not backfilled into IndexedDB. One-time loss, bounded: the previous build kept the bytes in `chrome.storage.session`, cleared at browser restart. Accepted in the decision log's spirit; no migration.
2. Task 7's orphan sweep must treat a row as referenced only via queue entries; entries whose bytes failed cleanup reference nothing, so the sweep keys off `hasScreenshot`-flagged queue entries only.
