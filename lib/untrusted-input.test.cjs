const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const zlib = require('node:zlib');
const { pathToFileURL } = require('node:url');
const { contentChanges, notationLosses } = require('./fidelity.cjs');
const { createSupportBundle } = require('./support-bundle.cjs');

const load = (file) => import(pathToFileURL(path.resolve(__dirname, '..', file)));

test('unclosed comments, instructions and doctypes are compared in linear time', () => {
  for (const mark of ['<!--', '<?', '<!DOCTYPE', '<beam ']) {
    const source = `<score-partwise><![CDATA[${mark.repeat(200_000)}]]></score-partwise>`;
    const start = Date.now();
    notationLosses(source, '');
    contentChanges(source, '');
    assert.ok(Date.now() - start < 2000, `${mark} took ${Date.now() - start} ms`);
  }
});

test('comments are still left out of the comparison', () => {
  const note = '<note><pitch><step>C</step><octave>4</octave></pitch></note>';
  assert.deepEqual(notationLosses(`<!-- ${note} -->`, ''), []);
  assert.deepEqual(notationLosses(`<a><!-- ${note} --></a><!-- open`, ''), []);
  assert.equal(notationLosses(`<!-- c -->${note}`, '')[0].code, 'composer.fidelity.notes');
});

// A one-entry archive with its container file, deflated.
function mxl(score) {
  const local = [];
  const central = [];
  let offset = 0;
  for (const [name, data] of [
    ['META-INF/container.xml', Buffer.from('<rootfile full-path="s.xml"/>')],
    ['s.xml', score],
  ]) {
    const packed = zlib.deflateRawSync(data);
    const header = Buffer.alloc(30);
    header.writeUInt16LE(name.length, 26);
    const entry = Buffer.alloc(46);
    entry.writeUInt16LE(8, 10);
    entry.writeUInt32LE(packed.length, 20);
    entry.writeUInt16LE(name.length, 28);
    entry.writeUInt32LE(offset, 42);
    header.writeUInt16LE(8, 8);
    local.push(header, Buffer.from(name), packed);
    central.push(entry, Buffer.from(name));
    offset += 30 + name.length + packed.length;
  }
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(2, 10);
  end.writeUInt32LE(offset, 16);
  return new Uint8Array(Buffer.concat([...local, ...central, end]));
}

test('an .mxl entry is unpacked only up to the limit', async () => {
  const { musicXmlFromMxl } = await load('src/host/mxl.js');
  const bytes = mxl(Buffer.alloc(200_000, 32));
  assert.equal((await musicXmlFromMxl(bytes, { limit: 200_000 })).length, 200_000);
  await assert.rejects(musicXmlFromMxl(bytes, { limit: 100_000 }), /unpacks to more/);
});

function fakeWorkers() {
  const workers = [];
  class Worker {
    constructor() {
      this.sent = [];
      this.listeners = {};
      this.terminated = false;
      workers.push(this);
    }
    addEventListener(type, listener) {
      this.listeners[type] = listener;
    }
    postMessage(message) {
      this.sent.push(message);
    }
    terminate() {
      this.terminated = true;
    }
    answer(reply = {}) {
      const { id, request } = this.sent.at(-1);
      this.listeners.message({ data: { id, ok: true, result: request.score, ...reply } });
    }
  }
  return { workers, Worker };
}

test('an engine that does not answer is replaced and gets the score back', async () => {
  const { createEngineClient } = await load('src/engine/engine-client.js');
  const { workers, Worker } = fakeWorkers();
  const client = createEngineClient({ workerUrl: 'w.js', WorkerImpl: Worker, timeoutMs: 20 });
  const loading = client.request({ op: 'load_score', score: { title: 'kept' } });
  workers[0].answer();
  await loading;
  await assert.rejects(client.request({ op: 'render_current' }), /no answer in time/);
  assert.equal(workers.length, 2);
  assert.ok(workers[0].terminated);
  assert.deepEqual(workers[1].sent[0].request, { op: 'load_score', score: { title: 'kept' } });
  workers[1].answer();
  client.close();
});

test('a trapped engine is replaced, and a score that traps on restore is dropped', async () => {
  const { createEngineClient } = await load('src/engine/engine-client.js');
  const { workers, Worker } = fakeWorkers();
  const client = createEngineClient({ workerUrl: 'w.js', WorkerImpl: Worker });
  const loading = client.request({ op: 'load_score', score: { title: 'bad' } });
  workers[0].answer();
  await loading;
  const rendering = client.request({ op: 'render_current' });
  workers[0].answer({ ok: false, fatal: true, error: 'trap' });
  await assert.rejects(rendering, /trap/);
  workers[1].answer({ ok: false, fatal: true, error: 'trap again' });
  assert.equal(workers.length, 3);
  assert.equal(workers[2].sent.length, 0);
  assert.equal(client.sessionScore(), null);
  client.close();
});

test('the support bundle removes secrets whatever the key is called', () => {
  const { diagnostics } = createSupportBundle({ diagnostics: [{ access_token: 'x', 'Set-Cookie': 'x', APIKEY: 'x', clientSecret: 'x', code: 'kept' }] });
  assert.deepEqual(Object.values(diagnostics[0]), ['[REDACTED]', '[REDACTED]', '[REDACTED]', '[REDACTED]', 'kept']);
});
