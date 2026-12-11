// Browser stand-in for electron/provider-runtime.cjs. A web page cannot start
// local executables, so external AI/OMR providers report a stable failure.
const MAX_PROVIDER_OUTPUT_BYTES = 4 * 1024 * 1024;
const MAX_PROVIDER_INPUT_BYTES = 512 * 1024;
const MAX_PROVIDER_ARGS_BYTES = 16 * 1024;
const MAX_PROVIDER_TIMEOUT_MS = 60 * 1000;

function runJsonProvider() {
  return Promise.resolve({ status: 'failed', error: 'provider-unsupported-in-browser' });
}

module.exports = { MAX_PROVIDER_ARGS_BYTES, MAX_PROVIDER_INPUT_BYTES, MAX_PROVIDER_OUTPUT_BYTES, MAX_PROVIDER_TIMEOUT_MS, runJsonProvider };
