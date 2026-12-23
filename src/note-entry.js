// Note entry rules: which pitch a height on the staff means, and which engine
// commands put a note into a bar without changing the bar's length.
(function install(root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.AcordeNoteEntry = api;
})(typeof window === 'object' ? window : null, () => {
  const STEPS = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];
  // The written pitch of each clef's top staff line.
  const TOP_LINE = {
    Treble: 'F5',
    Treble8vb: 'F4',
    Treble8va: 'F6',
    Bass: 'A3',
    Bass8vb: 'A2',
    Bass8va: 'A4',
    Alto: 'G4',
    Tenor: 'E4',
    Soprano: 'D5',
    MezzoSoprano: 'B4',
    Baritone: 'C4',
  };
  const SHARPS = ['F', 'C', 'G', 'D', 'A', 'E', 'B'];
  const LENGTHS = [
    ['Whole', 0, 4],
    ['Half', 1, 3],
    ['Half', 0, 2],
    ['Quarter', 1, 1.5],
    ['Quarter', 0, 1],
    ['Eighth', 1, 0.75],
    ['Eighth', 0, 0.5],
    ['Sixteenth', 1, 0.375],
    ['Sixteenth', 0, 0.25],
    ['ThirtySecond', 0, 0.125],
    ['SixtyFourth', 0, 0.0625],
  ];
  const EPSILON = 1e-6;

  // The clef, key and bar length in force at a bar.
  function contextAt(score, part, staff, measure) {
    const line = score?.parts?.[part]?.staves?.[staff];
    let clef = line?.clef || 'Treble';
    let fifths = 0;
    let time = score?.settings?.time_signature;
    for (let index = 0; index <= measure; index += 1) {
      const bar = line?.measures?.[index];
      if (!bar) break;
      if (bar.clef) clef = bar.clef;
      if (bar.key_sig) fifths = bar.key_sig.fifths;
      if (bar.time_sig) time = bar.time_sig;
    }
    const beats = time?.numerator && time?.denominator ? (time.numerator * 4) / time.denominator : 4;
    return { clef: typeof clef === 'string' ? clef : 'Treble', fifths, beats };
  }

  // `halfSteps` counts lines and spaces downward from the top staff line.
  function pitchAt(clef, fifths, halfSteps) {
    const top = TOP_LINE[clef] || TOP_LINE.Treble;
    const position = Number(top.slice(1)) * 7 + STEPS.indexOf(top[0]) - halfSteps;
    const octave = Math.floor(position / 7);
    const step = STEPS[position - octave * 7];
    const order = fifths >= 0 ? SHARPS : [...SHARPS].reverse();
    const alter = order.slice(0, Math.abs(fifths)).includes(step) ? Math.sign(fifths) : 0;
    return { step, octave: Math.max(0, Math.min(9, octave)), alter };
  }

  // Written values adding up to `beats`, longest first.
  function lengths(beats) {
    const parts = [];
    let left = beats;
    for (const [duration, dot_count, value] of LENGTHS) {
      while (left >= value - EPSILON) {
        parts.push({ duration, dot_count, beats: value });
        left -= value;
      }
    }
    return parts;
  }

  /**
   * Commands that write a note over the bar's content from element `index` on,
   * the way MuseScore does: what it covers is replaced, the rest of a covered
   * element becomes rests, and what does not fit is tied into the next bar.
   * `entry` is { part, staff, measure, voice, index, pitch, duration, dot_count }
   * with `pitch: null` for a rest; `noteBeats` measures an existing element.
   * Returns null when the bar is longer than the engine can edit.
   */
  function plan(score, entry, noteBeats) {
    const { part, staff, voice, pitch } = entry;
    const measures = score?.parts?.[part]?.staves?.[staff]?.measures;
    if (!measures?.[entry.measure]) return null;
    const value = LENGTHS.find(([duration, dots]) => duration === entry.duration && dots === entry.dot_count)?.[2];
    if (!value) return null;
    const engineBeats = contextAt({ settings: score.settings }, 0, 0, 0).beats;
    const edits = [];
    const ties = [];
    let count = measures.length;
    let measure = entry.measure;
    let index = entry.index;
    let left = value;
    while (left > EPSILON) {
      const context = contextAt(score, part, staff, measure);
      // The engine cuts a bar at the score's opening meter (acorde's add_note).
      const capacity = measures[measure]?.actual_length ? context.beats : Math.min(context.beats, engineBeats);
      if (context.beats > capacity + EPSILON) return null;
      if (measure >= count) {
        edits.push({ type: 'add_measure', after_index: count - 1 });
        count += 1;
      }
      const items = measures[measure]?.voices?.[voice] || [];
      const start = Math.min(index, items.length);
      const onset = items.slice(0, start).reduce((sum, note) => sum + noteBeats(note), 0);
      const room = capacity - onset;
      if (room <= EPSILON) {
        // Appending to a full bar continues in the next one.
        measure += 1;
        index = 0;
        continue;
      }
      const here = Math.min(left, room);
      let end = start;
      let covered = 0;
      while (end < items.length && covered < here - EPSILON) covered += noteBeats(items[end++]);
      const address = { part_index: part, staff_index: staff, measure_index: measure, voice };
      for (let at = end - 1; at >= start; at -= 1) edits.push({ type: 'delete_note', note_id: items[at].id, ...address });
      const written = lengths(here);
      const after = lengths(Math.max(0, covered - here));
      // A voice that stops short of the bar line is filled up with rests.
      const total = items.reduce((sum, note) => sum + noteBeats(note), 0) - covered + here + Math.max(0, covered - here);
      const padding = end >= items.length ? lengths(Math.max(0, capacity - total)) : [];
      let position = start;
      for (const piece of [...written.map((item) => ({ ...item, note: pitch })), ...[...after, ...padding].map((item) => ({ ...item, note: null }))]) {
        edits.push({
          type: 'add_note',
          ...address,
          position: position,
          pitch: piece.note,
          duration: piece.duration,
          dot_count: piece.dot_count,
          is_rest: !piece.note,
        });
        position += 1;
      }
      left -= here;
      if (pitch) {
        for (let piece = 0; piece < written.length; piece += 1) {
          if (piece < written.length - 1 || left > EPSILON) ties.push({ type: 'toggle_tie', ...address, note_index: start + piece });
        }
      }
      measure += 1;
      index = 0;
    }
    return [...edits, ...ties];
  }

  /**
   * The command that changes a note's pitch and keeps everything else on it.
   * acorde's add_pitch adds a chord tone instead, so the voice is written back.
   */
  function repitch(score, address, pitch) {
    const items = score?.parts?.[address.part]?.staves?.[address.staff]?.measures?.[address.measure]?.voices?.[address.voice];
    const note = items?.[address.note];
    if (!note || note.is_rest || !note.pitches?.length) return null;
    const notes = items.map((item, index) => (index === address.note ? { ...item, pitches: [{ ...item.pitches[0], ...pitch }, ...item.pitches.slice(1)] } : item));
    return { type: 'paste_voice', part_index: address.part, staff_index: address.staff, measure_index: address.measure, voice_index: address.voice, notes };
  }

  return { contextAt, pitchAt, lengths, plan, repitch };
});
