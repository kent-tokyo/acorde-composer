const assert = require('node:assert/strict');
const test = require('node:test');
const { contextAt, pitchAt, lengths, plan, insertionIndex, nearestOctave, copyRange, pasteRange, repitch, clearRange, toggleRangeArticulation } = require('../src/note-entry.js');
const { noteBeats } = require('../src/score-editing.js');

const note = (id, duration, extra = {}) => ({ id, duration, dot_count: 0, is_rest: false, ...extra });
const scoreOf = (...voices) => ({
  settings: { time_signature: { numerator: 4, denominator: 4 } },
  parts: [{ staves: [{ clef: 'Treble', measures: voices.map((voice) => ({ voices: [voice] })) }] }],
});
const entry = (extra) => ({ part: 0, staff: 0, measure: 0, voice: 0, index: 0, pitch: { step: 'D', octave: 5, alter: 0 }, duration: 'Quarter', dot_count: 0, ...extra });

test('a height on the staff means a pitch of the clef and key', () => {
  assert.deepEqual(pitchAt('Treble', 0, 0), { step: 'F', octave: 5, alter: 0 });
  assert.deepEqual(pitchAt('Treble', 0, 10), { step: 'C', octave: 4, alter: 0 });
  assert.deepEqual(pitchAt('Bass', 0, -2), { step: 'C', octave: 4, alter: 0 });
  assert.deepEqual(pitchAt('Treble', 1, 0), { step: 'F', octave: 5, alter: 1 });
  assert.deepEqual(pitchAt('Treble', -1, 4), { step: 'B', octave: 4, alter: -1 });
});

test('clef, key and meter follow the changes before the bar', () => {
  const score = scoreOf([], [], []);
  score.parts[0].staves[0].measures[1] = { clef: 'Bass', key_sig: { fifths: 2 }, time_sig: { numerator: 3, denominator: 4 }, voices: [[]] };
  assert.deepEqual(contextAt(score, 0, 0, 0), { clef: 'Treble', fifths: 0, beats: 4 });
  assert.deepEqual(contextAt(score, 0, 0, 2), { clef: 'Bass', fifths: 2, beats: 3 });
});

test('a length splits into written values', () => {
  assert.deepEqual(
    lengths(2.5).map(({ duration, dot_count }) => `${duration}${dot_count}`),
    ['Half0', 'Eighth0'],
  );
});

test('a note replaces a rest and keeps the bar full', () => {
  const commands = plan(scoreOf([note('r', 'Whole', { is_rest: true })]), entry({}), noteBeats);
  assert.deepEqual(
    commands.map((command) => [command.type, command.duration, command.is_rest]),
    [
      ['delete_note', undefined, undefined],
      ['add_note', 'Quarter', false],
      ['add_note', 'Half', true],
    ],
  );
});

test('an empty voice is filled up to the bar line', () => {
  const commands = plan(scoreOf([]), entry({ duration: 'Half' }), noteBeats);
  assert.deepEqual(
    commands.map((command) => [command.duration, command.is_rest]),
    [
      ['Half', false],
      ['Half', true],
    ],
  );
});

test('what does not fit is tied into the next bar, adding one if needed', () => {
  const commands = plan(scoreOf([note('a', 'Half'), note('b', 'Quarter'), note('c', 'Quarter')]), entry({ index: 2, duration: 'Half' }), noteBeats);
  assert.deepEqual(
    commands.map((command) => `${command.type}@${command.measure_index ?? command.after_index}`),
    ['delete_note@0', 'add_note@0', 'add_measure@0', 'add_note@1', 'add_note@1', 'toggle_tie@0'],
  );
});

test('a bar longer than the engine can edit is refused', () => {
  const score = scoreOf([], []);
  score.parts[0].staves[0].measures[1].time_sig = { numerator: 6, denominator: 4 };
  assert.equal(plan(score, entry({ measure: 1 }), noteBeats), null);
});

test('changing a pitch keeps the note and its other chord tones', () => {
  const chord = note('a', 'Quarter', {
    pitches: [
      { step: 'E', octave: 4, alter: 0 },
      { step: 'G', octave: 4, alter: 0 },
    ],
    lyric: 'x',
  });
  const command = repitch(scoreOf([chord]), { part: 0, staff: 0, measure: 0, voice: 0, note: 0 }, { step: 'F', octave: 4, alter: 0 });
  assert.equal(command.type, 'paste_voice');
  assert.deepEqual(
    command.notes[0].pitches.map((pitch) => pitch.step),
    ['F', 'G'],
  );
  assert.equal(command.notes[0].lyric, 'x');
});

test('a note typed into a full bar replaces what it covers and drops nothing else', () => {
  const bar = ['C', 'D', 'E', 'F'].map((id) => note(id, 'Quarter'));
  const commands = plan(scoreOf(bar), entry({ index: 1 }), noteBeats);
  assert.deepEqual(
    commands.map((command) => [command.type, command.note_id ?? command.position]),
    [
      ['delete_note', 'D'],
      ['add_note', 1],
    ],
  );
  assert.deepEqual(commands.cursor, { measure: 0, note: 1 });
});

test('a tuplet takes the room of its normal notes and its rests can be filled', () => {
  const tuplet = { actual_notes: 3, normal_notes: 2 };
  const bar = ['a', 'b', 'c', 'd'].map((id) => note(id, 'Quarter'));
  const made = plan(scoreOf(bar), entry({ duration: 'Eighth', tuplet }), noteBeats);
  assert.deepEqual(
    made.map((command) => [command.type, command.is_rest, command.tuplet?.actual_notes]),
    [
      ['delete_note', undefined, undefined],
      ['add_note', false, 3],
      ['add_note', true, 3],
      ['add_note', true, 3],
    ],
  );
  const member = (id, extra) => note(id, 'Eighth', { tuplet, ...extra });
  const triplet = [member('x'), member('y', { is_rest: true }), member('z', { is_rest: true }), ...bar.slice(1)];
  const filled = plan(scoreOf(triplet), entry({ index: 1, duration: 'Eighth' }), noteBeats);
  assert.deepEqual(
    filled.map((command) => command.type),
    ['delete_note', 'add_note'],
  );
  assert.equal(plan(scoreOf(triplet), entry({ index: 1 }), noteBeats), null);
});

test('typing goes over a selected rest and after a selected note', () => {
  const items = [note('a', 'Half'), note('r', 'Half', { is_rest: true })];
  assert.equal(insertionIndex(items, 0), 1);
  assert.equal(insertionIndex(items, 1), 1);
  assert.equal(insertionIndex(items, undefined), 1);
  assert.equal(insertionIndex(items, -1), 0);
});

test('a typed step takes the octave nearest the previous pitch', () => {
  assert.equal(nearestOctave('C', { step: 'B', octave: 4 }), 5);
  assert.equal(nearestOctave('B', { step: 'C', octave: 4 }), 3);
  assert.equal(nearestOctave('G', { step: 'C', octave: 3 }), 2);
  assert.equal(nearestOctave('E', undefined), 4);
});

test('copied bars replace the target bars and add the ones that are missing', () => {
  const score = scoreOf([note('a', 'Whole')], [note('b', 'Whole')]);
  const bars = copyRange(score, 0, 0, 0, 1);
  let id = 0;
  const commands = pasteRange(score, { part: 0, staff: 0, measure: 1 }, bars, () => `new${(id += 1)}`);
  assert.deepEqual(
    commands.map((command) => command.type),
    ['add_measure', 'paste_range'],
  );
  assert.deepEqual(
    commands[1].measures.map((bar) => bar.map((item) => item.id)),
    [['new1'], ['new2']],
  );
  score.parts[0].staves[0].measures[1].time_sig = { numerator: 3, denominator: 4 };
  assert.equal(
    pasteRange(score, { part: 0, staff: 0, measure: 1 }, bars, () => 'x'),
    null,
  );
});

test('a chord is written with every one of its pitches', () => {
  const chord = [{ step: 'F', octave: 5, alter: 1 }];
  const commands = plan(scoreOf([note('r', 'Whole', { is_rest: true })]), entry({ chord }), noteBeats);
  const added = commands.filter((command) => command.type === 'add_pitch');
  assert.deepEqual(added, [{ type: 'add_pitch', part_index: 0, staff_index: 0, measure_index: 0, voice: 0, note_index: 0, pitch: chord[0] }]);
});

test('clearing bars leaves full-bar rests in the first voice', () => {
  const score = scoreOf([note('a', 'Half'), note('b', 'Half')], [note('c', 'Whole')]);
  score.parts[0].staves[0].measures[0].voices.push([note('d', 'Whole')]);
  let id = 0;
  const [first, second] = clearRange(score, 0, 0, 0, 1, noteBeats, () => `n${++id}`);
  assert.equal(first.target_measure, 0);
  assert.deepEqual(
    first.measures.map((bar) => bar.map((item) => [item.duration, item.is_rest])),
    [[['Whole', true]], [['Whole', true]]],
  );
  assert.deepEqual(second.measures, [[], []]);
});

test('an articulation is added to every note of the bars, then removed from all', () => {
  const score = scoreOf([note('a', 'Half', { articulations: ['Staccato'] }), note('r', 'Half', { is_rest: true })], [note('c', 'Whole', { articulations: [] })]);
  const [added] = toggleRangeArticulation(score, 0, 0, 0, 1, 'Staccato');
  assert.deepEqual(
    added.measures.flat().map((item) => item.articulations),
    [['Staccato'], undefined, ['Staccato']],
  );
  score.parts[0].staves[0].measures.forEach((measure, index) => (measure.voices = [added.measures[index]]));
  const [removed] = toggleRangeArticulation(score, 0, 0, 0, 1, 'Staccato');
  assert.deepEqual(
    removed.measures.flat().map((item) => item.articulations),
    [[], undefined, []],
  );
});
