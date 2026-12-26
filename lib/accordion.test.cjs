const assert = require('node:assert/strict');
const test = require('node:test');
const accordion = require('../src/accordion.js');
const { noteBeats } = require('../src/score-editing.js');

test('a mark sits at the beat where the selected note starts', () => {
  const voice = [{ duration: 'Quarter' }, { duration: 'Eighth' }, { duration: 'Eighth' }];
  assert.equal(accordion.positionBeats(voice, 2, noteBeats), 1.5);
});

test('bellows marks toggle and stay in order', () => {
  const marks = accordion.bellowsMarks([{ position_beats: 2, direction: 'close' }], 0, 'open');
  assert.deepEqual(
    marks.map((mark) => mark.direction),
    ['open', 'close'],
  );
  assert.equal(accordion.bellowsMarks(marks, 0, 'open').length, 1);
  assert.equal(accordion.bellowsMarks(marks, 0, 'close')[0].direction, 'close');
});

test('a register replaces the one at the same beat', () => {
  const marks = accordion.registrations([{ position_beats: 0, low: true, middle: 0, high: false }], 0, 'musette');
  assert.deepEqual(marks, [{ position_beats: 0, low: false, middle: 3, high: false }]);
  assert.deepEqual(accordion.registrations(marks, 0, null), []);
});

test('chord symbols map to bass and chord buttons', () => {
  const at = (chord) => accordion.stradella(chord)?.map((button) => `${accordion.COLUMNS[button.column]}:${button.row}`);
  assert.deepEqual(at({ root: 'C', kind: 'major' }), ['C:bass', 'C:major']);
  assert.deepEqual(at({ root: 'G', kind: 'dominant' }), ['G:bass', 'G:seventh']);
  assert.deepEqual(at({ root: 'A#', kind: 'minor' }), ['Bb:bass', 'Bb:minor']);
  assert.deepEqual(at({ root: 'C', kind: 'major', bass: 'E' }), ['C:counterbass', 'C:major']);
  assert.deepEqual(at({ root: 'C', kind: 'major', bass: 'G' }), ['G:bass', 'C:major']);
  assert.equal(at({ root: 'C', kind: 'major-seventh' }), undefined);
});

test('playback sounds the right hand through the register mark in force, each hand on its side', () => {
  const quarter = { duration: 'quarter' };
  const bar = (registrations = []) => ({ accordion_registrations: registrations, voices: [[quarter, quarter]] });
  const score = {
    parts: [
      { midi_program: 21, staves: [{ measures: [bar([{ position_beats: 1, low: true, middle: 3, high: false }]), bar()] }, { measures: [bar(), bar()] }] },
      { midi_program: 0, staves: [{ measures: [bar(), bar()] }] },
    ],
  };
  const events = ['0:0:0:0:0', '0:0:0:0:1', '0:0:1:0:0', '0:1:0:0:0', '1:0:0:0:0'].map((address) => ({ address }));
  const [before, marked, carried, bass, piano] = accordion.voiced(score, events, () => 1);
  assert.equal(before.reeds, undefined);
  assert.equal(before.pan, -0.25);
  assert.deepEqual(marked.reeds, [{ semitones: -12, cents: 0 }, { semitones: 0, cents: -12 }, { semitones: 0, cents: 0 }, { semitones: 0, cents: 12 }]);
  assert.deepEqual(carried.reeds, marked.reeds);
  assert.equal(bass.pan, 0.25);
  assert.equal(bass.reeds, undefined);
  assert.deepEqual(piano, { address: '1:0:0:0:0' });
});
