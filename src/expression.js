// What playback does inside a sounding note: a hairpin keeps changing the level
// while the note is held, and an accordion's bellows change interrupts it.
// Events come from acorde with the level at their start only.
(function install(root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.AcordeExpression = api;
})(typeof window === 'object' ? window : null, () => {
  // General MIDI accordion and tango accordion.
  const ACCORDION_PROGRAMS = Object.freeze([21, 23]);
  // How far a hairpin moves the level when no marking follows it, as in acorde.
  const HAIRPIN_STEP = 24;
  // How close after a hairpin the next note still states where it was leading.
  const REACH_BEATS = 1;
  const EPSILON = 1e-6;

  const clamp = (value) => Math.max(1, Math.min(127, value));
  const addressOf = (event) => (event.address ? event.address.split(':').map(Number) : null);
  const noteOf = (score, [part, staff, measure, voice, note]) => score.parts?.[part]?.staves?.[staff]?.measures?.[measure]?.voices?.[voice]?.[note];
  const endOf = (event) => event.time_secs + event.duration_secs;
  const secondsPerBeat = (event) => (event.duration_beats > 0 ? event.duration_secs / event.duration_beats : 0);

  // The hairpins of one staff as { start, end, from, to } in seconds and velocity.
  function hairpins(score, events) {
    const open = new Map();
    const spans = [];
    for (const { event, address } of events) {
      const note = noteOf(score, address);
      if (!note) continue;
      const voice = address[3];
      if (note.hairpin_start) open.set(voice, { event, up: note.hairpin_start === 'Crescendo' });
      const begun = open.get(voice);
      if (begun && note.hairpin_end) {
        open.delete(voice);
        const end = endOf(event);
        const from = begun.event.velocity;
        // The level the hairpin leads to is the one the music goes on with.
        const next = events.find((item) => item.event.time_secs >= end - EPSILON && item.event.time_secs <= end + REACH_BEATS * secondsPerBeat(event) + EPSILON)?.event.velocity;
        const led = next !== undefined && (begun.up ? next > from : next < from);
        spans.push({ start: begun.event.time_secs, end, from, to: led ? next : clamp(from + (begun.up ? HAIRPIN_STEP : -HAIRPIN_STEP)) });
      }
    }
    return spans.filter((span) => span.end > span.start);
  }

  const levelAt = (span, time) => Math.round(span.from + ((span.to - span.from) * (Math.min(span.end, Math.max(span.start, time)) - span.start)) / (span.end - span.start));

  // Seconds at which the bellows of an accordion part turn round.
  function bellowsTurns(score, partIndex, events, noteBeats) {
    const starts = new Map();
    for (const { event, address } of events) {
      const [, staff, measure, voice, note] = address;
      const before = score.parts[partIndex].staves[staff].measures[measure]?.voices?.[voice]?.slice(0, note) || [];
      const position = before.reduce((sum, item) => sum + noteBeats(item), 0);
      const spb = secondsPerBeat(event);
      // Every pass of a repeat starts the bar at its own time.
      const start = event.time_secs - position * spb;
      if (!starts.has(measure)) starts.set(measure, []);
      if (!starts.get(measure).some((item) => Math.abs(item.start - start) < 0.01)) starts.get(measure).push({ start, spb });
    }
    const passes = [...starts].flatMap(([measure, list]) =>
      list.flatMap(({ start, spb }) =>
        (score.parts[partIndex].staves[0].measures[measure]?.bellows_marks || []).map((mark) => ({ time: start + mark.position_beats * spb, direction: mark.direction })),
      ),
    );
    let direction = null;
    const turns = [];
    for (const mark of passes.sort((a, b) => a.time - b.time)) {
      if (direction !== null && mark.direction !== direction) turns.push(mark.time);
      direction = mark.direction;
    }
    return turns;
  }

  /**
   * Adds `end_velocity` to notes that a hairpin changes while they sound, and
   * `turns` (seconds from the note's start) to accordion notes held across a
   * bellows change.
   */
  function shaped(score, events, noteBeats) {
    const staves = new Map();
    for (const event of events) {
      const address = event.is_metronome ? null : addressOf(event);
      if (!address || !noteOf(score, address)) continue;
      const key = `${address[0]}:${address[1]}`;
      if (!staves.has(key)) staves.set(key, []);
      staves.get(key).push({ event, address });
    }
    const changes = new Map();
    const parts = new Map();
    for (const list of staves.values()) {
      list.sort((a, b) => a.event.time_secs - b.event.time_secs);
      const partIndex = list[0].address[0];
      if (!parts.has(partIndex)) parts.set(partIndex, []);
      parts.get(partIndex).push(...list);
      for (const span of hairpins(score, list))
        for (const { event } of list) {
          if (event.time_secs < span.start - EPSILON || event.time_secs >= span.end - EPSILON) continue;
          const end_velocity = levelAt(span, endOf(event));
          if (end_velocity !== event.velocity) changes.set(event, { end_velocity });
        }
    }
    for (const [partIndex, list] of parts) {
      if (!ACCORDION_PROGRAMS.includes(score.parts[partIndex].midi_program)) continue;
      for (const turn of bellowsTurns(score, partIndex, list, noteBeats))
        for (const { event } of list) {
          if (turn <= event.time_secs + 0.05 || turn >= endOf(event) - 0.05) continue;
          const change = changes.get(event) || {};
          changes.set(event, { ...change, turns: [...(change.turns || []), turn - event.time_secs] });
        }
    }
    return events.map((event) => (changes.has(event) ? { ...event, ...changes.get(event) } : event));
  }

  return { shaped };
});
