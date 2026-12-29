(function () {
  // Harmonic strengths and envelopes per General MIDI family, so parts can be
  // told apart without a SoundFont. `sustain` keeps the level while a key is held.
  const VOICES = [
    { from: 0, partials: [1, 0.5, 0.25, 0.12, 0.06], attack: 0.005, sustain: false },
    { from: 8, partials: [1, 0, 0.3, 0, 0.15], attack: 0.003, sustain: false },
    // Organ, accordion and harmonica: strong odd and even reed harmonics.
    { from: 16, partials: [1, 0.7, 0.55, 0.35, 0.3, 0.2, 0.15], attack: 0.03, sustain: true },
    { from: 24, partials: [1, 0.6, 0.35, 0.2, 0.1], attack: 0.004, sustain: false },
    { from: 32, partials: [1, 0.4, 0.15], attack: 0.008, sustain: false },
    { from: 40, partials: [1, 0.5, 0.33, 0.25, 0.2, 0.16], attack: 0.08, sustain: true },
    { from: 56, partials: [1, 0.8, 0.6, 0.45, 0.3, 0.2], attack: 0.04, sustain: true },
    { from: 64, partials: [1, 0.2, 0.5, 0.1, 0.25], attack: 0.03, sustain: true },
    { from: 72, partials: [1, 0.15, 0.05], attack: 0.04, sustain: true },
  ];
  const voiceFor = (program) => (Number.isInteger(program) && program >= 0 && program < 80 ? [...VOICES].reverse().find((voice) => program >= voice.from) : null);

  // Recorded instruments, taken from MuseScore's MS Basic SoundFont (see
  // sounds/MS-Basic-LICENSE.md). Each file is one recorded pitch, used for the
  // notes up to `to`, and repeats between the loop points while a note is held.
  const SAMPLE_RATE = 22050;
  const ACCORDION = {
    folder: 'accordion',
    // The recordings are quieter than the wave they replace.
    gain: 2.2,
    zones: [
      { root: 60, to: 60, loop: [36629, 182237] },
      { root: 66, to: 66, loop: [43688, 141064] },
      { root: 72, to: 72, loop: [35370, 99592] },
      { root: 78, to: 78, loop: [23733, 71964] },
      { root: 84, to: 84, loop: [7893, 59440] },
      { root: 90, to: 127, loop: [3415, 24793] },
    ],
  };
  const RECORDED = new Map([[21, ACCORDION]]);
  // How long a recorded note dies away after its key is let go, as in MS Basic.
  const RECORDED_RELEASE = 0.16;
  const REVERB_SECONDS = 1.3;
  const REVERB_LEVEL = 0.14;
  // Decoded recordings, by instrument; a buffer can be played in any context.
  const recordings = new Map();

  // A small room: noise that dies away, the same on every run.
  function roomResponse(context) {
    const frames = Math.floor(REVERB_SECONDS * context.sampleRate);
    const buffer = context.createBuffer(2, frames, context.sampleRate);
    let seed = 1;
    for (let channel = 0; channel < 2; channel += 1) {
      const data = buffer.getChannelData(channel);
      let smooth = 0;
      for (let frame = 0; frame < frames; frame += 1) {
        seed = (seed * 48271) % 2147483647;
        smooth += 0.35 * ((seed / 2147483647) * 2 - 1 - smooth);
        data[frame] = smooth * Math.exp((-6.9 * frame) / frames);
      }
    }
    return buffer;
  }

  class OscillatorAudioBackend {
    constructor() {
      this.context = null;
      this.master = null;
      this.masterPanner = null;
      this.nodes = new Set();
      this.channels = new Set();
      this.channelBuses = new Map();
      this.sampleBuffers = new Map();
      this.sustainNodes = new Map();
      this.sustainPedals = new Map();
      this.maxPolyphony = 128;
    }
    // Plays into `context`, which may be an offline one that renders a file.
    useContext(context) {
      this.context = context;
      this.reverb = null;
      this.master = context.createGain();
      this.masterPanner = context.createStereoPanner();
      this.master.connect(this.masterPanner).connect(context.destination);
    }
    // Loads the recordings of the given General MIDI programs. An instrument
    // whose recordings cannot be loaded keeps its synthesised sound.
    async loadInstruments(programs) {
      const wanted = [...new Set(programs)].map((program) => RECORDED.get(program)).filter((instrument) => instrument && !recordings.has(instrument));
      await Promise.all(
        wanted.map(async (instrument) => {
          try {
            const buffers = await Promise.all(
              instrument.zones.map(async ({ root }) => {
                const response = await fetch(`./sounds/${instrument.folder}/${root}.ogg`);
                if (!response.ok) throw new Error(`HTTP ${response.status}`);
                return this.context.decodeAudioData(await response.arrayBuffer());
              }),
            );
            recordings.set(instrument, buffers);
          } catch (error) {
            console.warn(`[acorde] recorded ${instrument.folder} sound is not available: ${error?.message || error}`);
          }
        }),
      );
    }
    recordedSource(instrument, pitch, cents) {
      const index = Math.max(0, instrument.zones.findIndex((zone) => pitch <= zone.to));
      const zone = instrument.zones[index];
      const source = this.context.createBufferSource();
      source.buffer = recordings.get(instrument)[index];
      source.loop = true;
      source.loopStart = zone.loop[0] / SAMPLE_RATE;
      source.loopEnd = zone.loop[1] / SAMPLE_RATE;
      source.playbackRate.value = 2 ** ((pitch - zone.root) / 12 + cents / 1200);
      return source;
    }
    reverbInput() {
      if (!this.reverb) {
        this.reverb = this.context.createGain();
        this.reverb.gain.value = REVERB_LEVEL;
        const room = this.context.createConvolver();
        room.buffer = roomResponse(this.context);
        this.reverb.connect(room).connect(this.master);
      }
      return this.reverb;
    }
    async resume() {
      this.context ||= new AudioContext();
      if (!this.master) this.useContext(this.context);
      if (this.outputDeviceId) {
        try {
          await this.setOutputDevice(this.outputDeviceId);
        } catch {
          this.outputDeviceId = null;
        }
      }
      await this.context.resume();
      return this.context;
    }
    setMasterControls({ volume = 1, pan = 0, mute = false } = {}) {
      if (!this.master || !this.masterPanner) return;
      this.master.gain.value = mute ? 0 : Math.max(0, Math.min(1, Number(volume)));
      this.masterPanner.pan.value = Math.max(-1, Math.min(1, Number(pan)));
    }
    setMaxPolyphony(value = 128) {
      this.maxPolyphony = Number.isSafeInteger(value) ? Math.max(1, Math.min(512, value)) : 128;
    }
    // Every note of a piece is scheduled when playback starts, so the limit is on
    // the voices sounding together at `when`, not on the voices scheduled.
    enforcePolyphony(when) {
      for (;;) {
        let count = 0;
        let oldest = null;
        for (const node of this.nodes) {
          const { from, to } = node.acordeSpan;
          if (from > when || to <= when) continue;
          count += 1;
          if (!oldest || from < oldest.acordeSpan.from) oldest = node;
        }
        if (count < this.maxPolyphony) return;
        oldest.acordeSpan.to = when;
        try {
          oldest.stop(when);
        } catch {}
      }
    }
    async setOutputDevice(deviceId = null) {
      if (!this.context || typeof this.context.setSinkId !== 'function') return false;
      await this.context.setSinkId(deviceId || '');
      this.outputDeviceId = deviceId || null;
      return true;
    }
    schedule(events, start, channel = {}, channelKey = null) {
      if (channel.mute) return;
      const gainScale = Math.max(0, Math.min(1, Number(channel.volume ?? 1)));
      const panner = this.context.createStereoPanner();
      const channelGain = this.context.createGain();
      channelGain.gain.value = gainScale;
      panner.pan.value = Math.max(-1, Math.min(1, Number(channel.pan ?? 0)));
      channelGain.connect(panner).connect(this.master);
      this.channels.add(channelGain);
      this.channels.add(panner);
      if (channelKey !== null) this.channelBuses.set(channelKey, { gain: channelGain, panner });
      const voice = voiceFor(channel.program);
      const instrument = channel.timbre ? null : RECORDED.get(channel.program);
      const recorded = instrument && recordings.has(instrument) ? instrument : null;
      if (recorded) panner.connect(this.reverbInput());
      // Events placed to one side get their own panner under the channel's.
      const sides = new Map();
      const outputFor = (item) => {
        const side = Math.max(-1, Math.min(1, Number(item.pan) || 0));
        if (!side) return channelGain;
        if (!sides.has(side)) {
          const sidePanner = this.context.createStereoPanner();
          sidePanner.pan.value = side;
          sidePanner.connect(channelGain);
          this.channels.add(sidePanner);
          sides.set(side, sidePanner);
        }
        return sides.get(side);
      };
      events.forEach((item) => {
        if (item.decoded_sample) {
          this.scheduleDecodedSample(item.decoded_sample, item, start, outputFor(item), channelKey);
          return;
        }
        const output = outputFor(item);
        const reeds = item.reeds?.length ? item.reeds : [{ semitones: 0, cents: 0 }];
        // More reeds are louder, but not as loud as their sum.
        const reedScale = 1 / Math.sqrt(reeds.length);
        reeds.forEach((reed, index) => {
          const from = start + item.time_secs;
          this.enforcePolyphony(from);
          const sampled = item.is_metronome ? null : recorded;
          const oscillator = sampled ? this.recordedSource(sampled, item.pitch_midi + reed.semitones, reed.cents) : this.context.createOscillator();
          const gain = this.context.createGain();
          const shaped = !item.is_metronome && !channel.timbre && voice && typeof this.context.createPeriodicWave === 'function' ? voice : null;
          if (!sampled) {
            if (shaped) oscillator.setPeriodicWave(this.wave(shaped));
            else oscillator.type = item.is_metronome ? 'square' : channel.timbre === 'triangle' ? 'triangle' : 'sine';
            oscillator.frequency.value = item.is_metronome ? 1200 : 440 * 2 ** ((item.pitch_midi - 69 + reed.semitones) / 12 + reed.cents / 1200);
          }
          const scale = reedScale * (sampled ? sampled.gain : 1);
          const level = Math.max(0.03, item.velocity / 1270) * scale;
          const when = start + item.time_secs;
          const end = when + Math.max(0.04, item.duration_secs);
          // Where a hairpin has taken the level by the end of the note.
          const lastLevel = item.end_velocity ? Math.max(0.03, item.end_velocity / 1270) * scale : level;
          if (shaped) {
            const attacked = Math.min(when + shaped.attack, when + (end - when) / 2);
            gain.gain.setValueAtTime(0.001, when);
            gain.gain.linearRampToValueAtTime(level, attacked);
            if (shaped.sustain) {
              const release = sampled ? end : Math.max(attacked, end - 0.06);
              let from = attacked;
              const at = (time) => level + ((lastLevel - level) * (time - attacked)) / Math.max(0.001, release - attacked);
              // The bellows stop for a moment where they turn round.
              for (const turn of item.turns || []) {
                const time = when + turn;
                if (time - 0.03 <= from || time + 0.05 >= release) continue;
                gain.gain.linearRampToValueAtTime(at(time - 0.03), time - 0.03);
                gain.gain.linearRampToValueAtTime(at(time) * 0.25, time);
                gain.gain.linearRampToValueAtTime(at(time + 0.05), time + 0.05);
                from = time + 0.05;
              }
              // Held at the same level, or ramped to where the hairpin has got.
              if (lastLevel === level && from === attacked) gain.gain.setValueAtTime(level, release);
              else gain.gain.linearRampToValueAtTime(lastLevel, release);
            }
          } else gain.gain.setValueAtTime(level, when);
          const tail = sampled ? RECORDED_RELEASE : 0;
          gain.gain.exponentialRampToValueAtTime(0.001, end + tail);
          oscillator.connect(gain).connect(output);
          oscillator.start(start + item.time_secs);
          oscillator.stop(start + item.time_secs + Math.max(0.05, item.duration_secs) + tail);
          oscillator.acordeSpan = { from, to: from + Math.max(0.05, item.duration_secs) + tail };
          this.nodes.add(oscillator);
          oscillator.addEventListener('ended', () => {
            this.nodes.delete(oscillator);
            try {
              oscillator.disconnect();
            } catch {}
            try {
              gain.disconnect();
            } catch {}
          });
        });
      });
    }
    wave(voice) {
      this.waves ||= new Map();
      if (!this.waves.has(voice)) {
        const real = new Float32Array(voice.partials.length + 1);
        const imag = new Float32Array([0, ...voice.partials]);
        this.waves.set(voice, this.context.createPeriodicWave(real, imag));
      }
      return this.waves.get(voice);
    }
    scheduleDecodedSample(sample, event, start, destination = this.master, channelKey = null) {
      if (!this.context || !sample || !destination) return null;
      const channels = Number.isInteger(sample.channels) ? Math.max(1, Math.min(2, sample.channels)) : 1;
      const sampleRate = Number.isFinite(sample.sampleRate) ? Math.max(1, sample.sampleRate) : 44100;
      const pcm = Array.isArray(sample.pcm) || ArrayBuffer.isView(sample.pcm) ? sample.pcm : null;
      if (!pcm || pcm.length === 0 || pcm.length % channels !== 0) return null;
      const frames = pcm.length / channels;
      const cacheKey = typeof sample.cacheKey === 'string' && sample.cacheKey.length <= 256 ? sample.cacheKey : null;
      let buffer = cacheKey ? this.sampleBuffers.get(cacheKey) : null;
      if (!buffer) {
        buffer = this.context.createBuffer(channels, frames, sampleRate);
        for (let channel = 0; channel < channels; channel++) {
          const data = buffer.getChannelData(channel);
          for (let frame = 0; frame < frames; frame++) data[frame] = Number(pcm[frame * channels + channel]) || 0;
        }
        if (cacheKey) this.sampleBuffers.set(cacheKey, buffer);
      }
      const source = this.context.createBufferSource();
      const gain = this.context.createGain();
      const when = start + Math.max(0, Number(event.time_secs) || 0);
      const duration = Math.max(0.01, Number(event.duration_secs) || frames / sampleRate);
      this.enforcePolyphony(when);
      const velocity = Math.max(0, Math.min(1, (Number(event.velocity) || 0) / 127));
      const zoneEnvelope = event.sample_envelope && typeof event.sample_envelope === 'object' ? event.sample_envelope : {};
      const envelopeValue = (value, fallback) => (Number.isFinite(Number(value)) ? Number(value) : fallback);
      const attack = Math.min(0.2, Math.max(0, envelopeValue(zoneEnvelope.attack, duration / 4)));
      const release = Math.min(0.5, Math.max(0, envelopeValue(zoneEnvelope.release, duration / 3)));
      const sustainLevel = Number.isFinite(Number(zoneEnvelope.sustain)) ? Math.max(0.001, Math.min(1, Number(zoneEnvelope.sustain))) : 0.82;
      const sampleGain = Number.isFinite(Number(event.sample_gain)) ? Math.max(0, Math.min(2, Number(event.sample_gain))) : 1;
      const sustain = Math.max(0.001, velocity * sustainLevel * sampleGain);
      source.buffer = buffer;
      source.loop = Number.isInteger(sample.loopStart) && Number.isInteger(sample.loopEnd) && sample.loopEnd > sample.loopStart;
      if (source.loop) {
        source.loopStart = sample.loopStart / sampleRate;
        source.loopEnd = Math.min(frames, sample.loopEnd) / sampleRate;
      }
      const rootMidi = Number.isFinite(sample.rootMidi) ? sample.rootMidi : null;
      const tuningCents = Number.isFinite(Number(event.sample_tuning_cents)) ? Number(event.sample_tuning_cents) : 0;
      const pitchRatio = rootMidi !== null && Number.isFinite(event.pitch_midi) ? 2 ** ((event.pitch_midi - rootMidi) / 12 + tuningCents / 1200) : 1;
      const requestedRate = Number.isFinite(event.playback_rate) && event.playback_rate > 0 ? event.playback_rate : 1;
      source.playbackRate.value = Math.max(0.0625, Math.min(16, pitchRatio * requestedRate));
      gain.gain.setValueAtTime(0.0001, when);
      gain.gain.linearRampToValueAtTime(Math.max(0.0001, velocity), when + attack);
      gain.gain.setValueAtTime(sustain, when + attack);
      gain.gain.setValueAtTime(sustain, when + Math.max(attack, duration - release));
      gain.gain.exponentialRampToValueAtTime(0.0001, when + duration);
      source.connect(gain).connect(destination);
      source.start(when);
      const sustained = (Boolean(event.sustain) || this.sustainPedals.get(channelKey) === true) && channelKey !== null;
      if (!sustained) source.stop(when + duration);
      if (sustained) {
        if (!this.sustainNodes.has(channelKey)) this.sustainNodes.set(channelKey, new Set());
        this.sustainNodes.get(channelKey).add(source);
      }
      source.acordeSpan = { from: when, to: sustained ? Infinity : when + duration };
      this.nodes.add(source);
      source.addEventListener('ended', () => {
        this.nodes.delete(source);
        this.sustainNodes.get(channelKey)?.delete(source);
        try {
          source.disconnect();
        } catch {}
        try {
          gain.disconnect();
        } catch {}
      });
      return source;
    }
    releaseSustain(channelKey = null) {
      const nodes = this.sustainNodes.get(channelKey);
      if (!nodes) return 0;
      const count = nodes.size;
      nodes.forEach((node) => {
        try {
          node.stop((this.context?.currentTime || 0) + 0.05);
        } catch {}
      });
      this.sustainNodes.delete(channelKey);
      return count;
    }
    setSustain(channelKey = null, down = false) {
      if (channelKey === null) return false;
      this.sustainPedals.set(channelKey, down === true);
      if (!down) this.releaseSustain(channelKey);
      return true;
    }
    setChannelControls(channelKey, { volume = 1, pan = 0, mute = false } = {}) {
      const bus = this.channelBuses.get(channelKey);
      if (!bus) return false;
      bus.gain.gain.value = mute ? 0 : Math.max(0, Math.min(1, Number(volume)));
      bus.panner.pan.value = Math.max(-1, Math.min(1, Number(pan)));
      return true;
    }
    stopAll() {
      this.nodes.forEach((node) => {
        try {
          node.stop();
        } catch {}
        try {
          node.disconnect();
        } catch {}
      });
      this.nodes.clear();
      this.sustainNodes.clear();
      this.sustainPedals.clear();
      this.channels.forEach((node) => {
        try {
          node.disconnect();
        } catch {}
      });
      this.channels.clear();
      this.channelBuses.clear();
    }
    async dispose() {
      this.stopAll();
      if (this.context && this.context.state !== 'closed') await this.context.close();
      this.context = null;
      this.master = null;
      this.masterPanner = null;
      this.reverb = null;
      this.sampleBuffers.clear();
      this.waves?.clear();
    }
  }
  window.AcordeAudioBackend = OscillatorAudioBackend;
})();
