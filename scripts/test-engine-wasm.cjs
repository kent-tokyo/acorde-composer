// Browser smoke test for the WASM engine: loads src/engine/engine-client.js in
// Chromium, drives the engine Worker with the same JSON ops as the desktop
// engine, and checks parse, load, render, MIDI bytes and path rejection.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');
const { startStaticServer } = require('./lib/static-server.cjs');

const root = path.resolve(__dirname, '..');
const srcDir = path.join(root, 'src');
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

(async () => {
  const { server, url: base } = await startStaticServer(srcDir);
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    // Any same-origin page works as a host for the module import; a 404 page keeps it blank.
    await page.goto(`${base}/__blank`);
    const result = await page.evaluate(
      async ({ base, xml }) => {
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
        try {
          await engine.request({ op: 'inspect_soundfont', path: '/x.sf2', max_bytes: 1, provider_version: '1' });
          out.pathRejected = false;
        } catch (error) {
          out.pathRejected = error.message;
        }
        engine.close();

        // An engine that never answers is replaced and gets the score back. The
        // silence is staged, because how long real work takes depends on the machine.
        class SilentOnHang extends Worker {
          postMessage(message) {
            if (message.request.op !== 'hang') super.postMessage(message);
          }
        }
        const watched = createEngineClient({ workerUrl: `${base}/engine/engine-worker.js`, WorkerImpl: SilentOnHang, timeoutMs: 15_000 });
        await watched.request({ op: 'load_score', score: await watched.request({ op: 'parse_musicxml', xml }) });
        out.busy = await watched.request({ op: 'hang' }).catch((error) => error.message);
        out.recovered = (await watched.request({ op: 'render_current', width: 800 })).includes('<svg');
        watched.close();
        return out;
      },
      { base, xml: FIXTURE },
    );
    assert.deepEqual(result.ready, { ready: true });
    assert.equal(result.parsed, true);
    assert.equal(result.svg, true, 'render_current returns SVG');
    assert.ok(result.midiBytes > 0, 'serialize_midi returns bytes');
    assert.equal(result.midiParsed, true, 'parse_midi accepts out-of-band bytes');
    assert.equal(result.pathRejected, 'soundfont-path-unsupported');
    assert.equal(result.busy, 'acorde engine stopped: no answer in time');
    assert.equal(result.recovered, true, 'the replaced engine holds the score again');
    assert.deepEqual(errors, []);
    console.log('engine WASM browser smoke test passed', result);
  } finally {
    await browser.close();
    server.close();
  }
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
