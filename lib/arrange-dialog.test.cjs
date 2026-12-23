const test = require('node:test');
const assert = require('node:assert/strict');
const { chordsFromScore, parseChords, removeAccompaniment } = require('../src/arrange-dialog.js');

test('one chord per measure is taken from chord symbols and carried forward', () => {
  const measure = (symbol) => ({ voices: [[{}, symbol ? { chord_symbol: symbol } : {}]] });
  const score = { parts: [{ staves: [{ measures: [measure(), measure({ root: 'A', kind: 'minor-seventh' }), measure(), measure({ root: 'G', kind: 'major' })] }] }] };
  assert.deepEqual(chordsFromScore(score), ['C', 'Am7', 'Am7', 'G']);
  assert.deepEqual(parseChords(' C | Am|F |'), ['C', 'Am', 'F']);
});

test('empty chord slots keep later chords on their measures', () => {
  assert.deepEqual(parseChords('C |  | G7'), ['C', 'C', 'G7']);
  assert.deepEqual(parseChords(' | F'), ['F', 'F']);
  assert.deepEqual(parseChords(''), []);
});

test('removing the accompaniment keeps edits made after applying it', () => {
  const note = (id, pitch = 'C') => ({ id, pitch });
  const staff = (...voices) => ({ measures: [{ voices }] });
  const score = (...staves) => ({ parts: [{ staves }] });
  const source = score(staff([note('m1')], []));
  const arranged = score(staff([note('m1')], [note('layer')]), staff([note('bass')]));
  const edited = score(staff([note('m1', 'D'), note('new')], [note('layer')]), staff([note('bass', 'E')]));
  assert.deepEqual(removeAccompaniment(edited, source, arranged), score(staff([note('m1', 'D'), note('new')], [])));
});

test('chord qualities, bass notes and several chords per measure survive', () => {
  const symbol = (root, kind, bass = null) => ({ chord_symbol: { root, kind, bass } });
  const score = { parts: [{ staves: [{ measures: [
    { voices: [[symbol('G', 'dominant'), symbol('C', 'major', 'E')]] },
    { voices: [[{}]] },
    { voices: [[symbol('B', 'diminished'), symbol('D', 'suspended-fourth')]] },
  ] }] }] };
  assert.deepEqual(chordsFromScore(score), ['G7 C/E', 'C/E', 'Bdim Dsus4']);
  assert.deepEqual(parseChords('C G7 | | F'), ['C G7', 'G7', 'F']);
});
