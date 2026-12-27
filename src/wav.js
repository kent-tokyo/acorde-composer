// 16-bit PCM WAV from rendered audio.
(function initWav(root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.AcordeWav = api;
})(typeof globalThis === 'object' ? globalThis : this, function wavFactory() {
  'use strict';

  // `audio` is an AudioBuffer: numberOfChannels, sampleRate, length and getChannelData.
  function encode(audio) {
    const { numberOfChannels: channels, sampleRate, length } = audio;
    const size = length * channels * 2;
    const view = new DataView(new ArrayBuffer(44 + size));
    const text = (offset, value) => [...value].forEach((character, index) => view.setUint8(offset + index, character.charCodeAt(0)));
    text(0, 'RIFF');
    view.setUint32(4, 36 + size, true);
    text(8, 'WAVEfmt ');
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true);
    view.setUint16(22, channels, true);
    view.setUint32(24, sampleRate, true);
    view.setUint32(28, sampleRate * channels * 2, true);
    view.setUint16(32, channels * 2, true);
    view.setUint16(34, 16, true);
    text(36, 'data');
    view.setUint32(40, size, true);
    const data = Array.from({ length: channels }, (_, channel) => audio.getChannelData(channel));
    // Loud passages are turned down rather than clipped.
    let peak = 1;
    for (const samples of data) for (const sample of samples) peak = Math.max(peak, Math.abs(sample));
    let offset = 44;
    for (let frame = 0; frame < length; frame++)
      for (const samples of data) {
        view.setInt16(offset, Math.round((samples[frame] / peak) * 0x7fff), true);
        offset += 2;
      }
    return new Uint8Array(view.buffer);
  }

  return { encode };
});
