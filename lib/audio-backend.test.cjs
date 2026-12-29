const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

class FakeNode {
  constructor() { this.disconnected = 0; this.stopped = 0; this.listeners = {}; this.gainEvents = []; this.gain = { value: 0, setValueAtTime: (value, time) => this.gainEvents.push(['set', value, time]), linearRampToValueAtTime: (value, time) => this.gainEvents.push(['linear', value, time]), exponentialRampToValueAtTime: (value, time) => this.gainEvents.push(['exponential', value, time]) }; this.pan = { value: 0 }; this.frequency = { value: 0 }; this.playbackRate = { value: 1 }; this.loop = false; }
  connect(node) { this.destination = node; return node; }
  disconnect() { this.disconnected += 1; }
  addEventListener(name, callback) { this.listeners[name] = callback; }
  start() {}
  stop() { this.stopped += 1; this.listeners.ended?.(); }
}

class FakeBuffer {
  constructor(channels, frames) { this.data = Array.from({ length: channels }, () => new Float32Array(frames)); }
  getChannelData(index) { return this.data[index]; }
}

class FakeAudioContext {
  constructor() { this.currentTime = 0; this.state = 'suspended'; this.closed = false; this.sinkId = ''; }
  createGain() { return new FakeNode(); }
  createStereoPanner() { return new FakeNode(); }
  createOscillator() { return new FakeNode(); }
  createBuffer(channels, frames) { return new FakeBuffer(channels, frames); }
  createBufferSource() { return new FakeNode(); }
  createConvolver() { return new FakeNode(); }
  async decodeAudioData(data) { return { decoded: data }; }
  async resume() { this.state = 'running'; }
  async setSinkId(sinkId) { this.sinkId = sinkId; }
  async close() { this.state = 'closed'; this.closed = true; }
}

function createBackend(globals = {}) {
  const source = fs.readFileSync(require.resolve('../src/audio-backend.js'), 'utf8');
  const context = vm.createContext({ window: {}, AudioContext: FakeAudioContext, console: { warn() {} }, ...globals });
  vm.runInContext(source, context);
  return new context.window.AcordeAudioBackend();
}

test('audio backend schedules and stops oscillator nodes', async () => {
  const backend = createBackend();
  const audioContext = await backend.resume();
  backend.schedule([{ pitch_midi: 60, velocity: 100, time_secs: 0, duration_secs: 0.25 }], audioContext.currentTime, { volume: 0.8, pan: -0.2 });
  assert.equal(backend.nodes.size, 1);
  backend.stopAll();
  assert.equal(backend.nodes.size, 0);
  assert.equal(backend.channels.size, 0);
});

test('audio backend renders decoded PCM samples with loop, velocity, and release', async () => {
  const backend = createBackend();
  const audioContext = await backend.resume();
  const sample = { cacheKey: 'fixture-piano-c4', rootMidi: 60, sampleRate: 8000, channels: 1, pcm: [0.25, -0.5, 0.75, -1], loopStart: 1, loopEnd: 3 };
  const source = backend.scheduleDecodedSample(sample, { pitch_midi: 60, time_secs: 0, duration_secs: 0.2, velocity: 96 }, audioContext.currentTime);
  const second = backend.scheduleDecodedSample(sample, { pitch_midi: 72, time_secs: 0.3, duration_secs: 0.2, velocity: 64 }, audioContext.currentTime);
  assert.ok(source);
  assert.equal(second.buffer, source.buffer);
  assert.equal(source.buffer.getChannelData(0)[2], 0.75);
  assert.equal(source.loop, true);
  assert.equal(source.loopStart, 1 / 8000);
  assert.equal(source.loopEnd, 3 / 8000);
  assert.equal(source.playbackRate.value, 1);
  assert.equal(second.playbackRate.value, 2);
  backend.stopAll();
  assert.equal(backend.nodes.size, 0);
});

test('audio backend preserves explicit zero attack and release from a resolved zone', async () => {
  const backend = createBackend();
  const audioContext = await backend.resume();
  const source = backend.scheduleDecodedSample({ sampleRate: 8000, channels: 1, pcm: [0.25, -0.5], cacheKey: 'zero-envelope' }, { time_secs: 0, duration_secs: 0.2, velocity: 100, sample_envelope: { attack: 0, release: 0, sustain: 0.5 } }, audioContext.currentTime);
  assert.ok(source);
  assert.equal(source.destination.gainEvents[1][0], 'linear');
  assert.equal(source.destination.gainEvents[1][2], audioContext.currentTime);
  assert.equal(source.destination.gainEvents.at(-1)[0], 'exponential');
  assert.equal(source.destination.gainEvents.at(-1)[2], audioContext.currentTime + 0.2);
  await backend.dispose();
});

test('audio backend holds sustained sample voices until pedal release', async () => {
  const backend = createBackend();
  const audioContext = await backend.resume();
  const source = backend.scheduleDecodedSample({ sampleRate: 8000, channels: 1, pcm: [0.25, -0.5], cacheKey: 'sustain' }, { time_secs: 0, duration_secs: 0.05, velocity: 100, sustain: 1 }, audioContext.currentTime, backend.master, 3);
  assert.ok(source);
  assert.equal(source.stopped, 0);
  assert.equal(backend.releaseSustain(3), 1);
  assert.equal(source.stopped, 1);
  assert.equal(backend.releaseSustain(3), 0);
  await backend.dispose();
});

test('audio backend disconnects completed sample nodes without waiting for stopAll', async () => {
  const backend = createBackend();
  const audioContext = await backend.resume();
  const source = backend.scheduleDecodedSample({ sampleRate: 8000, channels: 1, pcm: [0.25, -0.5], cacheKey: 'cleanup' }, { time_secs: 0, duration_secs: 0.2, velocity: 100, sustain: 1 }, audioContext.currentTime, backend.master, 2);
  source.listeners.ended();
  assert.equal(source.disconnected, 1);
  assert.equal(backend.nodes.has(source), false);
  await backend.dispose();
});

test('audio backend uses pedal state and deterministically steals the oldest voice at the polyphony limit', async () => {
  const backend = createBackend();
  const audioContext = await backend.resume();
  backend.setMaxPolyphony(2);
  backend.setSustain(4, true);
  const sample = { sampleRate: 8000, channels: 1, pcm: [0.25, -0.5], cacheKey: 'polyphony' };
  const first = backend.scheduleDecodedSample(sample, { time_secs: 0, duration_secs: 0.2, velocity: 100 }, audioContext.currentTime, backend.master, 4);
  const second = backend.scheduleDecodedSample(sample, { time_secs: 0, duration_secs: 0.2, velocity: 100 }, audioContext.currentTime, backend.master, 4);
  const third = backend.scheduleDecodedSample(sample, { time_secs: 0, duration_secs: 0.2, velocity: 100 }, audioContext.currentTime, backend.master, 4);
  assert.equal(first.stopped, 1);
  assert.equal(second.stopped, 0);
  assert.equal(third.stopped, 0);
  assert.equal(backend.nodes.size, 2);
  assert.equal(backend.setSustain(4, false), true);
  await backend.dispose();
});

test('audio backend applies master volume, pan, and mute at the master bus', async () => {
  const backend = createBackend();
  await backend.resume();
  backend.setMasterControls({ volume: 0.35, pan: -0.4, mute: false });
  assert.equal(backend.master.gain.value, 0.35);
  assert.equal(backend.masterPanner.pan.value, -0.4);
  backend.setMasterControls({ volume: 0.8, pan: 0.7, mute: true });
  assert.equal(backend.master.gain.value, 0);
  assert.equal(backend.masterPanner.pan.value, 0.7);
});

test('audio backend updates a scheduled part channel without rebuilding playback', async () => {
  const backend = createBackend();
  const audioContext = await backend.resume();
  backend.schedule([{ pitch_midi: 60, velocity: 100, time_secs: 0, duration_secs: 0.25 }], audioContext.currentTime, { volume: 0.8, pan: -0.2 }, 2);
  assert.equal(backend.setChannelControls(2, { volume: 0.25, pan: 0.5, mute: false }), true);
  const bus = backend.channelBuses.get(2);
  assert.equal(bus.gain.gain.value, 0.25);
  assert.equal(bus.panner.pan.value, 0.5);
  assert.equal(backend.setChannelControls(2, { mute: true }), true);
  assert.equal(bus.gain.gain.value, 0);
});

test('audio backend safely reports unsupported output-device switching', async () => {
  const backend = createBackend();
  await backend.resume();
  backend.context.setSinkId = undefined;
  assert.equal(await backend.setOutputDevice('external-output'), false);
});

test('audio backend switches an active context back to the system default', async () => {
  const backend = createBackend();
  await backend.resume();
  assert.equal(await backend.setOutputDevice('external-output'), true);
  assert.equal(backend.context.sinkId, 'external-output');
  assert.equal(await backend.setOutputDevice(null), true);
  assert.equal(backend.context.sinkId, '');
  assert.equal(backend.outputDeviceId, null);
});

test('audio backend dispose closes the AudioContext and is idempotent', async () => {
  const backend = createBackend();
  await backend.resume();
  const context = backend.context;
  await backend.dispose();
  assert.equal(context.closed, true);
  assert.equal(backend.context, null);
  await backend.dispose();
  assert.equal(backend.context, null);
});

test('each instrument family gets its own waveform, held for sustaining instruments', async () => {
  const backend = createBackend();
  const audioContext = await backend.resume();
  const waves = [];
  const made = [];
  audioContext.createPeriodicWave = (real, imag) => waves.push(Array.from(imag)) && waves.length;
  audioContext.createOscillator = () => Object.assign(new FakeNode(), { setPeriodicWave(wave) { this.wave = wave; } });
  audioContext.createGain = () => made[made.push(new FakeNode()) - 1];
  const events = [{ pitch_midi: 60, velocity: 100, time_secs: 0, duration_secs: 1 }];
  backend.schedule(events, 0, { program: 21 });
  const accordion = made.at(-1).gainEvents.map((item) => item[0]);
  backend.schedule(events, 0, { program: 0 });
  const piano = made.at(-1).gainEvents.map((item) => item[0]);
  assert.deepEqual(accordion, ['set', 'linear', 'set', 'exponential']);
  assert.deepEqual(piano, ['set', 'linear', 'exponential']);
  assert.equal(waves.length, 2);
  assert.notDeepEqual(waves[0], waves[1]);
});

test('audio backend sounds one oscillator per reed, on the side of its hand', async () => {
  const backend = createBackend();
  const audioContext = await backend.resume();
  const reeds = [{ semitones: -12, cents: 0 }, { semitones: 0, cents: 10 }];
  backend.schedule([{ pitch_midi: 69, velocity: 100, time_secs: 0, duration_secs: 0.25, pan: -0.25, reeds }], audioContext.currentTime);
  const oscillators = [...backend.nodes];
  assert.deepEqual(oscillators.map((node) => Math.round(node.frequency.value * 100) / 100), [220, 442.55]);
  assert.equal(oscillators[0].destination.destination.pan.value, -0.25);
  backend.stopAll();
  assert.equal(backend.channels.size, 0);
});

test('the polyphony limit counts voices that sound together, not every note scheduled', async () => {
  const backend = createBackend();
  const audioContext = await backend.resume();
  backend.setMaxPolyphony(2);
  const notes = Array.from({ length: 10 }, (_, index) => ({ pitch_midi: 60, velocity: 100, time_secs: index, duration_secs: 0.5 }));
  const create = audioContext.createOscillator.bind(audioContext);
  // A note that has only been given its own end has been stopped once.
  const made = [];
  audioContext.createOscillator = () => {
    const node = create();
    node.stop = () => (node.stopped += 1);
    made.push(node);
    return node;
  };
  backend.schedule(notes, audioContext.currentTime);
  const stoppedEarly = made.filter((node) => node.stopped > 1).length;
  assert.equal(stoppedEarly, 0);
});

test('accordion parts play the recordings, tuned to the note and its reeds', async () => {
  const fetched = [];
  const backend = createBackend({ fetch: async (url) => { fetched.push(url); return { ok: true, arrayBuffer: async () => url }; } });
  const audioContext = await backend.resume();
  audioContext.sampleRate = 100;
  await backend.loadInstruments([21, 0]);
  await backend.loadInstruments([21]);
  assert.equal(fetched.length, 6, 'each recording is fetched once');
  for (const url of fetched) assert.ok(fs.existsSync(require('node:path').join(__dirname, '../src', url)), url);
  backend.schedule([{ pitch_midi: 74, velocity: 100, time_secs: 0, duration_secs: 1, reeds: [{ semitones: -12, cents: 0 }, { semitones: 0, cents: 0 }] }], 0, { program: 21 });
  const [low, middle] = [...backend.nodes];
  assert.equal(low.buffer.decoded, './sounds/accordion/66.ogg');
  assert.ok(Math.abs(low.playbackRate.value - 2 ** (-4 / 12)) < 1e-9);
  assert.equal(middle.buffer.decoded, './sounds/accordion/78.ogg');
  assert.equal(middle.loop, true);
  backend.stopAll();
  backend.schedule([{ pitch_midi: 60, velocity: 100, time_secs: 0, duration_secs: 1 }], 0, { program: 0 });
  assert.equal([...backend.nodes][0].buffer, undefined, 'other instruments keep the synthesised sound');
});

test('an accordion part is synthesised when its recordings cannot be loaded', async () => {
  const backend = createBackend({ fetch: async () => ({ ok: false, status: 404 }) });
  await backend.resume();
  await backend.loadInstruments([21]);
  backend.schedule([{ pitch_midi: 60, velocity: 100, time_secs: 0, duration_secs: 1 }], 0, { program: 21 });
  assert.equal([...backend.nodes][0].buffer, undefined);
});
