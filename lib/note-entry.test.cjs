const assert = require('node:assert/strict');
const test = require('node:test');
const { contextAt, pitchAt, lengths, plan, repitch } = require('../src/note-entry.js');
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
