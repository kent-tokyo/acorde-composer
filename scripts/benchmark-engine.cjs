const fs = require('node:fs');
const path = require('node:path');
const { performance } = require('node:perf_hooks');
const { verifiedEngineBinary } = require('./engine-identity.cjs');
const { elapsed, startEngine, summarize } = require('./lib/engine-process.cjs');

const root = path.resolve(__dirname, '..');
const inputPath = path.resolve(process.argv[2] || path.join(root, 'qa/fixtures/multivoice-ui.musicxml'));
const requestedIterations = Number(process.argv[3] || 20);
if (!Number.isInteger(requestedIterations) || requestedIterations < 3 || requestedIterations > 1000) throw new Error('iterations must be an integer from 3 to 1000');
const iterations = requestedIterations;
const xml = fs.readFileSync(inputPath, 'utf8');
const { binary: command, identity } = verifiedEngineBinary({ root });
const { child, call } = startEngine({ command, cwd: root });

(async () => {
  const samples = { parse: [], load: [], render: [], serialize: [] };
  const memoryBefore = process.memoryUsage().rss;
  const cpuBefore = process.cpuUsage();
  for (let index = 0; index < iterations; index += 1) {
    let start = performance.now();
    const parsed = await call({ op: 'parse_musicxml_report', xml });
    samples.parse.push(elapsed(start));
    start = performance.now();
    await call({ op: 'load_score', score: parsed.score });
    samples.load.push(elapsed(start));
    start = performance.now();
    await call({ op: 'render_current', width: 900 });
    samples.render.push(elapsed(start));
    start = performance.now();
    await call({ op: 'serialize_musicxml', score: parsed.score });
    samples.serialize.push(elapsed(start));
  }
  const memoryAfter = process.memoryUsage().rss;
  const cpuAfter = process.cpuUsage(cpuBefore);
  process.stdout.write(
    JSON.stringify({
      input: path.relative(root, inputPath),
      iterations,
      engine_identity: identity,
      parse_ms: summarize(samples.parse),
      load_ms: summarize(samples.load),
      render_ms: summarize(samples.render),
      serialize_ms: summarize(samples.serialize),
      harness_memory: { rss_before_bytes: memoryBefore, rss_after_bytes: memoryAfter, rss_delta_bytes: memoryAfter - memoryBefore },
      harness_cpu: { user_us: cpuAfter.user, system_us: cpuAfter.system },
    }) + '\n',
  );
  child.stdin.end();
})().catch((error) => {
  process.stderr.write(`benchmark failed: ${error.message}\n`);
  child.kill();
  process.exitCode = 1;
});
