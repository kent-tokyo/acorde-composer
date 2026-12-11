// Promise wrapper around the engine Web Worker. Mirrors the request/response
// contract of the desktop stdin/stdout engine: `request(op)` resolves with
// `result` or rejects with `error`.
const MAX_PENDING_ENGINE_REQUESTS = 64;

export function createEngineClient({ workerUrl, WorkerImpl = globalThis.Worker } = {}) {
  if (!workerUrl) throw new TypeError('engine worker URL is required');
  const worker = new WorkerImpl(workerUrl, { type: 'module' });
  const pending = new Map();
  let nextId = 1;
  let closed = false;
  const failPending = (message) => { for (const { reject } of pending.values()) reject(new Error(message)); pending.clear(); };
  worker.addEventListener('message', (event) => {
    const { id, ok, result, error } = event.data || {};
    const item = pending.get(id);
    if (!item) return;
    pending.delete(id);
    ok ? item.resolve(result) : item.reject(new Error(error || 'acorde engine request failed'));
  });
  worker.addEventListener('error', (event) => { failPending(`acorde engine worker failed: ${event?.message || 'unknown error'}`); });
  return {
    // `bytes` (Uint8Array) fills the request's binary `data` field without a JSON number array.
    request(request, bytes = null) {
      if (closed) return Promise.reject(new Error('acorde engine session closed'));
      if (pending.size >= MAX_PENDING_ENGINE_REQUESTS) return Promise.reject(new Error('acorde engine request queue is full'));
      const id = nextId++;
      return new Promise((resolve, reject) => {
        pending.set(id, { resolve, reject });
        worker.postMessage(bytes ? { id, request, bytes } : { id, request });
      });
    },
    close() { if (closed) return; closed = true; failPending('acorde engine session closed'); worker.terminate(); },
  };
}
