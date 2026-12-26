const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const root = path.resolve(__dirname, '..');
const load = () => import(pathToFileURL(path.join(root, 'src/host/formats.js')));
const bytes = (text) => new TextEncoder().encode(text);
const zipOf = (names) => require('../src/zip.js').zip(names.map((name) => ({ name, data: 'x' })));

test('the extension names the format when the content does not', async () => {
  const { detectFormat } = await load();
  for (const [name, format] of Object.entries({ 'a.musicxml': 'musicxml', 'a.KAR': 'midi', 'a.abc': 'abc', 'a.krn': 'kern', 'a.pae': 'pae', 'a.gp5': 'gp', 'a.mscz': 'mscz' }))
    assert.equal(detectFormat(name, bytes('')), format, name);
});

test('the content wins over a misleading extension', async () => {
  const { detectFormat } = await load();
  assert.equal(detectFormat('a.xml', bytes('<?xml version="1.0"?><!-- <score-partwise> --><mei xmlns="x"/>')), 'mei');
  assert.equal(detectFormat('a.xml', bytes('<museScore version="4.0"/>')), 'mscx');
  assert.equal(detectFormat('a.mei', bytes('<!DOCTYPE score-partwise><score-partwise/>')), 'musicxml');
  assert.equal(detectFormat('a.mscz', zipOf(['META-INF/container.xml', 'score.mscx'])), 'mscz');
  assert.equal(detectFormat('a.zip', zipOf(['Content/score.gpif'])), 'gp');
  assert.equal(detectFormat('a.zip', zipOf(['META-INF/container.xml', 'score.xml'])), 'mxl');
  assert.equal(detectFormat('a.bin', bytes('MThd\0\0\0\x06')), 'midi');
  assert.equal(detectFormat('a.bin', bytes('\x18FICHIER GUITAR PRO v5.00')), 'gp');
});

test('every format the app opens is offered to the operating system', async () => {
  const { ALL_EXTENSIONS } = await load();
  const manifest = JSON.parse(fs.readFileSync(path.join(root, 'src/manifest.webmanifest'), 'utf8'));
  const offered = Object.values(manifest.file_handlers[0].accept).flat().sort();
  assert.deepEqual(offered, ALL_EXTENSIONS.map((extension) => `.${extension}`).sort());
});
