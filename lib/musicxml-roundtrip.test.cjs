// Round-trips six public-domain scores (from the Acorde checkout, `tests/fixtures`)
// through the Composer engine and fails when less survives than it does today.
// Raise a floor when an Acorde release preserves more.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const { contentChanges } = require('./fidelity.cjs');
const { spawn } = require('node:child_process');
const readline = require('node:readline');

const root = path.resolve(__dirname, '..');
const SCORES = [
  'openscore_lieder_webern_so_ich_traurig_bin',
  'openscore_lieder_just_for_today',
  'openscore_lieder_quilter_prelude',
  'openscore_lieder_brahms_gestillte_sehnsucht',
  'openscore_lieder_aloha_oe',
  'openscore_gossec_quartet_rh189',
];

// Totals over all six sources. `exact` must match the source; `floor` is the
// known loss on the pinned Acorde (kent-tokyo/acorde#742).
const EXPECTED = {
  notes: { source: 6858, exact: true },
  slur: { source: 2364, exact: true },
  tie: { source: 338, exact: true },
  lyric: { source: 513, exact: true },
  beam1: { source: 3609, exact: true },
  beam2: { source: 1540, exact: true },
  beam3: { source: 54, exact: true },
  arpeggiate: { source: 10, exact: true },
  dynamics: { source: 222, floor: 219 },
  wedge: { source: 302, floor: 300 },
};

// Events (note, chord symbol, lyric, mark at a bar position) that come back
// different on the pinned Acorde: the known losses, and nothing else.
const KNOWN_CHANGES = {
  openscore_lieder_webern_so_ich_traurig_bin: { mark: 4 }, // kent-tokyo/acorde#742
  openscore_gossec_quartet_rh189: { mark: 2 }, // kent-tokyo/acorde#742
};

/** Minimal ZIP reader for .mxl: central directory, stored or deflated entries. */
function readZip(buffer) {
  const end = buffer.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  const entries = new Map();
  let offset = buffer.readUInt32LE(end + 16);
  for (let index = 0; index < buffer.readUInt16LE(end + 10); index += 1) {
    const method = buffer.readUInt16LE(offset + 10);
    const size = buffer.readUInt32LE(offset + 20);
    const nameLength = buffer.readUInt16LE(offset + 28);
    const local = buffer.readUInt32LE(offset + 42);
    const name = buffer.toString('utf8', offset + 46, offset + 46 + nameLength);
    const start = local + 30 + buffer.readUInt16LE(local + 26) + buffer.readUInt16LE(local + 28);
    const data = buffer.subarray(start, start + size);
    entries.set(name, () => (method === 8 ? zlib.inflateRawSync(data) : data).toString('utf8'));
    offset += 46 + nameLength + buffer.readUInt16LE(offset + 30) + buffer.readUInt16LE(offset + 32);
  }
  return entries;
}

function musicXml(file) {
  const entries = readZip(fs.readFileSync(file));
  const rootFile = entries.get('META-INF/container.xml')().match(/full-path="([^"]+)"/)[1];
  return entries.get(rootFile)();
}

function count(xml) {
  const occurrences = (pattern) => (xml.match(pattern) || []).length;
  const notes = [...xml.matchAll(/<note[\s>][\s\S]*?<\/note>/g)].map(([note]) => note);
  const pitches = notes.flatMap((note) => {
    const pitch = note.match(/<pitch>[\s\S]*?<\/pitch>/)?.[0];
    if (!pitch) return [];
    const value = (name) => pitch.match(new RegExp(`<${name}>([^<]*)<`))?.[1] ?? '0';
    return [`${value('step')}${value('alter')}/${value('octave')}:${note.match(/<type[^>]*>([^<]*)</)?.[1]}:${(note.match(/<dot\b/g) || []).length}`];
  });
  return {
    pitches: pitches.sort(),
    totals: {
      notes: pitches.length,
      slur: occurrences(/<slur\b/g),
      tie: occurrences(/<tie\b/g),
      lyric: occurrences(/<lyric[\s>]/g),
      beam1: occurrences(/<beam(?: number="1")?>/g),
      beam2: occurrences(/<beam number="2">/g),
      beam3: occurrences(/<beam number="3">/g),
      arpeggiate: occurrences(/<arpeggiate\b/g),
      dynamics: [...xml.matchAll(/<dynamics\b[^>]*>([\s\S]*?)<\/dynamics>/g)].reduce((sum, match) => sum + (match[1].match(/<[a-z]/g) || []).length, 0),
      wedge: occurrences(/<wedge\b/g),
    },
  };
}

test('MusicXML round-trip keeps pitches and notation on six real scores', { timeout: 600_000 }, async () => {
  const child = spawn('cargo', ['run', '--quiet', '--manifest-path', path.join(root, 'engine/Cargo.toml')], { cwd: root, stdio: ['pipe', 'pipe', 'inherit'] });
  const lines = readline.createInterface({ input: child.stdout })[Symbol.asyncIterator]();
  const call = async (request) => {
    child.stdin.write(`${JSON.stringify(request)}\n`);
    const { value, done } = await lines.next();
    if (done) throw new Error('engine exited');
    const response = JSON.parse(value);
    if (!response.ok) throw new Error(response.error);
    return response.result;
  };
  const changes = {};
  const source = {};
  const output = {};
  try {
    for (const name of SCORES) {
      const xml = musicXml(path.join(root, 'acorde/tests/fixtures', `${name}.mxl`));
      const parsed = await call({ op: 'parse_musicxml_report', xml });
      const written = await call({ op: 'serialize_musicxml_report', score: parsed.score });
      changes[name] = Object.fromEntries(contentChanges(xml, written.output).map((item) => [item.code.split('.').at(-1), Number(item.loss_reason.split(' ')[0])]));
      const before = count(xml);
      const after = count(written.output);
      assert.deepEqual(after.pitches, before.pitches, `${name}: pitches and note values`);
      for (const key of Object.keys(EXPECTED)) {
        source[key] = (source[key] || 0) + before.totals[key];
        output[key] = (output[key] || 0) + after.totals[key];
      }
    }
  } finally {
    child.stdin.end();
  }
  for (const name of SCORES) assert.deepEqual(changes[name], KNOWN_CHANGES[name] || {}, `${name}: changed events`);
  for (const [key, expected] of Object.entries(EXPECTED)) {
    assert.equal(source[key], expected.source, `${key}: source count`);
    if (expected.exact) assert.equal(output[key], expected.source, `${key}: must survive unchanged`);
    else assert.ok(output[key] >= expected.floor && output[key] <= expected.source, `${key}: ${output[key]} of ${expected.source}, floor ${expected.floor}`);
  }
});

test('a saved score gains no tempo the source never had', { timeout: 600_000 }, async () => {
  const { localEngineCommand, startEngine } = require('../scripts/lib/engine-process.cjs');
  const engine = startEngine({ ...localEngineCommand(root), cwd: root });
  const directory = path.join(root, 'qa/fixtures/notation');
  try {
    for (const name of fs.readdirSync(directory).filter((file) => file.endsWith('.musicxml'))) {
      const xml = fs.readFileSync(path.join(directory, name), 'utf8');
      const parsed = await engine.call({ op: 'parse_musicxml_report', xml });
      const written = await engine.call({ op: 'serialize_musicxml_report', score: parsed.score });
      const tempi = (text) => new Set([...text.matchAll(/<sound[^>]*\btempo="([^"]+)"/g)].map((match) => Number(match[1])));
      for (const tempo of tempi(written.output)) {
        assert.ok(tempi(xml).has(tempo) || /<metronome\b/.test(xml), `${name}: added tempo ${tempo}`);
      }
    }
  } finally {
    engine.child.stdin.end();
  }
});
