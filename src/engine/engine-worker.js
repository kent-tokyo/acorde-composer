// Module Web Worker that owns one Acorde Composer engine session.
// Messages in:  { id, request, bytes? }  (request = JSON op object, bytes = Uint8Array)
// Messages out: { id, ok, result?, error? }
import init, { ComposerEngine } from './pkg/acorde_composer_engine_wasm.js';
import { createPatcher } from './svg-patch.js';

// A worker that replaces this one must not reuse its revisions, or its changes
// could be applied to a drawing they were not made from (formal/tla/Engine.tla).
const patch = createPatcher(Date.now());

let engine = null;
const ready = init().then(() => {
  engine = new ComposerEngine();
});

self.addEventListener('message', async (event) => {
  const { id, request, bytes } = event.data || {};
  try {
    await ready;
    // `base` asks for a rendering as changes to the one the editor shows.
    const { base, ...plain } = request;
    const json = JSON.stringify(plain);
    const raw = bytes instanceof Uint8Array ? engine.handleWithBytes(json, bytes) : engine.handle(json);
    const response = JSON.parse(raw);
    const result = response.ok && plain.op === 'render_current' && base !== undefined ? patch(response.result, base) : response.result;
    self.postMessage({ id, ok: Boolean(response.ok), result, error: response.error });
  } catch (error) {
    // A trap or an out-of-memory error can leave the WASM instance unusable.
    self.postMessage({ id, ok: false, fatal: true, error: `acorde engine worker failed: ${error?.message || error}` });
  }
});
