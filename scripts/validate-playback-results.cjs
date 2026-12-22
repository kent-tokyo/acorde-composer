const fs = require('node:fs');
const path = require('node:path');
const { validSummary, engineErrors, runValidatorCli } = require('./lib/result-validation.cjs');

function validatePlaybackResults(inputPath = path.resolve('qa/performance-playback-results.json')) {
  const input = JSON.parse(fs.readFileSync(inputPath, 'utf8'));
  const errors = [];
  if (input?.schemaVersion !== 1) errors.push('schemaVersion must be 1');
  errors.push(...engineErrors(input, '1.2.0'));
  if (typeof input?.fixturePath !== 'string' || path.isAbsolute(input.fixturePath)) errors.push('fixturePath must be relative');
  if (!Number.isInteger(input?.iterations) || input.iterations < 3) errors.push('iterations must be at least 3');
  if (!Number.isInteger(input?.eventCount) || input.eventCount < 0) errors.push('eventCount must be non-negative');
  if (!validSummary(input?.parse_ms)) errors.push('parse_ms summary is invalid');
  if (!validSummary(input?.playback_ms)) errors.push('playback_ms summary is invalid');
  const memory = input?.harness_memory;
  if (!memory || !['rss_before_bytes', 'rss_after_bytes', 'rss_delta_bytes'].every((key) => Number.isInteger(memory[key]))) errors.push('harness_memory is invalid');
  return { valid: errors.length === 0, errors };
}

if (require.main === module) runValidatorCli('playback results', 'qa/performance-playback-results.json', validatePlaybackResults);

module.exports = { validatePlaybackResults };
