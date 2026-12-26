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
   * with `pitch: null` for a rest, plus `tuplet` to write (or fill) a tuplet;
   * `noteBeats` measures an existing element. The result's `cursor` is where
   * the next entry follows from. Returns null when it cannot be written without
   * breaking a tuplet, or the bar is longer than the engine can edit.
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
    const tuplet = entry.tuplet || null;
    const sameValue = (item) => item?.duration?.toLowerCase() === entry.duration.toLowerCase() && (item.dot_count || 0) === entry.dot_count;
    const sameTuplet = (item) => !tuplet || (item.tuplet?.actual_notes === tuplet.actual_notes && item.tuplet?.normal_notes === tuplet.normal_notes);
    // A tuplet member of the same written value is replaced where it stands.
    const member = measures[measure]?.voices?.[voice]?.[index];
    if (member?.tuplet && sameValue(member) && sameTuplet(member)) {
      const address = { part_index: part, staff_index: staff, measure_index: measure, voice };
      const commands = [
        { type: 'delete_note', note_id: member.id, ...address },
        { type: 'add_note', ...address, position: index, pitch, duration: entry.duration, dot_count: entry.dot_count, is_rest: !pitch, tuplet: member.tuplet },
      ];
      for (const extra of (pitch && entry.chord) || []) commands.push({ type: 'add_pitch', ...address, note_index: index, pitch: extra });
      return Object.assign(commands, { cursor: { measure, note: index } });
    }
    // A new tuplet takes the time of `normal_notes` plain values.
    let left = tuplet ? value * tuplet.normal_notes : value;
    let cursor = null;
    // Positions inside a tuplet are not whole numbers of the shortest value.
    const clean = (beats) => Math.abs(beats * 16 - Math.round(beats * 16)) < EPSILON;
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
      if (tuplet && here < left - EPSILON) return null;
      let end = start;
      let covered = 0;
      while (end < items.length && covered < here - EPSILON) covered += noteBeats(items[end++]);
      if (!clean(onset) || !clean(onset + covered)) return null;
      const address = { part_index: part, staff_index: staff, measure_index: measure, voice };
      for (let at = end - 1; at >= start; at -= 1) edits.push({ type: 'delete_note', note_id: items[at].id, ...address });
      const written = tuplet ? Array.from({ length: tuplet.actual_notes }, () => ({ duration: entry.duration, dot_count: entry.dot_count, tuplet })) : lengths(here);
      const after = lengths(Math.max(0, covered - here));
      // A voice that stops short of the bar line is filled up with rests.
      const total = items.reduce((sum, note) => sum + noteBeats(note), 0) - covered + here + Math.max(0, covered - here);
      const padding = end >= items.length ? lengths(Math.max(0, capacity - total)) : [];
      let position = start;
      for (const piece of [...written.map((item, at) => ({ ...item, note: tuplet && at ? null : pitch })), ...[...after, ...padding].map((item) => ({ ...item, note: null }))]) {
        edits.push({
          type: 'add_note',
          ...address,
          position: position,
          pitch: piece.note,
          duration: piece.duration,
          dot_count: piece.dot_count,
          is_rest: !piece.note,
          ...(piece.tuplet ? { tuplet: piece.tuplet } : {}),
        });
        for (const extra of (piece.note && entry.chord) || []) edits.push({ type: 'add_pitch', ...address, note_index: position, pitch: extra });
        position += 1;
      }
      left -= here;
      cursor = { measure, note: start + (tuplet ? 0 : written.length - 1) };
      if (pitch && !tuplet) {
        for (let piece = 0; piece < written.length; piece += 1) {
          if (piece < written.length - 1 || left > EPSILON) ties.push({ type: 'toggle_tie', ...address, note_index: start + piece });
        }
      }
      measure += 1;
      index = 0;
    }
    return Object.assign([...edits, ...ties], { cursor });
  }

  // Where typing, pasting or MIDI writes: over a selected rest, after a
  // selected note, and at the first rest of a bar with nothing selected.
  function insertionIndex(items, selected) {
    if (items[selected]) return items[selected].is_rest ? selected : selected + 1;
    if (selected === -1) return 0;
    const rest = items.findIndex((item) => item.is_rest);
    return rest < 0 ? items.length : rest;
  }

  // The octave that keeps the typed step closest to the previous pitch.
  function nearestOctave(step, previous) {
    if (!previous) return 4;
    const height = (pitch) => pitch.octave * 7 + STEPS.indexOf(pitch.step);
    const distance = (octave) => Math.abs(height({ step, octave }) - height(previous));
    return [previous.octave - 1, previous.octave, previous.octave + 1].reduce((best, octave) => (distance(octave) < distance(best) ? octave : best));
  }

  // Every voice of the bars `from`..`to` of one staff, with each bar's length.
  function copyRange(score, part, staff, from, to) {
    const bars = score?.parts?.[part]?.staves?.[staff]?.measures?.slice(from, to + 1) || [];
    return bars.map((bar, offset) => ({ beats: contextAt(score, part, staff, from + offset).beats, voices: bar.voices || [] }));
  }

  /**
   * Commands that replace the bars from `measure` on with copied ones, adding
   * bars at the end when needed. Returns null when a target bar has another
   * length than its source. `newId` renames the copies.
   */
  function pasteRange(score, { part, staff, measure }, bars, newId) {
    const count = score?.parts?.[part]?.staves?.[staff]?.measures?.length || 0;
    if (!count || !bars.length) return null;
    const last = contextAt(score, part, staff, count - 1).beats;
    const fits = bars.every((bar, offset) => Math.abs((measure + offset < count ? contextAt(score, part, staff, measure + offset).beats : last) - bar.beats) < EPSILON);
    if (!fits) return null;
    const commands = [];
    for (let index = count; index < measure + bars.length; index += 1) commands.push({ type: 'add_measure', after_index: index - 1 });
    const voices = Math.max(...bars.map((bar) => bar.voices.length));
    for (let voice = 0; voice < voices; voice += 1) {
      const measures = bars.map((bar) => (bar.voices[voice] || []).map((item) => ({ ...item, id: newId() })));
      commands.push({ type: 'paste_range', part_index: part, staff_index: staff, voice_index: voice, target_measure: measure, measures });
    }
    return commands;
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

  // The bars `from`..`to` of one staff with their content replaced by rests.
  function clearRange(score, part, staff, from, to, noteBeats, newId) {
    const bars = copyRange(score, part, staff, from, to);
    const voices = Math.max(1, ...bars.map((bar) => bar.voices.length));
    const rest = ({ duration, dot_count }) => ({ id: newId(), is_rest: true, pitches: [], duration, dot_count, tie_start: false, tie_end: false, beam: 'None', articulations: [] });
    // A pickup or irregular bar holds what its first voice holds now.
    const held = (bar) => (bar.voices[0] || []).reduce((sum, note) => sum + noteBeats(note), 0) || bar.beats;
    return Array.from({ length: voices }, (_, voice) => ({
      type: 'paste_range',
      part_index: part,
      staff_index: staff,
      voice_index: voice,
      target_measure: from,
      measures: bars.map((bar) => (voice ? [] : lengths(held(bar)).map(rest))),
    }));
  }

  /**
   * Adds the articulation to every note of the bars `from`..`to` of one staff,
   * or removes it when all of them have it already. Rests are left alone.
   */
  function toggleRangeArticulation(score, part, staff, from, to, articulation) {
    const bars = copyRange(score, part, staff, from, to);
    const key = JSON.stringify(articulation);
    const has = (note) => (note.articulations || []).some((item) => JSON.stringify(item) === key);
    const notes = bars.flatMap((bar) => bar.voices.flat()).filter((note) => !note.is_rest);
    if (!notes.length) return [];
    const remove = notes.every(has);
    const change = (note) => {
      if (note.is_rest || (!remove && has(note))) return note;
      const others = (note.articulations || []).filter((item) => JSON.stringify(item) !== key);
      return { ...note, articulations: remove ? others : [...others, articulation] };
    };
    const voices = Math.max(...bars.map((bar) => bar.voices.length));
    return Array.from({ length: voices }, (_, voice) => ({
      type: 'paste_range',
      part_index: part,
      staff_index: staff,
      voice_index: voice,
      target_measure: from,
      measures: bars.map((bar) => (bar.voices[voice] || []).map(change)),
    }));
  }

  return { contextAt, pitchAt, lengths, plan, insertionIndex, nearestOctave, copyRange, pasteRange, repitch, clearRange, toggleRangeArticulation };
});
