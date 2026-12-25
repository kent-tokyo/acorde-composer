const fs = require('node:fs');
const path = require('node:path');
const { performance } = require('node:perf_hooks');
const { elapsed, localEngineCommand, startEngine, summarize } = require('./lib/engine-process.cjs');

const root = path.resolve(__dirname, '..');
const inputPath = path.resolve(process.argv[2] || 'qa/fixtures/performance/1000-measures.musicxml');
const iterations = Number(process.argv[3] || 3);
const outputPath = path.resolve(process.argv[4] || 'qa/performance-playback-results.json');
if (!Number.isInteger(iterations) || iterations < 3 || iterations > 100) throw new Error('iterations must be an integer from 3 to 100');
const xml = fs.readFileSync(inputPath, 'utf8');
const { child, call } = startEngine({ ...localEngineCommand(root), cwd: root });

(async () => {
  const parse = [];
  const playback = [];
  let eventCount = 0;
  const rssBefore = process.memoryUsage().rss;
  for (let index = 0; index < iterations; index += 1) {
    let start = performance.now();
    const parsed = await call({ op: 'parse_musicxml_report', xml });
    parse.push(elapsed(start));
    start = performance.now();
    const events = await call({ op: 'playback_events', score: parsed.score, bpm: 120 });
    playback.push(elapsed(start));
    eventCount = Array.isArray(events) ? events.length : 0;
  }
  const rssAfter = process.memoryUsage().rss;
  const report = {
    schemaVersion: 1,
    engine: 'acorde@1.2.0',
    fixturePath: path.relative(root, inputPath),
    iterations,
    eventCount,
    parse_ms: summarize(parse),
    playback_ms: summarize(playback),
    harness_memory: { rss_before_bytes: rssBefore, rss_after_bytes: rssAfter, rss_delta_bytes: rssAfter - rssBefore },
  };
  fs.writeFileSync(outputPath, `${JSON.stringify(report, null, 2)}\n`);
  process.stdout.write(`${JSON.stringify({ outputPath, iterations, eventCount, parse_ms: report.parse_ms, playback_ms: report.playback_ms, harness_memory: report.harness_memory })}\n`);
  child.stdin.end();
})().catch((error) => {
  process.stderr.write(`playback benchmark failed: ${error.message}\n`);
  child.kill();
  process.exitCode = 1;
});
