// Checks and command-line handling shared by the performance result validators.
const path = require('node:path');

const validSummary = (value) => Boolean(value) && ['p50', 'p95', 'max'].every((key) => Number.isFinite(value[key]) && value[key] >= 0);

const engineErrors = (input, version) => (input?.engine === `acorde@${version}` ? [] : [`engine must be pinned to acorde@${version}`]);

function runValidatorCli(label, defaultPath, validate) {
  try {
    const result = validate(path.resolve(process.argv[2] || defaultPath));
    process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
    if (!result.valid) process.exitCode = 1;
  } catch (error) {
    process.stderr.write(`${label} validation failed: ${error.message}\n`);
    process.exitCode = 1;
  }
}

module.exports = { validSummary, engineErrors, runValidatorCli };
