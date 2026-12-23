const fs = require('node:fs');
const path = require('node:path');
const { validSummary, engineErrors, runValidatorCli } = require('./lib/result-validation.cjs');

const METRICS = ['parse_ms', 'load_ms', 'render_ms', 'serialize_ms'];
function validEngineIdentity(value) {
  return (
    value &&
    typeof value === 'object' &&
    value.product === 'Acorde Composer' &&
    typeof value.commit === 'string' &&
    /^[0-9a-f]{7,64}$/i.test(value.commit) &&
    value.clean === true &&
    typeof value.binary === 'string' &&
    value.binary.length > 0 &&
    typeof value.sha256 === 'string' &&
    /^[0-9a-f]{64}$/i.test(value.sha256)
  );
}
function validEnvironment(value) {
  return value && typeof value === 'object' && ['platform', 'arch', 'os_release', 'node'].every((key) => typeof value[key] === 'string' && value[key].length > 0);
}

function validatePerformanceResults(inputPath = path.resolve('qa/performance-benchmark-results.json')) {
  const input = JSON.parse(fs.readFileSync(inputPath, 'utf8'));
  const errors = [];
  if (![1, 2].includes(input?.schemaVersion)) errors.push('schemaVersion must be 1 or 2');
  errors.push(...engineErrors(input, '3.3.1'));
  if (!Array.isArray(input?.profiles) || input.profiles.length === 0) errors.push('profiles must be non-empty');
  if (input?.schemaVersion === 2 && !validEngineIdentity(input.engine_identity)) errors.push('engine identity is invalid');
  if (input?.schemaVersion === 2 && !validEnvironment(input.environment)) errors.push('environment is invalid');
  const ids = new Set();
  for (const profile of Array.isArray(input?.profiles) ? input.profiles : []) {
    if (!profile || typeof profile !== 'object' || typeof profile.id !== 'string' || profile.id.length === 0) {
      errors.push('profile id is required');
      continue;
    }
    if (ids.has(profile.id)) errors.push(`duplicate profile id: ${profile.id}`);
    ids.add(profile.id);
    if (typeof profile.fixturePath !== 'string' || path.isAbsolute(profile.fixturePath)) errors.push(`fixturePath must be relative: ${profile.id}`);
    if (!Number.isInteger(profile.iterations) || profile.iterations < 3) errors.push(`iterations is invalid: ${profile.id}`);
    if (input?.schemaVersion === 2 && JSON.stringify(profile.engine_identity) !== JSON.stringify(input.engine_identity)) errors.push(`engine identity mismatch: ${profile.id}`);
    for (const metric of METRICS) {
      if (!validSummary(profile[metric])) {
        errors.push(`${metric} summary is invalid: ${profile.id}`);
      }
    }
    if (
      !profile.harness_memory ||
      !Number.isInteger(profile.harness_memory.rss_before_bytes) ||
      !Number.isInteger(profile.harness_memory.rss_after_bytes) ||
      !Number.isInteger(profile.harness_memory.rss_delta_bytes)
    )
      errors.push(`harness memory evidence is invalid: ${profile.id}`);
    if (
      !profile.harness_cpu ||
      !Number.isInteger(profile.harness_cpu.user_us) ||
      !Number.isInteger(profile.harness_cpu.system_us) ||
      profile.harness_cpu.user_us < 0 ||
      profile.harness_cpu.system_us < 0
    )
      errors.push(`harness CPU evidence is invalid: ${profile.id}`);
  }
  return { valid: errors.length === 0, profileCount: Array.isArray(input?.profiles) ? input.profiles.length : 0, errors };
}

if (require.main === module) runValidatorCli('performance results', 'qa/performance-benchmark-results.json', validatePerformanceResults);

module.exports = { validatePerformanceResults, METRICS, validEngineIdentity, validEnvironment };
