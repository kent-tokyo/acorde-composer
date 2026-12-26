// Commands that change the score: clipboard, transpose, tuplets and history.
// Runs a change to the score and tells the user why when it fails.
async function attempt(failureMessage, work) {
  try {
    await work();
  } catch (error) {
    uiAlert(`${failureMessage}: ${userFacingError(error)}`);
  }
}
// Note addresses as the editor keeps them ({ part, staff, measure, voice, note }).
function voiceAt({ part, staff, measure, voice }) {
  return currentScore?.parts?.[part]?.staves?.[staff]?.measures?.[measure]?.voices?.[voice];
}
function noteAt(address) {
  return voiceAt(address)?.[address.note];
}
// The same address as the fields of an engine command.
function noteTarget({ part, staff, measure, voice, note }, voiceKey = 'voice') {
  return { part_index: part, staff_index: staff, measure_index: measure, [voiceKey]: voice, note_index: note };
}
function resetHistory() {
  history.past.length = 0;
  history.future.length = 0;
  scoreCommands.length = 0;
  updateHistory();
}
function commandHistoryText(command) {
  if (command.type === 'replace_score') return 'Accompaniment';
  if (command.type === 'batch') return `${command.label || 'Batch'} (${command.commands.length} operations)`;
  const labels = {
    add_note: command.is_rest ? 'Add rest' : 'Add note',
    add_measure: 'Add measure',
    delete_measure: 'Delete measure',
    delete_note: 'Delete note',
    set_duration: 'Change duration',
    set_dynamic: 'Set dynamic',
    set_grace: 'Set grace note',
    set_lyric: 'Set lyric',
    set_chord_symbol: 'Set chord symbol',
    toggle_articulation: 'Toggle articulation',
    toggle_slur: 'Toggle slur',
    toggle_tie: 'Toggle tie',
    transpose_staff_region: 'Transpose bars',
  };
  const target = command.measure_index === undefined ? '' : ` · measure ${command.measure_index + 1}`;
  return `${labels[command.type] || command.type}${target}`;
}
function renderHistory() {
  const list = $('history-list');
  if (!list) return;
  list.replaceChildren(
    ...scoreCommands.map((command, index) => {
      const item = document.createElement('li');
      item.textContent = `${index + 1}. ${commandHistoryText(command)}`;
      return item;
    }),
  );
  $('history-summary').textContent = `${history.past.length} undoable · ${history.future.length} redoable · ${scoreCommands.length} applied`;
}
function updateHistory() {
  $('undo-button').disabled = history.past.length === 0;
  $('redo-button').disabled = history.future.length === 0;
  renderHistory();
  syncApplicationMenuState();
}
function refreshSelectionActions() {
  const disabled = !currentScore || !selectedAddress;
  SELECTION_REQUIRED_IDS.forEach((id) => {
    const element = $(id);
    if (!element) return;
    element.disabled = disabled;
    element.setAttribute('aria-disabled', String(disabled));
    element.title = disabled ? 'Select a note or measure first' : '';
  });
  syncApplicationMenuState();
}
async function applyCommand(command, label = 'Composer') {
  currentScore = await window.acorde.applyCommand(command, label);
  markDirty();
  updateScoreHeader();
  // Recorded before drawing: another score can be opened while pages are engraved.
  history.past.push(command);
  history.future.length = 0;
  scoreCommands.push(command);
  updateHistory();
  await renderAndUpdateCurrentScore();
}
function pitchFromMidi(midi) {
  const names = [
    ['C', 0],
    ['C', 1],
    ['D', 0],
    ['D', 1],
    ['E', 0],
    ['F', 0],
    ['F', 1],
    ['G', 0],
    ['G', 1],
    ['A', 0],
    ['A', 1],
    ['B', 0],
  ];
  const [step, alter] = names[Math.max(0, Math.min(127, midi)) % 12];
  return { step, octave: Math.floor(midi / 12) - 1, alter };
}
// The bars picked with Shift+click or Select All, on the staff being edited.
function rangeTarget() {
  if (!currentScore || !selectedRange) return null;
  const part = selectedAddress?.part ?? activePartIndex;
  const staff = selectedAddress?.staff ?? Number($('staff-select')?.value || 0);
  return { part, staff, from: selectedRange[0], to: selectedRange[1] };
}
function transposedPitch(pitch, semitones) {
  const base = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }[pitch.step];
  return pitchFromMidi((pitch.octave + 1) * 12 + base + pitch.alter + semitones);
}
async function transposeSelected(semitones) {
  const range = rangeTarget();
  if (range) {
    const command = { type: 'transpose_staff_region', part_index: range.part, staff_index: range.staff, start_measure: range.from, end_measure: range.to + 1, semitones, target: 'written' };
    await attempt('音高を変更できませんでした', () => applyCommand(command, 'TransposeRange'));
    return;
  }
  if (!currentScore || !selectedAddress) return;
  const address = selectedAddress;
  const item = noteAt(address);
  if (!item || item.is_rest || !item.pitches?.[0]) return;
  const notes = voiceAt(address).map((note, index) => (index === address.note ? { ...note, pitches: note.pitches.map((pitch) => ({ ...pitch, ...transposedPitch(pitch, semitones) })) } : note));
  const command = { type: 'paste_voice', part_index: address.part, staff_index: address.staff, measure_index: address.measure, voice_index: address.voice, notes };
  await attempt('音高を変更できませんでした', () => applyCommand(command, 'TransposeNote'));
}
async function openTransposeDialog() {
  const prompts = {
    en: 'Transpose selected note by semitones (-48 to 48)',
    ja: '選択した音符を半音単位で移調（-48〜48）',
    zh: '按半音移调所选音符（-48 到 48）',
  };
  if (!rangeTarget() && !selectedNoteData()?.pitch) return uiAlert(language === 'ja' ? '移調する音符を選択してください。' : language === 'zh' ? '请选择要移调的音符。' : 'Select a note to transpose.');
  const value = await uiPrompt(prompts[language] || prompts.en, '1');
  if (value === null) return;
  const semitones = Number(value);
  if (!Number.isInteger(semitones) || semitones === 0 || semitones < -48 || semitones > 48)
    return uiAlert(language === 'ja' ? '0以外の-48〜48の整数を入力してください。' : language === 'zh' ? '请输入 -48 到 48 之间且不为 0 的整数。' : 'Enter a non-zero integer from -48 to 48.');
  await transposeSelected(semitones);
}
async function deleteSelected() {
  if (!currentScore) return;
  if (contextTarget?.kind === 'measure-text') {
    const { part, staff, measure, textIndex } = contextTarget;
    await attempt('テキストを削除できませんでした', async () => {
      await applyCommand({ type: 'set_measure_text', part_index: part, staff_index: staff, measure_index: measure, text_index: textIndex, text: null }, 'DeleteMeasureText');
      contextTarget = null;
    });
    return;
  }
  if (contextTarget?.kind === 'measure') {
    const measureCount = currentScore.parts?.[contextTarget.part]?.staves?.[contextTarget.staff]?.measures?.length || 0;
    if (measureCount <= 1) return;
    await attempt('小節を削除できませんでした', async () => {
      await applyCommand({ type: 'delete_measure', measure_index: contextTarget.measure }, 'DeleteMeasure');
      selectedAddress = null;
      selectedRange = null;
      contextTarget = null;
      refreshSelectionActions();
    });
    return;
  }
  const range = rangeTarget();
  if (range) {
    const commands = window.AcordeNoteEntry.clearRange(currentScore, range.part, range.staff, range.from, range.to, window.AcordeScoreEditing.noteBeats, () => crypto.randomUUID());
    await applyCommandsInBatches(commands, 'ClearRange');
    return;
  }
  if (!selectedAddress) return;
  const address = selectedAddress;
  const { part, staff, measure, voice } = address;
  const item = noteAt(address);
  if (!item) return;
  await attempt('削除できませんでした', async () => {
    await applyCommand({ type: 'delete_note', note_id: item.id, part_index: part, staff_index: staff, measure_index: measure, voice }, 'DeleteNote');
    selectedAddress = null;
    refreshSelectionActions();
  });
}
function selectedNoteData() {
  if (!currentScore || !selectedAddress) return null;
  const address = selectedAddress;
  const item = noteAt(address);
  if (!item) return null;
  return {
    pitch: item.is_rest ? null : item.pitches?.[0] || null,
    chord: item.is_rest ? [] : (item.pitches || []).slice(1),
    duration: String(item.duration || 'Quarter').toLowerCase(),
    dot_count: item.dot_count || 0,
    is_rest: Boolean(item.is_rest),
    tuplet: item.tuplet || null,
  };
}
async function copySelected() {
  if (contextTarget?.kind === 'measure-text') {
    const { part, staff, measure, textIndex } = contextTarget;
    const text = currentScore?.parts?.[part]?.staves?.[staff]?.measures?.[measure]?.texts?.[textIndex];
    if (!text) return;
    await window.acorde.clipboardWrite(JSON.stringify({ format: 'acorde-composer-measure-text', version: 1, text }));
    $('score').setAttribute('aria-label', 'Measure text copied');
    return;
  }
  const range = rangeTarget();
  if (range) {
    const bars = window.AcordeNoteEntry.copyRange(currentScore, range.part, range.staff, range.from, range.to);
    await window.acorde.clipboardWrite(JSON.stringify({ format: 'acorde-composer-measures', version: 1, bars }));
    $('score').setAttribute('aria-label', `${bars.length} measures copied`);
    return;
  }
  const note = selectedNoteData();
  if (!note) return;
  await window.acorde.clipboardWrite(JSON.stringify({ format: 'acorde-composer-note', version: 1, note }));
  $('score').setAttribute('aria-label', 'Note copied');
}
async function pasteNote() {
  if (!currentScore) return;
  let payload;
  try {
    payload = JSON.parse(await window.acorde.clipboardRead());
  } catch {
    return;
  }
  if (payload?.version !== 1) return;
  const contextAddress = contextTarget ? { part: contextTarget.part, staff: contextTarget.staff, measure: contextTarget.measure, voice: 0, note: -1 } : null;
  if (payload.format === 'acorde-composer-measure-text' && payload.text && contextAddress) {
    const texts = currentScore.parts?.[contextAddress.part]?.staves?.[contextAddress.staff]?.measures?.[contextAddress.measure]?.texts || [];
    await attempt('テキストを貼り付けできませんでした', () =>
      applyCommand(
        { type: 'set_measure_text', part_index: contextAddress.part, staff_index: contextAddress.staff, measure_index: contextAddress.measure, text_index: texts.length, text: payload.text },
        'PasteMeasureText',
      ),
    );
    return;
  }
  if (payload.format === 'acorde-composer-measures' && Array.isArray(payload.bars)) {
    const at = contextTarget?.kind === 'measure' ? contextTarget : selectedAddress;
    if (!at) return;
    const measure = selectedRange && at === selectedAddress ? selectedRange[0] : at.measure;
    const commands = window.AcordeNoteEntry.pasteRange(currentScore, { part: at.part, staff: at.staff, measure }, payload.bars, () => crypto.randomUUID());
    if (!commands) return uiAlert('拍子が違う小節には貼り付けできません。');
    await applyCommandsInBatches(commands, 'PasteMeasures');
    return;
  }
  if (payload?.format !== 'acorde-composer-note' || !payload.note) return;
  const target = selectedAddress || contextAddress || { part: 0, staff: 0, measure: 0, voice: 0, note: -1 };
  const voice = currentScore.parts?.[target.part]?.staves?.[target.staff]?.measures?.[target.measure]?.voices?.[target.voice];
  if (!voice) return;
  const note = payload.note;
  const value = String(note.duration || 'Quarter').toLowerCase();
  const entry = {
    ...target,
    index: window.AcordeNoteEntry.insertionIndex(voice, target.note),
    pitch: note.is_rest ? null : note.pitch,
    chord: Array.isArray(note.chord) ? note.chord : [],
    duration: engineDuration(value),
    dot_count: Number(note.dot_count) || 0,
    tuplet: note.tuplet || null,
  };
  await writeNote(entry, 'PasteNote');
}
// Writes a copy of the selected bars right after them and selects the copy.
async function repeatSelection() {
  if (!currentScore) return;
  const range = rangeTarget() || (selectedAddress && { part: selectedAddress.part, staff: selectedAddress.staff, from: selectedAddress.measure, to: selectedAddress.measure });
  if (!range) return uiAlert(editingText('selectMeasures'));
  const bars = window.AcordeNoteEntry.copyRange(currentScore, range.part, range.staff, range.from, range.to);
  const commands = window.AcordeNoteEntry.pasteRange(currentScore, { part: range.part, staff: range.staff, measure: range.to + 1 }, bars, () => crypto.randomUUID());
  if (!commands) return uiAlert('拍子が違う小節には貼り付けできません。');
  await applyCommandsInBatches(commands, 'RepeatSelection');
}
async function applyTupletValue(value) {
  if (!currentScore || !selectedAddress || value === '') return;
  const address = selectedAddress;
  const tuplet =
    value === 'clear'
      ? null
      : (() => {
          const [actual_notes, normal_notes] = value.split(':').map(Number);
          return { actual_notes, normal_notes };
        })();
  try {
    await applyCommand({ type: 'set_tuplet', ...noteTarget(address, 'voice_index'), tuplet }, 'SetTuplet');
  } catch (error) {
    uiAlert(`連符を変更できませんでした: ${userFacingError(error)}`);
  } finally {
    $('tuplet-select').value = tuplet && [...$('tuplet-select').options].some((option) => option.value === value) ? value : '';
    syncNoteInputToolbar();
  }
}
// Where typing starts with nothing selected: the first bar without pitches.
function firstBlankAddress() {
  const part = activePartIndex;
  const staff = Number($('staff-select')?.value || 0);
  const voice = activeVoiceIndex;
  const bars = currentScore.parts?.[part]?.staves?.[staff]?.measures || [];
  const measure = bars.findIndex((bar) => !(bar.voices?.[voice] || []).some((item) => item.pitches?.length));
  return measure < 0 ? null : { part, staff, measure, voice, note: -1 };
}
async function enterPitchAtCursor(step) {
  if (!currentScore || (toolMode !== 'note' && toolMode !== 'rest')) return;
  const address = selectedAddress || firstBlankAddress();
  if (!address) return;
  const items = voiceAt(address) || [];
  const isRest = step === null;
  // The octave of the last pitch up to the cursor.
  const previous = items
    .slice(0, address.note + 1)
    .reverse()
    .find((item) => item.pitches?.length);
  const fifths = window.AcordeNoteEntry.contextAt(currentScore, address.part, address.staff, address.measure).fifths;
  const sharps = ['F', 'C', 'G', 'D', 'A', 'E', 'B'];
  const signature = (fifths >= 0 ? sharps : [...sharps].reverse()).slice(0, Math.abs(fifths));
  const pitch = isRest ? null : { step, octave: window.AcordeNoteEntry.nearestOctave(step, previous?.pitches[0]), alter: signature.includes(step) ? Math.sign(fifths) : 0 };
  const index = window.AcordeNoteEntry.insertionIndex(items, address.note);
  await writeNote({ ...address, index, pitch, ...toolbarValue() }, isRest ? 'EnterRest' : `Enter${step}`);
}
async function moveSelectedCrossStaff(direction) {
  if (!currentScore || !selectedAddress) return;
  const address = selectedAddress;
  const { part, staff } = address;
  const staffCount = currentScore.parts?.[part]?.staves?.length || 0;
  const target = staff + direction;
  if (target < 0 || target >= staffCount) return;
  await attempt('Cross-staff could not be changed', () =>
    applyCommand({ type: 'set_cross_staff', ...noteTarget(address), placement: { target_staff: target, target_voice: null } }, direction < 0 ? 'CrossStaffUp' : 'CrossStaffDown'),
  );
}
async function flipSelectedStem() {
  const model = window.AcordeNoteInputToolbar;
  const workspace = window.AcordeMuseScoreWorkspace;
  if (!model || !workspace || !currentScore || !selectedAddress) return;
  const snapshot = workspace.selectionSnapshot(currentScore, selectedAddress);
  if (!snapshot?.selected || snapshot.kind !== 'note') return;
  const address = selectedAddress;
  const { part, staff, measure, voice, note } = address;
  const stem = document.querySelector(`#score [data-acorde-kind="note"][data-note-addr="${part}:${staff}:${measure}:${voice}:${note}"] .acorde-stem`);
  const renderedUp = stem ? Number(stem.getAttribute('y2')) < Number(stem.getAttribute('y1')) : null;
  await applySelectionProperty('stem', model.nextStemDirection({ renderedUp, stem: snapshot.stem }));
}
