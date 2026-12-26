const assert = require('node:assert/strict');
const test = require('node:test');
const { shaped } = require('../src/expression.js');
const { noteBeats } = require('../src/score-editing.js');

const note = (extra = {}) => ({ duration: 'Whole', dot_count: 0, is_rest: false, ...extra });
const event = (measure, extra = {}) => ({ address: `0:0:${measure}:0:0`, time_secs: measure * 2, duration_secs: 2, duration_beats: 4, velocity: 64, ...extra });
const score = (measures, midi_program = 0) => ({ parts: [{ midi_program, staves: [{ measures }] }] });
const bar = (extra = {}, bellows_marks = []) => ({ voices: [[note(extra)]], bellows_marks });

test('a hairpin keeps changing the level of a held note', () => {
  const measures = [bar({ hairpin_start: 'Crescendo', hairpin_end: true }), bar()];
  const [first, second] = shaped(score(measures), [event(0), event(1, { velocity: 96 })], noteBeats);
  assert.equal(first.end_velocity, 96);
  assert.equal(second.end_velocity, undefined);
});

test('a hairpin over two notes is split where the first one ends', () => {
  const measures = [bar({ hairpin_start: 'Decrescendo' }), bar({ hairpin_end: true })];
  const [first, second] = shaped(score(measures), [event(0, { velocity: 100 }), event(1, { velocity: 88 })], noteBeats);
  assert.deepEqual([first.end_velocity, second.end_velocity], [88, 76]);
});

test('an accordion note held across a bellows change is interrupted', () => {
  const marks = [
    { position_beats: 0, direction: 'open' },
    { position_beats: 2, direction: 'close' },
  ];
  const events = [event(0)];
  assert.deepEqual(shaped(score([bar({}, marks)], 21), events, noteBeats)[0].turns, [1]);
  assert.equal(shaped(score([bar({}, marks)], 0), events, noteBeats)[0].turns, undefined);
});
