const test = require('node:test');
const assert = require('node:assert/strict');
const { percent, tempo } = require('../src/practice.js');

test('practice starts at 60% and gains 10% per repeat up to full speed', () => {
  assert.deepEqual([0, 1, 4, 9].map(percent), [60, 70, 100, 100]);
  assert.equal(tempo(96, 0), 58);
  assert.equal(tempo(96, 4), 96);
});
