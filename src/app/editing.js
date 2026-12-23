// Commands that change the score: clipboard, transpose, tuplets and history.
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
  await renderAndUpdateCurrentScore();
  history.past.push(command);
  history.future.length = 0;
  scoreCommands.push(command);
  updateHistory();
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
async function transposeSelected(semitones) {
  if (!currentScore || !selectedAddress) return;
  const { part, staff, measure, voice, note } = selectedAddress;
  const item = currentScore.parts?.[part]?.staves?.[staff]?.measures?.[measure]?.voices?.[voice]?.[note];
  if (!item || item.is_rest || !item.pitches?.[0]) return;
  const pitch = item.pitches[0];
  const base = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }[pitch.step];
  const midi = (pitch.octave + 1) * 12 + base + pitch.alter + semitones;
  try {
    await applyCommand({ type: 'add_pitch', part_index: part, staff_index: staff, measure_index: measure, voice, note_index: note, pitch: pitchFromMidi(midi) }, 'TransposeNote');
  } catch (error) {
    uiAlert(`音高を変更できませんでした: ${userFacingError(error)}`);
  }
}
async function openTransposeDialog() {
  const prompts = {
    en: 'Transpose selected note by semitones (-48 to 48)',
    ja: '選択した音符を半音単位で移調（-48〜48）',
    zh: '按半音移调所选音符（-48 到 48）',
  };
  if (!selectedNoteData()?.pitch) return uiAlert(language === 'ja' ? '移調する音符を選択してください。' : language === 'zh' ? '请选择要移调的音符。' : 'Select a note to transpose.');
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
    try {
      await applyCommand({ type: 'set_measure_text', part_index: part, staff_index: staff, measure_index: measure, text_index: textIndex, text: null }, 'DeleteMeasureText');
      contextTarget = null;
    } catch (error) {
      uiAlert(`テキストを削除できませんでした: ${userFacingError(error)}`);
    }
    return;
  }
  if (contextTarget?.kind === 'measure') {
    const measureCount = currentScore.parts?.[contextTarget.part]?.staves?.[contextTarget.staff]?.measures?.length || 0;
    if (measureCount <= 1) return;
    try {
      await applyCommand({ type: 'delete_measure', measure_index: contextTarget.measure }, 'DeleteMeasure');
      selectedAddress = null;
      selectedRange = null;
      contextTarget = null;
      refreshSelectionActions();
    } catch (error) {
      uiAlert(`小節を削除できませんでした: ${userFacingError(error)}`);
    }
    return;
  }
  if (!selectedAddress) return;
  const { part, staff, measure, voice, note } = selectedAddress;
  const item = currentScore.parts?.[part]?.staves?.[staff]?.measures?.[measure]?.voices?.[voice]?.[note];
  if (!item) return;
  try {
    await applyCommand({ type: 'delete_note', note_id: item.id, part_index: part, staff_index: staff, measure_index: measure, voice }, 'DeleteNote');
    selectedAddress = null;
    refreshSelectionActions();
  } catch (error) {
    uiAlert(`削除できませんでした: ${userFacingError(error)}`);
  }
}
function selectedNoteData() {
  if (!currentScore || !selectedAddress) return null;
  const { part, staff, measure, voice, note } = selectedAddress;
  const item = currentScore.parts?.[part]?.staves?.[staff]?.measures?.[measure]?.voices?.[voice]?.[note];
  if (!item) return null;
  return { pitch: item.is_rest ? null : item.pitches?.[0] || null, duration: String(item.duration || 'Quarter').toLowerCase(), dot_count: item.dot_count || 0, is_rest: Boolean(item.is_rest) };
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
    try {
      await applyCommand(
        { type: 'set_measure_text', part_index: contextAddress.part, staff_index: contextAddress.staff, measure_index: contextAddress.measure, text_index: texts.length, text: payload.text },
        'PasteMeasureText',
      );
    } catch (error) {
      uiAlert(`テキストを貼り付けできませんでした: ${userFacingError(error)}`);
    }
    return;
  }
  if (payload?.format !== 'acorde-composer-note' || !payload.note) return;
  const target = selectedAddress || contextAddress || { part: 0, staff: 0, measure: 0, voice: 0, note: -1 };
  const voice = currentScore.parts?.[target.part]?.staves?.[target.staff]?.measures?.[target.measure]?.voices?.[target.voice];
  if (!voice) return;
  const note = payload.note;
  const command = {
    type: 'add_note',
    part_index: target.part,
    staff_index: target.staff,
    measure_index: target.measure,
    voice: target.voice,
    position: Math.min(voice.length, target.note + 1),
    pitch: note.is_rest ? null : note.pitch,
    duration: note.duration,
    dot_count: Number(note.dot_count) || 0,
    is_rest: Boolean(note.is_rest),
  };
  try {
    await applyCommand(command, 'PasteNote');
  } catch (error) {
    uiAlert(`貼り付けできませんでした: ${userFacingError(error)}`);
  }
}
async function applyTupletValue(value) {
  if (!currentScore || !selectedAddress || value === '') return;
  const { part, staff, measure, voice, note } = selectedAddress;
  const tuplet =
    value === 'clear'
      ? null
      : (() => {
          const [actual_notes, normal_notes] = value.split(':').map(Number);
          return { actual_notes, normal_notes };
        })();
  try {
    await applyCommand({ type: 'set_tuplet', part_index: part, staff_index: staff, measure_index: measure, voice_index: voice, note_index: note, tuplet }, 'SetTuplet');
  } catch (error) {
    uiAlert(`連符を変更できませんでした: ${userFacingError(error)}`);
  } finally {
    $('tuplet-select').value = tuplet && [...$('tuplet-select').options].some((option) => option.value === value) ? value : '';
    syncNoteInputToolbar();
  }
}
async function enterPitchAtCursor(step) {
  if (!currentScore || !selectedAddress || (toolMode !== 'note' && toolMode !== 'rest')) return;
  const { part, staff, measure, voice, note } = selectedAddress;
  const items = currentScore.parts?.[part]?.staves?.[staff]?.measures?.[measure]?.voices?.[voice];
  if (!Array.isArray(items)) return;
  const selected = items[note];
  const selectedPitch = selected?.pitches?.[0];
  const isRest = step === null;
  const pitch = isRest ? null : { step, octave: Number(selectedPitch?.octave ?? 4), alter: 0 };
  try {
    await applyCommand(
      {
        type: 'add_note',
        part_index: part,
        staff_index: staff,
        measure_index: measure,
        voice,
        position: Math.min(items.length, note + 1),
        pitch,
        duration: engineDuration($('duration-select').value),
        dot_count: $('dot-toggle').checked ? 1 : 0,
        is_rest: isRest,
      },
      isRest ? 'EnterRest' : `Enter${step}`,
    );
  } catch (error) {
    uiAlert(`Note input failed: ${userFacingError(error)}`);
  }
}
async function moveSelectedCrossStaff(direction) {
  if (!currentScore || !selectedAddress) return;
  const { part, staff, measure, voice, note } = selectedAddress;
  const staffCount = currentScore.parts?.[part]?.staves?.length || 0;
  const target = staff + direction;
  if (target < 0 || target >= staffCount) return;
  try {
    await applyCommand(
      { type: 'set_cross_staff', part_index: part, staff_index: staff, measure_index: measure, voice, note_index: note, placement: { target_staff: target, target_voice: null } },
      direction < 0 ? 'CrossStaffUp' : 'CrossStaffDown',
    );
  } catch (error) {
    uiAlert(`Cross-staff could not be changed: ${userFacingError(error)}`);
  }
}
async function flipSelectedStem() {
  const model = window.AcordeNoteInputToolbar;
  const workspace = window.AcordeMuseScoreWorkspace;
  if (!model || !workspace || !currentScore || !selectedAddress) return;
  const snapshot = workspace.selectionSnapshot(currentScore, selectedAddress);
  if (!snapshot?.selected || snapshot.kind !== 'note') return;
  const { part, staff, measure, voice, note } = selectedAddress;
  const stem = document.querySelector(`#score [data-acorde-kind="note"][data-note-addr="${part}:${staff}:${measure}:${voice}:${note}"] .acorde-stem`);
  const renderedUp = stem ? Number(stem.getAttribute('y2')) < Number(stem.getAttribute('y1')) : null;
  await applySelectionProperty('stem', model.nextStemDirection({ renderedUp, stem: snapshot.stem }));
}
