const fs = require('node:fs');
const path = require('node:path');
const { validSummary, engineErrors, runValidatorCli } = require('./lib/result-validation.cjs');

const METRICS = ['layout_ms', 'svg_ms', 'svg_metadata_ms', 'repeat_render_ms'];
function validateRenderResults(inputPath = path.resolve('qa/performance-render-results.json')) {
  const input = JSON.parse(fs.readFileSync(inputPath, 'utf8'));
  const errors = [];
  if (input?.schemaVersion !== 1) errors.push('schemaVersion must be 1');
  errors.push(...engineErrors(input, '1.2.0'));
  if (typeof input?.fixturePath !== 'string' || path.isAbsolute(input.fixturePath)) errors.push('fixturePath must be relative');
  if (!Number.isInteger(input?.iterations) || input.iterations < 3) errors.push('iterations must be at least 3');
  for (const metric of METRICS) {
    if (!validSummary(input?.[metric])) errors.push(`${metric} summary is invalid`);
  }
  return { valid: errors.length === 0, errors };
}

if (require.main === module) runValidatorCli('render results', 'qa/performance-render-results.json', validateRenderResults);

module.exports = { validateRenderResults };
