// Browser file access for the Composer host.
// Chromium: File System Access API (open/save in place, recent files kept as
// handles in IndexedDB). Other browsers: <input type=file> to open and a
// download to save.

const RECENT_FILES_LIMIT = 8;
const DB_NAME = 'acorde-composer';
const STORE = 'recent-files';

export const hasFileSystemAccess = () => typeof globalThis.showOpenFilePicker === 'function' && typeof globalThis.showSaveFilePicker === 'function';

function pickerTypes(filters = []) {
  return filters.map(({ name, extensions, mime = 'application/octet-stream' }) => ({
    description: name,
    accept: { [mime]: extensions.map((extension) => `.${extension}`) },
  }));
}

function inputPick(filters) {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = filters.flatMap(({ extensions }) => extensions.map((extension) => `.${extension}`)).join(',');
    input.style.display = 'none';
    let settled = false;
    const finish = (file) => {
      if (settled) return;
      settled = true;
      input.remove();
      resolve(file);
    };
    input.addEventListener('change', () => finish(input.files?.[0] ? { file: input.files[0], handle: null } : null));
    input.addEventListener('cancel', () => finish(null));
    document.body.append(input);
    input.click();
  });
}

/** Ask the user for one file. Resolves `{ file, handle }` or null when cancelled. */
export async function pickFile(filters) {
  if (!hasFileSystemAccess()) return inputPick(filters);
  try {
    const [handle] = await globalThis.showOpenFilePicker({ multiple: false, types: pickerTypes(filters), excludeAcceptAllOption: false });
    return handle ? { file: await handle.getFile(), handle } : null;
  } catch (error) {
    if (error?.name === 'AbortError') return null;
    throw error;
  }
}

function download(name, data, mime) {
  const blob = data instanceof Blob ? data : new Blob([data], { type: mime });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.style.display = 'none';
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

async function writeHandle(handle, data) {
  const writable = await handle.createWritable();
  await writable.write(data);
  await writable.close();
}

/**
 * Save data. With a handle, writes in place; otherwise asks for a target
 * (Chromium) or downloads. Resolves `{ name, handle }`, or null when cancelled.
 */
export async function saveFile({ suggestedName, data, mime = 'application/octet-stream', filters = [], handle = null }) {
  if (handle) {
    await writeHandle(handle, data);
    return { name: handle.name, handle };
  }
  if (!hasFileSystemAccess()) {
    download(suggestedName, data, mime);
    return { name: suggestedName, handle: null };
  }
  try {
    const target = await globalThis.showSaveFilePicker({ suggestedName, types: pickerTypes(filters) });
    await writeHandle(target, data);
    return { name: target.name, handle: target };
  } catch (error) {
    if (error?.name === 'AbortError') return null;
    throw error;
  }
}

function openDb() {
  return new Promise((resolve, reject) => {
    if (!globalThis.indexedDB) {
      reject(new Error('IndexedDB is unavailable'));
      return;
    }
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function withStore(mode, action) {
  const db = await openDb();
  try {
    return await new Promise((resolve, reject) => {
      const transaction = db.transaction(STORE, mode);
      const result = action(transaction.objectStore(STORE));
      transaction.oncomplete = () => resolve(result?.result ?? result);
      transaction.onerror = () => reject(transaction.error);
    });
  } finally {
    db.close();
  }
}

/** Recent files are kept only where file handles can be stored (Chromium). */
export async function readRecentFiles() {
  if (!hasFileSystemAccess()) return [];
  try {
    const items = await withStore('readonly', (store) => store.get('items'));
    return Array.isArray(items) ? items.filter((item) => item?.handle).slice(0, RECENT_FILES_LIMIT) : [];
  } catch {
    return [];
  }
}

export async function rememberRecentFile(handle) {
  if (!handle || !hasFileSystemAccess()) return;
  const items = await readRecentFiles();
  const kept = [];
  for (const item of items) {
    try {
      if (!(await item.handle.isSameEntry(handle))) kept.push(item);
    } catch {
      kept.push(item);
    }
  }
  kept.unshift({ name: handle.name, handle, openedAt: new Date().toISOString() });
  try {
    await withStore('readwrite', (store) => store.put(kept.slice(0, RECENT_FILES_LIMIT), 'items'));
  } catch {}
}

export async function clearRecentFiles() {
  try {
    await withStore('readwrite', (store) => store.put([], 'items'));
  } catch {}
}

/** Re-open a stored handle, asking for read permission again when needed. */
export async function fileFromHandle(handle) {
  const options = { mode: 'read' };
  if ((await handle.queryPermission?.(options)) !== 'granted' && (await handle.requestPermission?.(options)) !== 'granted') {
    throw new Error('Permission to read the file was not granted');
  }
  return handle.getFile();
}
