// Compares the implementation with the answers of the Lean models that are
// proved correct (formal/lean), over the samples in qa/formal-vectors.txt.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { lengths } = require('../src/note-entry.js');

const lines = fs.readFileSync(path.join(__dirname, '../qa/formal-vectors.txt'), 'utf8').split('\n');
const samples = (kind) => lines.filter((line) => line.startsWith(`${kind} `)).map((line) => line.slice(kind.length + 1));
const list = (text) => (text ? text.split(',') : []);

test('a length is written with the note values of the model', () => {
  const cases = samples('lengths');
  assert.equal(cases.length, 257);
  for (const sample of cases) {
    const [units, pieces = ''] = sample.split(' ');
    assert.deepEqual(lengths(Number(units) / 16).map((piece) => String(piece.beats * 16)), list(pieces), `${units}/16 beat`);
  }
});

test('drawing changes rebuild the new drawing, as the model does', async () => {
  const { diffChildren } = await import('../src/engine/svg-patch.js');
  const cases = samples('diff');
  assert.equal(cases.length, 81);
  for (const sample of cases) {
    const [old, next, model] = sample.split('|').map(list);
    const ops = diffChildren(old, next);
    assert.deepEqual(ops.flatMap((op) => (typeof op === 'string' ? [op] : old.slice(op[0], op[0] + op[1]))), next, sample);
    // With repeated elements, which copy is reused is left to the implementation.
    if (new Set(old).size === old.length && new Set(next).size === next.length) assert.deepEqual(ops.map((op) => (typeof op === 'string' ? op : `${op[0]}+${op[1]}`)), model, sample);
  }
});
