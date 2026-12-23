// Note and rest tools on the drawn score: the height clicked is the pitch, a
// ghost note shows it before the click, and a note can be dragged up or down.

// Height of a staff's top line and the gap between its lines, on screen.
function staffAt(element, y) {
  const svg = element.closest('svg');
  const bounds = element.getBoundingClientRect();
  const x = bounds.left + bounds.width / 2;
  const lines = [...(svg?.querySelectorAll('.acorde-staff-line') || [])]
    .map((line) => line.getBoundingClientRect())
    .filter((line) => line.left <= x && line.right >= x)
    .map((line) => line.top + line.height / 2)
    .sort((a, b) => a - b);
  let best = null;
  for (let index = 0; index + 4 < lines.length; index += 5) {
    const centre = lines[index + 2];
    if (!best || Math.abs(centre - y) < Math.abs(best.centre - y)) best = { centre, top: lines[index], space: (lines[index + 4] - lines[index]) / 4 };
  }
  return best;
}

// Where a click on a measure would write, and which pitch.
function noteEntryAt(measure, event) {
  const part = Number(measure.dataset.part);
  const staff = Number(measure.dataset.staff);
  const measureIndex = Number(measure.dataset.measure);
  const voices = currentScore.parts?.[part]?.staves?.[staff]?.measures?.[measureIndex]?.voices || [];
  const voice = Math.min(activeVoiceIndex, Math.max(0, voices.length - 1));
  const items = voices[voice] || [];
  const drawn = [...$('score').querySelectorAll(`[data-part="${part}"][data-staff="${staff}"][data-measure="${measureIndex}"][data-voice="${voice}"][data-note]`)];
  const hit = drawn.find((element) => element.getBoundingClientRect().right >= event.clientX - 4);
  let index = hit ? Number(hit.dataset.note) : items.length;
  const context = window.AcordeNoteEntry.contextAt(currentScore, part, staff, measureIndex);
  // Past the end of a full bar (or of a bar that ends in a rest) means its last element.
  const filled = items.reduce((sum, item) => sum + window.AcordeScoreEditing.noteBeats(item), 0);
  if (index >= items.length && items.length && (items[items.length - 1].is_rest || filled >= context.beats - 1e-6)) index = items.length - 1;
  const lines = staffAt(measure, event.clientY);
  const halfSteps = lines ? Math.round((event.clientY - lines.top) / (lines.space / 2)) : 4;
  return { part, staff, measure: measureIndex, voice, index, items, lines, halfSteps, pitch: window.AcordeNoteEntry.pitchAt(context.clef, context.fifths, halfSteps) };
}

async function addNoteAtMeasure(measure, event) {
  if (toolMode === 'select') return;
  event.stopPropagation();
  if (!currentScore) return;
  removeGhostNote();
  const target = noteEntryAt(measure, event);
  const isRest = toolMode === 'rest';
  const label = isRest ? 'AddRest' : 'AddNote';
  const pitch = isRest ? null : target.pitch;
  await writeNote({ ...target, pitch, ...toolbarValue() }, label);
}

// The note value chosen in the toolbar.
function toolbarValue() {
  const tuplet = $('tuplet-select').value ? $('tuplet-select').value.split(':').map(Number) : null;
  return {
    duration: engineDuration($('duration-select').value),
    dot_count: $('dot-toggle').checked ? 1 : 0,
    tuplet: tuplet && { actual_notes: tuplet[0], normal_notes: tuplet[1] },
  };
}

// Writes over the bar without changing its length, then moves the selection to
// what was written so the next entry follows it.
async function writeNote(entry, label) {
  const commands = window.AcordeNoteEntry.plan(currentScore, entry, window.AcordeScoreEditing.noteBeats);
  if (!commands?.length) return uiAlert('ここには入力できません（連符の途中か、拍子が曲の先頭より長い小節です）。');
  const toolbar = ['duration-select', 'tuplet-select'].map((id) => [id, $(id).value]);
  const dotted = $('dot-toggle').checked;
  if (!(await applyCommandsInBatches(commands, label))) return;
  const address = [entry.part, entry.staff, commands.cursor.measure, entry.voice, commands.cursor.note].join(':');
  const written = $('score').querySelector(`[data-note-addr="${address}"]`);
  if (!written) return;
  selectRenderedNote(written);
  for (const [id, value] of toolbar) $(id).value = value;
  $('dot-toggle').checked = dotted;
  syncNoteInputToolbar();
}

function removeGhostNote() {
  $('score').querySelector('.acorde-ghost-note')?.remove();
}

// The note that a click here would write.
function showGhostNote(event) {
  removeGhostNote();
  if (toolMode !== 'note' || !currentScore) return;
  const measure = [...$('score').querySelectorAll('.acorde-measure-hit-area')].find((area) => {
    const bounds = area.getBoundingClientRect();
    return event.clientX >= bounds.left && event.clientX <= bounds.right && event.clientY >= bounds.top && event.clientY <= bounds.bottom;
  });
  if (!measure) return;
  const target = noteEntryAt(measure, event);
  const matrix = measure.closest('svg').getScreenCTM()?.inverse();
  if (!target.lines || !matrix) return;
  const y = target.lines.top + (target.halfSteps * target.lines.space) / 2;
  const centre = new DOMPoint(event.clientX, y).matrixTransform(matrix);
  const radius = (target.lines.space / 2) * matrix.d;
  const ghost = document.createElementNS('http://www.w3.org/2000/svg', 'ellipse');
  ghost.setAttribute('class', 'acorde-ghost-note');
  ghost.setAttribute('cx', centre.x);
  ghost.setAttribute('cy', centre.y);
  ghost.setAttribute('rx', radius * 1.2);
  ghost.setAttribute('ry', radius * 0.9);
  measure.closest('svg').append(ghost);
}

// Select tool: dragging a note head up or down moves it by staff steps.
function startNoteDrag(event) {
  const note = event.target.closest?.('[data-acorde-kind="note"]');
  if (event.button !== 0 || toolMode !== 'select' || !note || !currentScore) return;
  const address = ['part', 'staff', 'measure', 'voice', 'note'].reduce((value, key) => ({ ...value, [key]: Number(note.dataset[key]) }), {});
  const lines = staffAt(note, event.clientY);
  const item = noteAt(address);
  if (!lines || !item?.pitches?.[0]) return;
  const start = event.clientY;
  const steps = (moved) => Math.round((moved.clientY - start) / (lines.space / 2));
  const scale = note.ownerSVGElement.getScreenCTM()?.inverse().d || 1;
  const move = (moved) => (note.style.transform = `translateY(${((steps(moved) * lines.space) / 2) * scale}px)`);
  const end = async (released) => {
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerup', end);
    note.style.transform = '';
    const down = steps(released);
    if (!down) return;
    const { step, octave } = item.pitches[0];
    const position = octave * 7 + 'CDEFGAB'.indexOf(step) - down;
    const fifths = window.AcordeNoteEntry.contextAt(currentScore, address.part, address.staff, address.measure).fifths;
    // Counted from the treble clef's top line (F5), so the key applies.
    const pitch = window.AcordeNoteEntry.pitchAt('Treble', fifths, 5 * 7 + 3 - position);
    await attempt('音高を変更できませんでした', () => applyCommand(window.AcordeNoteEntry.repitch(currentScore, address, pitch), 'DragPitch'));
  };
  window.addEventListener('pointermove', move);
  window.addEventListener('pointerup', end);
}

document.getElementById('score').addEventListener('pointermove', showGhostNote);
document.getElementById('score').addEventListener('pointerleave', removeGhostNote);
document.getElementById('score').addEventListener('pointerdown', startNoteDrag);
