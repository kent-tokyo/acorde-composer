// Autosaved drafts of the open score. IndexedDB holds several generations per
// tab; localStorage is the fallback where IndexedDB is unavailable.
(function initDraftStore(root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.AcordeDraftStore = api;
})(typeof globalThis === 'object' ? globalThis : this, function draftStoreFactory() {
  'use strict';

  const MAX_GENERATIONS = 10;
  const GENERATION_MS = 60_000;

  // Drafts are ordered oldest first. A save within GENERATION_MS of the current
  // generation's start replaces it, so the history reaches back several minutes.
  function addDraft(drafts, draft, { max = MAX_GENERATIONS, generationMs = GENERATION_MS } = {}) {
    const next = drafts.slice();
    const last = next.findLastIndex((item) => item.session === draft.session);
    const startedAt = last >= 0 ? next[last].startedAt : null;
    if (last >= 0 && Date.parse(draft.savedAt) - Date.parse(startedAt) < generationMs) next.splice(last, 1, { ...draft, startedAt });
    else next.push({ ...draft, startedAt: draft.savedAt });
    return next.slice(-max);
  }

  const withoutSession = (drafts, session) => drafts.filter((item) => item.session !== session);

  function indexedDbBackend(indexedDB) {
    const open = () =>
      new Promise((resolve, reject) => {
        const request = indexedDB.open('acorde-composer-drafts', 1);
        request.onupgradeneeded = () => request.result.createObjectStore('drafts');
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
    // Read and write inside one transaction so tabs cannot overwrite each other.
    const transact = async (mode, change) => {
      const db = await open();
      try {
        return await new Promise((resolve, reject) => {
          const transaction = db.transaction('drafts', mode);
          const store = transaction.objectStore('drafts');
          const request = store.get('items');
          let value = [];
          request.onsuccess = () => {
            value = Array.isArray(request.result) ? request.result : [];
            if (change) {
              value = change(value);
              store.put(value, 'items');
            }
          };
          transaction.oncomplete = () => resolve(value);
          transaction.onerror = transaction.onabort = () => reject(transaction.error);
        });
      } finally {
        db.close();
      }
    };
    return { read: () => transact('readonly'), update: (change) => transact('readwrite', change) };
  }

  function storageBackend(storage, key = 'acorde-composer.drafts.v2') {
    const read = () => {
      try {
        const value = JSON.parse(storage.getItem(key) || '[]');
        return Array.isArray(value) ? value : [];
      } catch {
        return [];
      }
    };
    return {
      read: async () => read(),
      update: async (change) => {
        const next = change(read());
        storage.setItem(key, JSON.stringify(next));
        return next;
      },
    };
  }

  function createDraftStore({ indexedDB, storage, session }) {
    const backend = indexedDB ? indexedDbBackend(indexedDB) : storageBackend(storage);
    // Writes are queued so a clear cannot be overtaken by an earlier save.
    let queue = Promise.resolve();
    const update = (change) => {
      const result = queue.then(() => backend.update(change));
      queue = result.catch(() => {});
      return result;
    };
    return {
      list: async () => (await queue, await backend.read()).slice().reverse(),
      save: ({ name, score, savedAt = new Date().toISOString() }) => update((drafts) => addDraft(drafts, { session, name, score, savedAt })),
      // Removes this tab's drafts, once its score is saved.
      clear: () => update((drafts) => withoutSession(drafts, session)),
      discard: (sessions) => update((drafts) => drafts.filter((item) => !sessions.includes(item.session))),
    };
  }

  return { MAX_GENERATIONS, GENERATION_MS, addDraft, withoutSession, createDraftStore };
});
