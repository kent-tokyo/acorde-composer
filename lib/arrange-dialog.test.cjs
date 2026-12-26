const test = require('node:test');
const assert = require('node:assert/strict');
const { chordsFromScore, parseChords, leftHandOnly, removeAccompaniment } = require('../src/arrange-dialog.js');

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

test('chords that do not split the bar evenly keep their beat', () => {
  const quarter = (root) => ({ duration: 'Quarter', ...(root ? { chord_symbol: { root, kind: 'major', bass: null } } : {}) });
  const bar = (...roots) => ({ voices: [roots.map(quarter)] });
  const score = { settings: { time_signature: { numerator: 4, denominator: 4 } }, parts: [{ staves: [{ measures: [
    bar('C', null, 'G', null),
    bar('F', null, null, 'G'),
    bar(null, 'D', null, null),
    bar(null, null, null, null),
  ] }] }] };
  assert.deepEqual(chordsFromScore(score), ['C G', 'F G@4', 'G D@2', 'D']);
  assert.deepEqual(parseChords('| F G@4 |  | C@1 D@3'), ['F', 'F G@4', 'G', 'C@1 D@3']);
});

test('left hand only keeps the added staves', () => {
  const staff = (id) => ({ id });
  const source = { parts: [{ staves: [staff('melody')] }] };
  const arranged = { parts: [{ staves: [staff('melody'), staff('bass')] }] };
  assert.deepEqual(leftHandOnly(arranged, source).parts[0].staves, [staff('bass')]);
});
