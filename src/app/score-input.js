// Pointer and keyboard input on the rendered score: note tools, note entry and the context menu.
function isContextMenuKey(event) {
  return event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10');
}
function openContextMenuFromKey(event, target) {
  if (!isContextMenuKey(event)) return;
  event.preventDefault();
  showScoreContextMenuForTarget(target);
}
// True when `end` is a later note than `start` in the same voice and measure.
function isLaterNoteInVoice(start, end) {
  return Boolean(start) && start.part === end.part && start.staff === end.staff && start.measure === end.measure && start.voice === end.voice && start.note < end.note;
}
async function applyTieTool(note, address) {
  await attempt('タイを変更できませんでした', () => applyCommand({ type: 'toggle_tie', ...noteTarget(address) }, 'ToggleTie'));
}
// The other note tools take two clicks: the first only remembers where to start.
async function applySlurTool(note, address) {
  if (!slurStart) {
    slurStart = address;
    selectRenderedNote(note);
    return;
  }
  await attempt('スラーを変更できませんでした', async () => {
    await applyCommand({ type: 'toggle_slur', start: slurStart, end: address }, 'ToggleSlur');
    slurStart = null;
  });
}
async function applyHairpinTool(note, address) {
  if (!isLaterNoteInVoice(hairpinStart, address)) {
    hairpinStart = address;
    selectRenderedNote(note);
    return;
  }
  await attempt('ヘアピンを変更できませんでした', async () => {
    await applyCommand(
      {
        type: 'add_hairpin',
        part_index: address.part,
        staff_index: address.staff,
        measure_index: address.measure,
        voice: address.voice,
        start_note_idx: hairpinStart.note,
        end_note_idx: address.note,
        kind: $('hairpin-kind').value,
      },
      'AddHairpin',
    );
    hairpinStart = null;
  });
}
async function applyOttavaTool(note, address) {
  if (!isLaterNoteInVoice(ottavaStart, address)) {
    ottavaStart = address;
    selectRenderedNote(note);
    return;
  }
  const start = ottavaStart;
  const selectedKind = $('ottava-kind').value;
  const clearing = selectedKind === 'clear';
  const label = clearing ? 'ClearOttava' : 'SetOttava';
  const commands = [
    { type: 'set_ottava', ...noteTarget(start), ottava_start: clearing ? null : selectedKind, ottava_end: false },
    { type: 'set_ottava', ...noteTarget(address), ottava_start: null, ottava_end: !clearing },
  ];
  await attempt('オッターヴァを変更できませんでした', async () => {
    await applyCommand({ type: 'batch', label, commands }, label);
    ottavaStart = null;
  });
}
async function applyPedalTool(note, address) {
  if (!isLaterNoteInVoice(pedalStart, address)) {
    pedalStart = address;
    selectRenderedNote(note);
    return;
  }
  await attempt('ペダルを変更できませんでした', async () => {
    await applyCommand(
      {
        type: 'add_pedal',
        part_index: address.part,
        staff_index: address.staff,
        measure_index: address.measure,
        voice: address.voice,
        start_note_idx: pedalStart.note,
        end_note_idx: address.note,
      },
      'AddPedal',
    );
    pedalStart = null;
  });
}
async function handleNoteClick(note, event) {
  const address = ['part', 'staff', 'measure', 'voice', 'note'].reduce((value, key) => ({ ...value, [key]: Number(note.dataset[key]) }), {});
  window.dispatchEvent(new CustomEvent('score-note-click', { detail: address }));
  const applyTool = { tie: applyTieTool, slur: applySlurTool, hairpin: applyHairpinTool, ottava: applyOttavaTool, pedal: applyPedalTool }[toolMode];
  if (applyTool) await applyTool(note, address);
  else selectRenderedNote(note, event.shiftKey);
}
function installNoteInteractions() {
  $('score')
    .querySelectorAll('[data-acorde-kind="note"]')
    .forEach((note) => {
      playbackNoteByAddress.set(note.dataset.noteAddr, note);
      note.setAttribute('tabindex', '0');
      note.setAttribute('role', 'button');
      note.setAttribute('aria-label', `Score note, measure ${Number(note.dataset.measure) + 1}, voice ${Number(note.dataset.voice) + 1}, note ${Number(note.dataset.note) + 1}`);
      note.addEventListener('click', (event) => handleNoteClick(note, event));
      note.addEventListener('keydown', (event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          selectRenderedNote(note, event.shiftKey);
        } else openContextMenuFromKey(event, note);
      });
    });
}
// Note and rest tools: a click in a measure adds at the position nearest the pointer.
async function addNoteAtMeasure(measure, event) {
  if (toolMode === 'select') return;
  event.stopPropagation();
  if (!currentScore) return;
  const part = Number(measure.dataset.part);
  const staff = Number(measure.dataset.staff);
  const measureIndex = Number(measure.dataset.measure);
  const voices = currentScore.parts?.[part]?.staves?.[staff]?.measures?.[measureIndex]?.voices || [];
  const voiceIndex = Math.min(activeVoiceIndex, Math.max(0, voices.length - 1));
  const voice = voices[voiceIndex] || [];
  const isRest = toolMode === 'rest';
  const bounds = measure.getBoundingClientRect();
  const ratio = bounds.width ? Math.max(0, Math.min(1, (event.clientX - bounds.left) / bounds.width)) : 0;
  const position = Math.round(ratio * voice.length);
  const tuple = $('tuplet-select').value ? $('tuplet-select').value.split(':').map(Number) : null;
  const command = {
    type: 'add_note',
    part_index: part,
    staff_index: staff,
    measure_index: measureIndex,
    voice: voiceIndex,
    position,
    pitch: isRest ? null : { step: 'C', octave: 4, alter: 0 },
    duration: engineDuration($('duration-select').value),
    dot_count: $('dot-toggle').checked ? 1 : 0,
    is_rest: isRest,
    tuplet: tuple ? { actual_notes: tuple[0], normal_notes: tuple[1] } : null,
  };
  await attempt('入力できませんでした', () => applyCommand(command, isRest ? 'AddRest' : 'AddNote'));
}
function installMeasureInteractions(interactiveSvgs) {
  const measureHitAreas = [...$('score').querySelectorAll('.acorde-measure-hit-area')];
  measureHitAreas.forEach((measure) => {
    measure.setAttribute('tabindex', '0');
    measure.setAttribute('role', 'button');
    measure.setAttribute('aria-label', `Measure ${Number(measure.dataset.measure) + 1}`);
    measure.addEventListener('keydown', (event) => openContextMenuFromKey(event, measure));
    measure.addEventListener('click', (event) => addNoteAtMeasure(measure, event));
  });
  // Clicks that land between hit areas still count for the measure under the pointer.
  interactiveSvgs.forEach((svg) => {
    svg.addEventListener('click', (event) => {
      if (toolMode === 'select' || event.target.closest?.('[data-acorde-kind="note"], [data-acorde-kind="rest"], .acorde-measure-hit-area')) return;
      const measure = measureHitAreas.find((candidate) => {
        const bounds = candidate.getBoundingClientRect();
        return event.clientX >= bounds.left && event.clientX <= bounds.right && event.clientY >= bounds.top && event.clientY <= bounds.bottom;
      });
      if (measure) void addNoteAtMeasure(measure, event);
    });
  });
}
function installMeasureTextInteractions() {
  $('score')
    .querySelectorAll('[data-acorde-kind="measure-text"]')
    .forEach((text) => {
      text.setAttribute('tabindex', '0');
      text.setAttribute('role', 'button');
      text.addEventListener('keydown', (event) => openContextMenuFromKey(event, text));
    });
}
// Bound once: #score outlives the SVG that each render replaces.
function installScoreContextMenu() {
  const scoreElement = $('score');
  if (scoreElement.dataset.contextMenuBound !== 'true')
    scoreElement.addEventListener('contextmenu', (event) => {
      const target = event.target.closest?.('[data-acorde-kind="note"], [data-acorde-kind="rest"], [data-acorde-kind="measure-text"], [data-acorde-kind="measure"]');
      if (!target || !currentScore) return;
      event.preventDefault();
      event.stopPropagation();
      showScoreContextMenuForTarget(target);
    });
  scoreElement.dataset.contextMenuBound = 'true';
}
