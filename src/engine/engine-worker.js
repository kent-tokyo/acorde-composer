// Module Web Worker that owns one Acorde Composer engine session.
// Messages in:  { id, request, bytes? }  (request = JSON op object, bytes = Uint8Array)
// Messages out: { id, ok, result?, error? }
import init, { ComposerEngine } from './pkg/acorde_composer_engine_wasm.js';

let engine = null;
const ready = init().then(() => {
  engine = new ComposerEngine();
});

self.addEventListener('message', async (event) => {
  const { id, request, bytes } = event.data || {};
  try {
    await ready;
    const json = JSON.stringify(request);
    const raw = bytes instanceof Uint8Array ? engine.handleWithBytes(json, bytes) : engine.handle(json);
    const response = JSON.parse(raw);
    self.postMessage({ id, ok: Boolean(response.ok), result: response.result, error: response.error });
  } catch (error) {
    // A trap or an out-of-memory error can leave the WASM instance unusable.
    self.postMessage({ id, ok: false, fatal: true, error: `acorde engine worker failed: ${error?.message || error}` });
  }
});
