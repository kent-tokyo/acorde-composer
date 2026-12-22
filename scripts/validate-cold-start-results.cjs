const fs = require('node:fs');
const path = require('node:path');
const { validSummary, engineErrors, runValidatorCli } = require('./lib/result-validation.cjs');
const { validEngineIdentity, validEnvironment } = require('./validate-performance-results.cjs');

function validateColdStartResults(inputPath = path.resolve('qa/performance-cold-start-results.json')) {
  const input = JSON.parse(fs.readFileSync(inputPath, 'utf8'));
  const errors = [];
  if (![1, 2].includes(input?.schemaVersion)) errors.push('schemaVersion must be 1 or 2');
  errors.push(...engineErrors(input, '1.2.0'));
  if (typeof input?.fixturePath !== 'string' || path.isAbsolute(input.fixturePath)) errors.push('fixturePath must be relative');
  if (!Number.isInteger(input?.iterations) || input.iterations < 3) errors.push('iterations must be at least 3');
  if (input?.schemaVersion === 2 && !validEngineIdentity(input.engine_identity)) errors.push('engine identity is invalid');
  if (input?.schemaVersion === 2 && !validEnvironment(input.environment)) errors.push('environment is invalid');
  if (!validSummary(input?.cold_start_ms)) errors.push('cold_start_ms summary is invalid');
  return { valid: errors.length === 0, errors };
}

if (require.main === module) runValidatorCli('cold start results', 'qa/performance-cold-start-results.json', validateColdStartResults);

module.exports = { validateColdStartResults };
