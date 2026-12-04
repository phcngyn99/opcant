"use strict";

function createClaimsStore({ storageArea = globalThis.chrome?.storage?.local || globalThis.chrome?.storage?.session } = {}) {
  const claims = new Map;
  const storageKey = "opencodeChromeAnnotationClaims";
  function storage() {
    return storageArea;
  }
  async function save() {
    const area = storage();
    if (!area)
      return;
    await area.set({
      [storageKey]: Array.from(claims.entries())
    });
  }
  return {
    async restore() {
      const area = storage();
      if (!area)
        return;
      const result = await area.get(storageKey);
      const entries = Array.isArray(result?.[storageKey]) ? result[storageKey] : [];
      claims.clear();
      for (const [tabId, claim] of entries) {
        if (Number.isFinite(Number(tabId)) && claim?.sessionId && claim?.baseUrl)
          claims.set(Number(tabId), claim);
      }
    },
    get(tabId) {
      if (tabId === undefined)
        return;
      return claims.get(tabId);
    },
    set(tabId, claim) {
      claims.set(tabId, claim);
      save().catch(() => {});
    },
    delete(tabId) {
      if (tabId === undefined)
        return false;
      const deleted = claims.delete(tabId);
      if (deleted)
        save().catch(() => {});
      return deleted;
    },
    entries() {
      return claims.entries();
    },
    values() {
      return claims.values();
    },
    size() {
      return claims.size;
    }
  };
}

var claimedTabs = createClaimsStore({ storageArea: globalThis.chrome?.storage?.local || globalThis.chrome?.storage?.session });
