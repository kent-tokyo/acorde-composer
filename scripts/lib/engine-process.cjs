// Shared by the engine benchmarks: talks to a native engine process, one JSON line per request.
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const readline = require('node:readline');
const { performance } = require('node:perf_hooks');

// The packaged engine when it has been built, otherwise `cargo run`.
function localEngineCommand(root) {
  const packaged = path.join(root, 'build', 'engine', `acorde-composer-engine${process.platform === 'win32' ? '.exe' : ''}`);
  if (fs.existsSync(packaged)) return { command: packaged, args: [] };
  return { command: 'cargo', args: ['run', '--quiet', '--manifest-path', path.join(root, 'engine', 'Cargo.toml')] };
}

function startEngine({ command, args = [], cwd }) {
  const child = spawn(command, args, { cwd, stdio: ['pipe', 'pipe', 'inherit'] });
  const pending = [];
  const failPending = (message) => {
    while (pending.length) pending.shift().reject(new Error(message));
  };
  const output = readline.createInterface({ input: child.stdout });
  output.on('line', (line) => {
    const item = pending.shift();
    if (!item) return;
    try {
      const response = JSON.parse(line);
      response.ok ? item.resolve(response.result) : item.reject(new Error(response.error || 'engine request failed'));
    } catch (error) {
      item.reject(error);
    }
  });
  const call = (request) =>
    new Promise((resolve, reject) => {
      pending.push({ resolve, reject });
      child.stdin.write(`${JSON.stringify(request)}\n`);
    });
  child.on('error', (error) => failPending(`engine failed to start: ${error.message}`));
  child.on('exit', () => failPending('engine exited before completing the benchmark'));
  return { child, call };
}

const elapsed = (start) => performance.now() - start;

function summarize(values) {
  const sorted = values.slice().sort((left, right) => left - right);
  const percentile = (fraction) => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * fraction))];
  return { p50: Number(percentile(0.5).toFixed(3)), p95: Number(percentile(0.95).toFixed(3)), max: Number(sorted.at(-1).toFixed(3)) };
}

module.exports = { elapsed, localEngineCommand, startEngine, summarize };
