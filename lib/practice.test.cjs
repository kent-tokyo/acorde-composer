const test = require('node:test');
const assert = require('node:assert/strict');
const { percent, tempo, settings, handEvents, withCountIn } = require('../src/practice.js');

test('practice starts at 60% and gains 10% per repeat up to full speed', () => {
  assert.deepEqual([0, 1, 4, 9].map((pass) => percent(pass)), [60, 70, 100, 100]);
  assert.equal(tempo(96, 0), 58);
  assert.equal(tempo(96, 4), 96);
});

test('start, step and repeats shape the speed-up; bad settings fall back', () => {
  const options = settings({ start: '50', step: '25', repeats: '2', hand: 'nose', countIn: '99' });
  assert.deepEqual(options, { start: 50, step: 25, repeats: 2, hand: 'both', countIn: 12 });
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
