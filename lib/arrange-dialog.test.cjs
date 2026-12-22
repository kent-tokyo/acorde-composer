const test = require('node:test');
const assert = require('node:assert/strict');
const { chordsFromScore, parseChords } = require('../src/arrange-dialog.js');

test('one chord per measure is taken from chord symbols and carried forward', () => {
  const measure = (symbol) => ({ voices: [[{}, symbol ? { chord_symbol: symbol } : {}]] });
  const score = { parts: [{ staves: [{ measures: [measure(), measure({ root: 'A', kind: 'minor-seventh' }), measure(), measure({ root: 'G', kind: 'major' })] }] }] };
  assert.deepEqual(chordsFromScore(score), ['C', 'Am', 'Am', 'G']);
  assert.deepEqual(parseChords(' C | Am|F |'), ['C', 'Am', 'F']);
});
