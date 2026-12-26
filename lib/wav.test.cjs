const test = require('node:test');
const assert = require('node:assert/strict');
const { encode } = require('../src/wav.js');

const audio = (channels) => ({ numberOfChannels: channels.length, sampleRate: 8000, length: channels[0].length, getChannelData: (index) => Float32Array.from(channels[index]) });

test('writes interleaved 16-bit PCM with its header', () => {
  const wav = encode(audio([[0, 0.5], [-1, 1]]));
  const view = new DataView(wav.buffer);
  assert.equal(String.fromCharCode(...wav.subarray(0, 4)), 'RIFF');
  assert.equal(view.getUint16(22, true), 2);
  assert.equal(view.getUint32(24, true), 8000);
  assert.equal(view.getUint32(40, true), 8);
  assert.deepEqual([44, 46, 48, 50].map((offset) => view.getInt16(offset, true)), [0, -32767, 16384, 32767]);
});

test('audio louder than full scale is turned down, not clipped', () => {
  const view = new DataView(encode(audio([[2, 1]])).buffer);
  assert.equal(view.getInt16(44, true), 32767);
  assert.equal(view.getInt16(46, true), 16384);
});
