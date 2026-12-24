// An edit answered with only the changed measures must give the same score as
// sending all of it. Every command the engine patches is checked here.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const readline = require('node:readline');

const root = path.resolve(__dirname, '..');

function startEngine() {
  const child = spawn('cargo', ['run', '--quiet', '--manifest-path', path.join(root, 'engine/Cargo.toml')], { cwd: root, stdio: ['pipe', 'pipe', 'inherit'] });
  const pending = [];
  readline.createInterface({ input: child.stdout }).on('line', (line) => {
    const item = pending.shift();
    const response = JSON.parse(line);
    response.ok ? item.resolve(response.result) : item.reject(new Error(response.error));
  });
  return {
    call: (request) =>
      new Promise((resolve, reject) => {
        pending.push({ resolve, reject });
        child.stdin.write(`${JSON.stringify(request)}\n`);
      }),
    close: () => child.stdin.end(),
  };
}

test('a patched edit gives the same score as the whole one', async () => {
  const { applyScorePatch } = await import('../src/engine/engine-client.js');
  const engine = startEngine();
  try {
    const xml = fs.readFileSync(path.join(root, 'qa/fixtures/multivoice-ui.musicxml'), 'utf8');
    const { score } = await engine.call({ op: 'parse_musicxml_report', xml });
    await engine.call({ op: 'load_score', score });
    // A second bar, so that one edit can span two.
    let previous = await engine.call({ op: 'apply_command', command: { type: 'add_measure', after_index: 0 } });
    const at = { part_index: 0, staff_index: 0, measure_index: 0 };
    const note = { ...at, voice: 0, note_index: 0 };
    const pitch = { step: 'A', octave: 5, alter: 1 };
    const first = () => previous.parts[0].staves[0].measures[0].voices[0][0];
    const commands = [
      () => ({ type: 'add_note', ...at, voice: 1, position: 1, pitch, duration: 'Quarter', dot_count: 0, is_rest: false, tuplet: null }),
      () => ({ type: 'add_pitch', ...note, pitch }),
      () => ({ type: 'set_duration', ...note, duration: 'Eighth', dot_count: 1 }),
      () => ({ type: 'set_dynamic', ...note, dynamic: 'F' }),
      () => ({ type: 'set_grace', ...note, is_grace: true, slash: true }),
      () => ({ type: 'set_grace', ...note, is_grace: false, slash: false }),
      () => ({ type: 'set_lyric', ...note, lyric: { text: 'la', syllabic: 'Single' }, verse: 1 }),
      () => ({ type: 'set_chord_symbol', ...note, chord: null }),
      () => ({ type: 'set_fingering', ...note, fingering: 2 }),
      () => ({ type: 'set_stem', ...at, voice_index: 0, note_index: 0, stem_up: false }),
      () => ({ type: 'toggle_articulation', ...note, articulation: 'Staccato' }),
      () => ({ type: 'set_measure_text', ...at, text_index: 0, text: { text: 'dolce', style: 'Expression' } }),
      () => ({ type: 'set_tuplet', ...at, voice_index: 0, note_index: 0, tuplet: null }),
      () => ({ type: 'paste_voice', ...at, voice_index: 0, notes: [first()] }),
      () => ({ type: 'delete_note', ...at, voice: 0, note_id: first().id }),
      () => ({
        type: 'batch',
        label: 'two bars',
        commands: [
          { type: 'set_dynamic', ...note, dynamic: 'P' },
          { type: 'set_dynamic', ...note, measure_index: 1, dynamic: 'P' },
        ],
      }),
    ];
    let patched = 0;
    for (const build of commands) {
      const command = build();
      const answer = await engine.call({ op: 'apply_command', command, patch: true });
      await engine.call({ op: 'undo' });
      const whole = await engine.call({ op: 'redo' });
      if (answer.patch) {
        patched += 1;
        assert.deepEqual(applyScorePatch(previous, answer), whole, command.type);
      } else assert.deepEqual(answer, whole, command.type);
      previous = whole;
    }
    assert.ok(patched >= commands.length - 1, `only ${patched} edits were patched`);
  } finally {
    engine.close();
  }
});
