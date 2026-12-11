// Browser smoke test for the WASM engine: loads src/engine/engine-client.js in
// Chromium, drives the engine Worker with the same JSON ops as the desktop
// engine, and checks parse, load, render, MIDI bytes and path rejection.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { chromium } = require('playwright');

const root = path.resolve(__dirname, '..');
const srcDir = path.join(root, 'src');
const MIME_TYPES = new Map([
  ['.html', 'text/html; charset=utf-8'],
  ['.js', 'application/javascript; charset=utf-8'],
  ['.wasm', 'application/wasm'],
]);
const FIXTURE = `<?xml version="1.0" encoding="UTF-8"?>
<score-partwise version="4.0">
  <part-list><score-part id="P1"><part-name>Piano</part-name></score-part></part-list>
  <part id="P1"><measure number="1">
    <attributes><divisions>480</divisions><key><fifths>0</fifths></key><time><beats>4</beats><beat-type>4</beat-type></time><clef><sign>G</sign><line>2</line></clef></attributes>
    <note><pitch><step>C</step><octave>4</octave></pitch><duration>1920</duration><voice>1</voice><type>whole</type></note>
  </measure></part>
</score-partwise>`;

if (!fs.existsSync(path.join(srcDir, 'engine/pkg/acorde_composer_engine_wasm_bg.wasm'))) {
  throw new Error('Engine WASM is missing. Run `npm run build:engine-wasm` first.');
}

const server = http.createServer((request, response) => {
  const pathname = decodeURIComponent(new URL(request.url || '/', 'http://localhost').pathname);
  if (pathname === '/') {
    response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    response.end('<!doctype html><title>engine</title>');
    return;
  }
  const target = path.resolve(srcDir, path.posix.normalize(pathname).replace(/^\/+/, ''));
  if (!target.startsWith(`${srcDir}${path.sep}`) || !fs.existsSync(target) || !fs.statSync(target).isFile()) {
    response.writeHead(404); response.end(); return;
  }
  response.writeHead(200, { 'cache-control': 'no-store', 'content-type': MIME_TYPES.get(path.extname(target)) || 'application/octet-stream' });
  fs.createReadStream(target).pipe(response);
});

(async () => {
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto(`${base}/`);
    const result = await page.evaluate(async ({ base, xml }) => {
      const { createEngineClient } = await import(`${base}/engine/engine-client.js`);
      const engine = createEngineClient({ workerUrl: `${base}/engine/engine-worker.js` });
      const out = {};
      out.ready = await engine.request({ op: 'inspect_engine' });
      const score = await engine.request({ op: 'parse_musicxml', xml });
      out.parsed = typeof score === 'object';
      await engine.request({ op: 'load_score', score });
      const svg = await engine.request({ op: 'render_current', width: 800 });
      out.svg = typeof svg === 'string' ? svg.startsWith('<svg') || svg.includes('<svg') : JSON.stringify(svg).includes('<svg');
      const midi = await engine.request({ op: 'serialize_midi', score });
      const bytes = Uint8Array.from(Array.isArray(midi) ? midi : midi.data || []);
      out.midiBytes = bytes.length;
      const reparsed = await engine.request({ op: 'parse_midi' }, bytes);
      out.midiParsed = typeof reparsed === 'object';
      try { await engine.request({ op: 'inspect_soundfont', path: '/x.sf2', max_bytes: 1, provider_version: '1' }); out.pathRejected = false; }
      catch (error) { out.pathRejected = error.message; }
      engine.close();
      return out;
    }, { base, xml: FIXTURE });
    assert.deepEqual(result.ready, { ready: true });
    assert.equal(result.parsed, true);
    assert.equal(result.svg, true, 'render_current returns SVG');
    assert.ok(result.midiBytes > 0, 'serialize_midi returns bytes');
    assert.equal(result.midiParsed, true, 'parse_midi accepts out-of-band bytes');
    assert.equal(result.pathRejected, 'soundfont-path-unsupported');
    assert.deepEqual(errors, []);
    console.log('engine WASM browser smoke test passed', result);
  } finally {
    await browser.close();
    server.close();
  }
})().catch((error) => { console.error(error); process.exit(1); });
