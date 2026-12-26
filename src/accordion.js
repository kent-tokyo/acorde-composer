// Accordion notation: bellows and register marks at a beat, and where a chord
// sits on the Stradella (standard bass) buttons.
(function install(root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.AcordeAccordion = api;
})(typeof window === 'object' ? window : null, () => {
  const EPSILON = 1e-6;
  // Columns of the bass side, a fifth apart, as they run along the bellows.
  const COLUMNS = ['Db', 'Ab', 'Eb', 'Bb', 'F', 'C', 'G', 'D', 'A', 'E', 'B', 'F#'];
  const ROWS = ['counterbass', 'bass', 'major', 'minor', 'seventh', 'diminished'];
  const ENHARMONIC = { 'C#': 'Db', 'D#': 'Eb', Gb: 'F#', 'G#': 'Ab', 'A#': 'Bb', 'E#': 'F', Fb: 'E', 'B#': 'C', Cb: 'B' };
  const CHORD_ROW = { major: 'major', minor: 'minor', dominant: 'seventh', diminished: 'diminished' };
  const SEMITONE = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
  // Register switches, named as they usually are on the instrument.
  const REGISTERS = Object.freeze({
    clarinet: { low: false, middle: 1, high: false },
    piccolo: { low: false, middle: 0, high: true },
    bassoon: { low: true, middle: 0, high: false },
    oboe: { low: false, middle: 1, high: true },
    violin: { low: false, middle: 2, high: false },
    musette: { low: false, middle: 3, high: false },
    bandoneon: { low: true, middle: 1, high: false },
    organ: { low: true, middle: 0, high: true },
    accordion: { low: true, middle: 2, high: false },
    master: { low: true, middle: 2, high: true },
  });

  // Where the element at `index` of a voice starts, in quarter-note beats.
  function positionBeats(voice, index, noteBeats) {
    const beats = (voice || []).slice(0, index).reduce((sum, note) => sum + noteBeats(note), 0);
    return Math.round(beats * 1e6) / 1e6;
  }

  const elsewhere = (marks, position) => (marks || []).filter((mark) => Math.abs(mark.position_beats - position) > EPSILON);
  const inOrder = (marks) => marks.sort((a, b) => a.position_beats - b.position_beats);

  // Choosing the mark that is already there removes it.
  function bellowsMarks(marks, position, direction) {
    const same = (marks || []).some((mark) => Math.abs(mark.position_beats - position) <= EPSILON && mark.direction === direction);
    return inOrder([...elsewhere(marks, position), ...(same ? [] : [{ position_beats: position, direction }])]);
  }

  // `register` is a name from REGISTERS; null removes the mark.
  function registrations(marks, position, register) {
    const dots = REGISTERS[register];
    return inOrder([...elsewhere(marks, position), ...(dots ? [{ position_beats: position, ...dots }] : [])]);
  }

  const column = (name) => COLUMNS.indexOf(ENHARMONIC[name] || name);
  const pitchClass = (name) => (SEMITONE[name[0]] + (name[1] === '#' ? 1 : name[1] === 'b' ? -1 : 0) + 12) % 12;

  /**
   * The buttons for a chord symbol: [{ column, row }] with the bass first, or
   * null when no single chord button plays this kind of chord.
   */
  function stradella(chord) {
    const row = CHORD_ROW[chord?.kind];
    const root = chord?.root ? column(chord.root) : -1;
    if (!row || root < 0) return null;
    let bass = { column: root, row: 'bass' };
    if (chord.bass) {
      // A major third above the root has its own button under the root's column.
      if (pitchClass(chord.bass) === (pitchClass(chord.root) + 4) % 12) bass = { column: root, row: 'counterbass' };
      else if (column(chord.bass) >= 0) bass = { column: column(chord.bass), row: 'bass' };
      else return null;
    }
    return [bass, { column: root, row }];
  }

  // The usual left-hand fingers: ring finger on the bass, middle finger on the chord.
  const fingerFor = (note) => (note?.pitches?.length > 1 ? 3 : 4);

  // General MIDI accordion and tango accordion.
  const ACCORDION_PROGRAMS = Object.freeze([21, 23]);
  // Detune of each middle reed, in cents: one reed is in tune, two beat as on a
  // violin register, three as on a musette.
  const MIDDLE_CENTS = Object.freeze({ 1: [0], 2: [0, 10], 3: [-12, 0, 12] });
  // How far the right hand sits to the left, and the left hand to the right, as
  // a listener facing the player hears them.
  const SIDE = 0.25;

  // The reeds a register switch opens, as offsets from the written pitch.
  function reeds(dots) {
    return [
      ...(dots.low ? [{ semitones: -12, cents: 0 }] : []),
      ...(MIDDLE_CENTS[dots.middle] || []).map((cents) => ({ semitones: 0, cents })),
      ...(dots.high ? [{ semitones: 12, cents: 0 }] : []),
    ];
  }

  // The register switch in force at a written position, or null before the first one.
  function registerAt(measures, measure, position) {
    for (let index = measure; index >= 0; index -= 1) {
      const marks = (measures[index]?.accordion_registrations || []).filter((mark) => index < measure || mark.position_beats <= position + EPSILON);
      if (marks.length) return inOrder([...marks])[marks.length - 1];
    }
    return null;
  }

  /**
   * Playback events as an accordion sounds them: each hand on its own side, and
   * the right hand through the reeds of the register mark above it.
   */
  function voiced(score, events, noteBeats) {
    return events.map((event) => {
      const [partIndex, staff, measure, voice, note] = String(event.address || '').split(':').map(Number);
      const part = event.address ? score.parts?.[partIndex] : null;
      if (!part || !ACCORDION_PROGRAMS.includes(part.midi_program)) return event;
      if (staff > 0) return { ...event, pan: SIDE };
      const measures = part.staves[0].measures;
      const notes = measures[measure]?.voices?.[voice];
      const mark = notes && registerAt(measures, measure, positionBeats(notes, note, noteBeats));
      return { ...event, pan: -SIDE, ...(mark ? { reeds: reeds(mark) } : {}) };
    });
  }

  return { COLUMNS, ROWS, REGISTERS, positionBeats, bellowsMarks, registrations, stradella, fingerFor, reeds, voiced };
});
