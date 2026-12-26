const test = require('node:test');
const assert = require('node:assert/strict');
const { percent, tempo, settings, handEvents, withCountIn, grade, gradeText } = require('../src/practice.js');

test('practice starts at 60% and gains 10% per repeat up to full speed', () => {
  assert.deepEqual([0, 1, 4, 9].map((pass) => percent(pass)), [60, 70, 100, 100]);
  assert.equal(tempo(96, 0), 58);
  assert.equal(tempo(96, 4), 96);
});

test('start, step and repeats shape the speed-up; bad settings fall back', () => {
  const options = settings({ start: '50', step: '25', repeats: '2', hand: 'nose', countIn: '99' });
  assert.deepEqual(options, { start: 50, step: 25, repeats: 2, hand: 'both', countIn: 12, grade: 'off' });
  assert.deepEqual([0, 1, 2, 3, 4, 9].map((pass) => percent(pass, options)), [50, 50, 75, 75, 100, 100]);
  assert.equal(settings({ start: '' }).start, 60);
});

test('one hand is played and the count-in comes first', () => {
  const events = [{ address: '0:0:0:0:0', time_secs: 0 }, { address: '0:1:0:0:0', time_secs: 0 }, { address: '1:0:0:0:0', time_secs: 0 }, { is_metronome: true, time_secs: 0 }];
  assert.deepEqual(handEvents(events, 'right').map((event) => event.address), ['0:0:0:0:0', '1:0:0:0:0', undefined]);
  assert.deepEqual(handEvents(events, 'left').map((event) => event.address), ['0:1:0:0:0', '1:0:0:0:0', undefined]);
  const counted = withCountIn([{ time_secs: 0 }], 4, 120);
  assert.equal(counted.length, 2);
  assert.deepEqual(counted.events.map((event) => event.time_secs), [0, 0.5, 1, 1.5, 2]);
});

test('grading tells right notes from late, missed and extra ones, and names weak bars', () => {
  const at = (time_secs, pitch_midi, bar) => ({ time_secs, pitch_midi, address: `0:0:${bar}:0:0` });
  const expected = [at(0, 60, 0), at(0.5, 62, 0), at(1, 64, 1), at(1.5, 65, 1)];
  const played = [
    { time_secs: 0.02, pitch_midi: 60 },
    { time_secs: 0.75, pitch_midi: 62 },
    { time_secs: 1.02, pitch_midi: 63 },
  ];
  const result = grade(expected, played);
  assert.deepEqual({ ...result, weakBars: result.weakBars }, { total: 4, onTime: 1, early: 0, late: 1, missed: 2, extra: 1, accuracy: 0, passed: false, weakBars: [1, 0] });
  assert.match(gradeText(result), /苦手な小節: 2、1/);
  const clean = grade(expected, expected.map((event) => ({ time_secs: event.time_secs - 0.05, pitch_midi: event.pitch_midi })));
  assert.equal(clean.accuracy, 1);
  assert.equal(clean.passed, true);
});
