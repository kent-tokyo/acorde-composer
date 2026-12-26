// Promise wrapper around the engine Web Worker. Mirrors the request/response
// contract of the desktop stdin/stdout engine: `request(op)` resolves with
// `result` or rejects with `error`.
//
// An engine that stops answering (a crafted score can keep it busy for good) or
// traps is replaced by a new one, which gets the last score back. Undo history
// does not survive that.
const MAX_PENDING_ENGINE_REQUESTS = 64;
const REQUEST_TIMEOUT_MS = 60_000;
const SLOW_REQUEST_TIMEOUT_MS = 300_000;
const SLOW_OPS = new Set(['export_pdf', 'prepare_soundfont_playback']);
// A score with the measures an edit changed put into the one before. Only the
// objects on the way to them are new.
export function applyScorePatch(previous, { patch, score }) {
  const parts = score.parts.map((part, p) => ({
    ...part,
    staves: part.staves.map((staff, s) => {
      const before = previous.parts[p].staves[s].measures;
      if (p !== patch.part || s !== patch.staff) return { ...staff, measures: before };
      const measures = before.slice();
      measures.splice(patch.start, patch.measures.length, ...patch.measures);
      return { ...staff, measures };
    }),
  }));
  return { ...score, parts };
}

// Ops whose result is the score the engine session now holds.
const SESSION_OPS = new Set(['load_score', 'replace_score', 'apply_command', 'undo', 'redo']);
// Ops whose result carries a parsed score that `load_parsed` can load.
const PARSE_OPS = new Set(['parse_musicxml_report', 'parse_abc_report', 'parse_midi_report', 'parse_mxl_report', 'import_score_report']);

export function createEngineClient({ workerUrl, WorkerImpl = globalThis.Worker, timeoutMs = null } = {}) {
  if (!workerUrl) throw new TypeError('engine worker URL is required');
  const pending = new Map();
  let nextId = 1;
  let closed = false;
  let worker = null;
  let timer = null;
  let sessionScore = null;
  let parsedScore = null;

  const failPending = (message) => {
    for (const { reject } of pending.values()) reject(new Error(message));
    pending.clear();
  };
  // Only the oldest request is being worked on, so only it is timed.
  const watch = () => {
    clearTimeout(timer);
    const oldest = pending.values().next().value;
    if (!oldest) return;
    const limit = timeoutMs ?? (SLOW_OPS.has(oldest.op) ? SLOW_REQUEST_TIMEOUT_MS : REQUEST_TIMEOUT_MS);
    timer = setTimeout(() => restart('acorde engine stopped: no answer in time'), limit);
  };
  const send = (request, bytes, item) => {
    const id = nextId++;
    pending.set(id, item);
    worker.postMessage(bytes ? { id, request, bytes } : { id, request });
    if (pending.size === 1) watch();
  };
  const spawn = () => {
    const current = new WorkerImpl(workerUrl, { type: 'module' });
    worker = current;
    current.addEventListener('message', (event) => {
      if (current !== worker) return;
      const { id, ok, result, error, fatal } = event.data || {};
      const item = pending.get(id);
      if (!item) return;
      if (fatal) return restart(error);
      pending.delete(id);
      const value = ok && result?.patch ? applyScorePatch(sessionScore, result) : result;
      if (ok && SESSION_OPS.has(item.op)) sessionScore = value;
      if (ok && PARSE_OPS.has(item.op)) parsedScore = value.score;
      if (ok && item.op === 'load_parsed') sessionScore = parsedScore;
      ok ? item.resolve(value) : item.reject(new Error(error || 'acorde engine request failed'));
      watch();
    });
    current.addEventListener('error', (event) => {
      if (current === worker) restart(`acorde engine stopped: ${event?.message || 'worker error'}`);
    });
  };
  const restart = (message) => {
    // Giving the score back must not itself restart the engine over and over.
    if ([...pending.values()].some((item) => item.restoring)) sessionScore = null;
    clearTimeout(timer);
    worker.terminate();
    failPending(message);
    spawn();
    if (sessionScore) send({ op: 'load_score', score: sessionScore }, null, { op: 'load_score', restoring: true, resolve() {}, reject() {} });
  };
  spawn();

  return {
    // `bytes` (Uint8Array) fills the request's binary `data` field without a JSON number array.
    request(request, bytes = null) {
      if (closed) return Promise.reject(new Error('acorde engine session closed'));
      if (pending.size >= MAX_PENDING_ENGINE_REQUESTS) return Promise.reject(new Error('acorde engine request queue is full'));
      // Only with a score to patch into.
      const message = request.op === 'apply_command' && sessionScore ? { ...request, patch: true } : request;
      return new Promise((resolve, reject) => send(message, bytes, { op: request.op, resolve, reject }));
    },
    // The score the engine session holds, or null before one is loaded.
    sessionScore: () => sessionScore,
    close() {
      if (closed) return;
      closed = true;
      clearTimeout(timer);
      failPending('acorde engine session closed');
      worker.terminate();
    },
  };
}
