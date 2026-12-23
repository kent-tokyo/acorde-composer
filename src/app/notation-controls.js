// Notation tools, palettes, note input toolbar and selection properties.
function selectTool(mode) {
  toolMode = mode;
  slurStart = null;
  hairpinStart = null;
  ottavaStart = null;
  pedalStart = null;
  const shortcuts = { 'select-tool': 'Escape', 'note-tool': 'N', 'rest-tool': 'R', 'slur-tool': 'S L', 'tie-tool': 'T', 'hairpin-tool': 'H' };
  ['select-tool', 'note-tool', 'rest-tool', 'slur-tool', 'tie-tool', 'hairpin-tool'].forEach((id) => {
    $(id)?.classList.toggle('active', id === `${mode}-tool`);
    $(id)?.setAttribute('aria-pressed', String(id === `${mode}-tool`));
    if (shortcuts[id]) $(id)?.setAttribute('aria-keyshortcuts', shortcuts[id]);
  });
  $('score').classList.toggle('note-entry-mode', mode !== 'select');
}
function groupAdvancedNotationControls() {
  const first = $('tuplet-select');
  const parent = first?.parentElement;
  if (!first || !parent || parent.querySelector('.advanced-tools')) return;
  const wrapper = document.createElement('details');
  wrapper.className = 'advanced-tools';
  wrapper.setAttribute('aria-label', 'Advanced notation');
  const summary = document.createElement('summary');
  summary.textContent = 'Advanced';
  wrapper.append(summary);
  parent.insertBefore(wrapper, first);
  ['tuplet-select', 'dynamic-select', 'grace-select', 'accidental-select', 'articulation-select'].forEach((id) => wrapper.appendChild($(id)));
}
function installRepeatControls() {
  const start = document.createElement('button');
  start.id = 'repeat-start-button';
  start.className = 'quiet';
  start.textContent = 'Repeat Start';
  const end = document.createElement('button');
  end.id = 'repeat-end-button';
  end.className = 'quiet';
  end.textContent = 'Repeat End';
  $('score-meta').insertBefore(start, $('mixer-button'));
  $('score-meta').insertBefore(end, $('mixer-button'));
  const apply = async (side, barline) => {
    if (!currentScore || !selectedAddress) return;
    const measure = currentScore.parts?.[selectedAddress.part]?.staves?.[selectedAddress.staff]?.measures?.[selectedAddress.measure];
    const current = side === 'left' ? measure?.barline_left : measure?.barline_right;
    const next = current === barline ? 'Normal' : barline;
    try {
      await applyCommand({ type: 'set_barline', measure_index: selectedAddress.measure, side, barline: next }, next === 'Normal' ? 'ClearBarline' : 'SetBarline');
    } catch (error) {
      uiAlert(`反復記号を変更できませんでした: ${userFacingError(error)}`);
    }
  };
  start.addEventListener('click', () => apply('left', 'RepeatStart'));
  end.addEventListener('click', () => apply('right', 'RepeatEnd'));
}
function installNavigationControls() {
  const navigation = document.createElement('button');
  navigation.id = 'navigation-button';
  navigation.className = 'quiet';
  navigation.textContent = 'Navigation';
  const volta = document.createElement('button');
  volta.id = 'volta-button';
  volta.className = 'quiet';
  volta.textContent = 'Volta';
  $('score-meta').insertBefore(navigation, $('mixer-button'));
  $('score-meta').insertBefore(volta, $('mixer-button'));
  navigation.addEventListener('click', async () => {
    if (!currentScore || !selectedAddress) return;
    const measure = selectedAddress.measure;
    const current = currentScore.parts?.[selectedAddress.part]?.staves?.[selectedAddress.staff]?.measures?.[measure]?.navigation || '';
    const value = await uiPrompt('Navigation mark (Segno, Coda, Fine, DaCapo...)', current);
    if (value === null) return;
    const allowed = ['Segno', 'Coda', 'Fine', 'DaCapo', 'DaCapoAlFine', 'DaCapoAlCoda', 'DalSegno', 'DalSegnoAlFine', 'DalSegnoAlCoda', 'ToCoda'];
    if (value.trim() && !allowed.includes(value.trim())) return uiAlert(`Navigation markは ${allowed.join(', ')} のいずれかです。`);
    try {
      await applyCommand({ type: 'set_navigation_mark', measure_index: measure, mark: value.trim() || null }, 'SetNavigationMark');
    } catch (error) {
      uiAlert(`ナビゲーション記号を変更できませんでした: ${userFacingError(error)}`);
    }
  });
  volta.addEventListener('click', async () => {
    if (!currentScore || !selectedAddress) return;
    const measure = selectedAddress.measure;
    const current = currentScore.parts?.[selectedAddress.part]?.staves?.[selectedAddress.staff]?.measures?.[measure]?.volta;
    const value = await uiPrompt('Volta ending number (blank clears, e.g. 1 or 2)', current?.number ? String(current.number) : '');
    if (value === null) return;
    const number = value.trim() ? Number(value) : null;
    if (number !== null && (!Number.isInteger(number) || number < 1 || number > 8)) return uiAlert('Volta numberは1〜8の整数で入力してください。');
    try {
      await applyCommand({ type: 'set_volta', measure_index: measure, volta: number === null ? null : { number, kind: 'begin_end' } }, 'SetVolta');
    } catch (error) {
      uiAlert(`Voltaを変更できませんでした: ${userFacingError(error)}`);
    }
  });
}
function installExpressionControls() {
  const expression = document.createElement('button');
  expression.id = 'expression-button';
  expression.className = 'quiet';
  expression.textContent = 'Expression';
  const cue = document.createElement('button');
  cue.id = 'cue-button';
  cue.className = 'quiet';
  cue.textContent = 'Cue';
  $('score-meta').insertBefore(expression, $('mixer-button'));
  $('score-meta').insertBefore(cue, $('mixer-button'));
  expression.addEventListener('click', async () => {
    if (!currentScore || !selectedAddress) return;
    const measure = selectedAddress.measure;
    const current = currentScore.parts?.[selectedAddress.part]?.staves?.[selectedAddress.staff]?.measures?.[measure]?.expression_text || '';
    const text = await uiPrompt(`Expression for measure ${measure + 1}`, current);
    if (text === null) return;
    try {
      await applyCommand({ type: 'set_expression_text', measure_index: measure, text: text.trim() || null }, 'SetExpressionText');
    } catch (error) {
      uiAlert(`表現記号を変更できませんでした: ${userFacingError(error)}`);
    }
  });
  cue.addEventListener('click', async () => {
    if (!currentScore || !selectedAddress) return;
    const { part, staff, measure, voice, note } = selectedAddress;
    const item = currentScore.parts?.[part]?.staves?.[staff]?.measures?.[measure]?.voices?.[voice]?.[note];
    if (!item) return;
    try {
      await applyCommand({ type: 'set_cue', part_index: part, staff_index: staff, measure_index: measure, voice, note_index: note, is_cue: !item.is_cue }, 'SetCue');
    } catch (error) {
      uiAlert(`キュー音符を変更できませんでした: ${userFacingError(error)}`);
    }
  });
}
async function openTextStyleEditor(initialStyle = null) {
  if (!currentScore || !selectedAddress) return;
  const style = initialStyle || (await uiPrompt('Text style: Expression, Technique, RehearsalMark, or Generic', 'Expression'));
  if (style === null) return;
  const normalized = style.trim().toLowerCase();
  const styleName =
    normalized === 'expression'
      ? 'Expression'
      : normalized === 'technique'
        ? 'Technique'
        : normalized === 'rehearsalmark' || normalized === 'rehearsal mark'
          ? 'RehearsalMark'
          : normalized === 'generic'
            ? 'Generic'
            : null;
  if (!styleName) return uiAlert('Text styleは Expression / Technique / RehearsalMark / Generic のいずれかです。');
  const { part, staff, measure, voice, note } = selectedAddress;
  const measureData = currentScore.parts?.[part]?.staves?.[staff]?.measures?.[measure];
  const genericIndex = styleName === 'Generic' ? (measureData?.texts || []).findIndex((item) => item?.style === 'Generic') : -1;
  const current =
    styleName === 'Technique'
      ? measureData?.voices?.[voice]?.[note]?.technique_text || ''
      : styleName === 'RehearsalMark'
        ? measureData?.rehearsal_mark || ''
        : styleName === 'Generic'
          ? genericIndex >= 0
            ? measureData.texts[genericIndex]?.text || ''
            : ''
          : measureData?.expression_text || '';
  const text = await uiPrompt(`${styleName} text (blank clears)`, current);
  if (text === null) return;
  try {
    const command =
      styleName === 'Technique'
        ? { type: 'set_technique_text', part_index: part, staff_index: staff, measure_index: measure, voice, note_index: note, text: text.trim() || null }
        : styleName === 'RehearsalMark'
          ? { type: 'set_rehearsal_mark', measure_index: measure, text: text.trim() || null }
          : styleName === 'Generic'
            ? {
                type: 'set_measure_text',
                part_index: part,
                staff_index: staff,
                measure_index: measure,
                text_index: genericIndex >= 0 ? genericIndex : (measureData?.texts || []).length,
                text: text.trim() ? { style: 'Generic', text: text.trim() } : null,
              }
            : { type: 'set_expression_text', measure_index: measure, text: text.trim() || null };
    await applyCommand(command, `SetTextStyle:${styleName}`);
  } catch (error) {
    uiAlert(`Text styleを変更できませんでした: ${userFacingError(error)}`);
  }
}
function installTextStyleEditor() {
  const button = document.createElement('button');
  button.id = 'text-style-button';
  button.className = 'quiet';
  button.textContent = 'Text style';
  $('score-meta').insertBefore(button, $('mixer-button'));
  button.addEventListener('click', () => openTextStyleEditor());
}
function installNoteAppearanceControls() {
  const head = document.createElement('button');
  head.id = 'note-head-button';
  head.className = 'quiet';
  head.textContent = 'Notehead';
  const fingering = document.createElement('button');
  fingering.id = 'fingering-button';
  fingering.className = 'quiet';
  fingering.textContent = 'Fingering';
  $('score-meta').insertBefore(head, $('mixer-button'));
  $('score-meta').insertBefore(fingering, $('mixer-button'));
  head.addEventListener('click', async () => {
    if (!currentScore || !selectedAddress) return;
    const { part, staff, measure, voice, note } = selectedAddress;
    const value = await uiPrompt('Notehead: Normal, Diamond, X, Triangle', 'Normal');
    if (value === null) return;
    const normalized = value.trim().toLowerCase();
    const noteHead = normalized === 'diamond' ? 'Diamond' : normalized === 'x' ? 'X' : normalized === 'triangle' ? 'Triangle' : normalized === 'normal' ? 'Normal' : null;
    if (!noteHead) return uiAlert('Noteheadは Normal / Diamond / X / Triangle のいずれかです。');
    try {
      await applyCommand({ type: 'set_note_head', part_index: part, staff_index: staff, measure_index: measure, voice, note_index: note, note_head: noteHead }, 'SetNoteHead');
    } catch (error) {
      uiAlert(`符頭を変更できませんでした: ${userFacingError(error)}`);
    }
  });
  fingering.addEventListener('click', async () => {
    if (!currentScore || !selectedAddress) return;
    const { part, staff, measure, voice, note } = selectedAddress;
    const item = currentScore.parts?.[part]?.staves?.[staff]?.measures?.[measure]?.voices?.[voice]?.[note];
    const value = await uiPrompt('Fingering: blank clears, 0-5', item?.fingering == null ? '' : String(item.fingering));
    if (value === null) return;
    const fingeringValue = value.trim() ? Number(value) : null;
    if (fingeringValue !== null && (!Number.isInteger(fingeringValue) || fingeringValue < 0 || fingeringValue > 5)) return uiAlert('Fingeringは0〜5の整数です。');
    try {
      await applyCommand({ type: 'set_fingering', part_index: part, staff_index: staff, measure_index: measure, voice, note_index: note, fingering: fingeringValue }, 'SetFingering');
    } catch (error) {
      uiAlert(`運指を変更できませんでした: ${userFacingError(error)}`);
    }
  });
}
function installGuitarControls() {
  const stringButton = document.createElement('button');
  stringButton.id = 'string-number-button';
  stringButton.className = 'quiet';
  stringButton.textContent = 'String';
  const techniqueButton = document.createElement('button');
  techniqueButton.id = 'technique-button';
  techniqueButton.className = 'quiet';
  techniqueButton.textContent = 'Technique';
  $('score-meta').insertBefore(stringButton, $('mixer-button'));
  $('score-meta').insertBefore(techniqueButton, $('mixer-button'));
  stringButton.addEventListener('click', async () => {
    if (!currentScore || !selectedAddress) return;
    const { part, staff, measure, voice, note } = selectedAddress;
    const item = currentScore.parts?.[part]?.staves?.[staff]?.measures?.[measure]?.voices?.[voice]?.[note];
    const value = await uiPrompt('String number: blank clears, 1-12', item?.string_number == null ? '' : String(item.string_number));
    if (value === null) return;
    const stringNumber = value.trim() ? Number(value) : null;
    if (stringNumber !== null && (!Number.isInteger(stringNumber) || stringNumber < 1 || stringNumber > 12)) return uiAlert('String numberは1〜12の整数です。');
    try {
      await applyCommand({ type: 'set_string_number', part_index: part, staff_index: staff, measure_index: measure, voice, note_index: note, string_number: stringNumber }, 'SetStringNumber');
    } catch (error) {
      uiAlert(`弦番号を変更できませんでした: ${userFacingError(error)}`);
    }
  });
  techniqueButton.addEventListener('click', async () => {
    if (!currentScore || !selectedAddress) return;
    const { part, staff, measure, voice, note } = selectedAddress;
    const value = await uiPrompt('Technique: Bend, Slide, HammerOn, PullOff (blank clears)', '');
    if (value === null) return;
    const normalized = value.trim().toLowerCase();
    const technique = normalized ? { bend: 'Bend', slide: 'Slide', hammeron: 'HammerOn', 'hammer-on': 'HammerOn', pulloff: 'PullOff', 'pull-off': 'PullOff' }[normalized] || null : null;
    if (value.trim() && !technique) return uiAlert('Techniqueは Bend / Slide / HammerOn / PullOff のいずれかです。');
    try {
      await applyCommand({ type: 'set_guitar_technique', part_index: part, staff_index: staff, measure_index: measure, voice, note_index: note, technique }, 'SetGuitarTechnique');
    } catch (error) {
      uiAlert(`奏法を変更できませんでした: ${userFacingError(error)}`);
    }
  });
}
function installOrnamentControls() {
  const arpeggio = document.createElement('button');
  arpeggio.id = 'arpeggio-button';
  arpeggio.className = 'quiet';
  arpeggio.textContent = 'Arpeggio';
  const trill = document.createElement('button');
  trill.id = 'trill-button';
  trill.className = 'quiet';
  trill.textContent = 'Trill line';
  $('score-meta').insertBefore(arpeggio, $('mixer-button'));
  $('score-meta').insertBefore(trill, $('mixer-button'));
  arpeggio.addEventListener('click', async () => {
    if (!currentScore || !selectedAddress) return;
    const { part, staff, measure, voice, note } = selectedAddress;
    const value = await uiPrompt('Arpeggio: up, down, or blank to clear', 'up');
    if (value === null) return;
    const direction = value.trim() ? (value.trim().toLowerCase() === 'up' ? true : value.trim().toLowerCase() === 'down' ? false : undefined) : null;
    if (direction === undefined) return uiAlert('Arpeggioは up / down のいずれかです。');
    try {
      await applyCommand({ type: 'set_arpeggio', part_index: part, staff_index: staff, measure_index: measure, voice_index: voice, note_index: note, direction }, 'SetArpeggio');
    } catch (error) {
      uiAlert(`アルペジオを変更できませんでした: ${userFacingError(error)}`);
    }
  });
  let start = null;
  trill.addEventListener('click', () => {
    start = selectedAddress;
    if (start) uiAlert('Trill line: 終了音符をクリックしてください。');
  });
  window.addEventListener('score-note-click', async (event) => {
    if (!start || !event.detail || !currentScore) return;
    const end = event.detail;
    try {
      await applyCommand({ type: 'toggle_trill_line', start, end }, 'ToggleTrillLine');
    } catch (error) {
      uiAlert(`トリルラインを変更できませんでした: ${userFacingError(error)}`);
    } finally {
      start = null;
    }
  });
}
function installAdvancedNotationControls() {
  const glissando = document.createElement('button');
  glissando.id = 'glissando-button';
  glissando.className = 'quiet';
  glissando.textContent = 'Glissando';
  const crossStaff = document.createElement('button');
  crossStaff.id = 'cross-staff-button';
  crossStaff.className = 'quiet';
  crossStaff.textContent = 'Cross-staff';
  $('score-meta').insertBefore(glissando, $('mixer-button'));
  $('score-meta').insertBefore(crossStaff, $('mixer-button'));
  let start = null;
  glissando.addEventListener('click', () => {
    if (!selectedAddress) return;
    start = selectedAddress;
    uiAlert('Glissando: 終了音符をクリックしてください。');
  });
  window.addEventListener('score-note-click', async (event) => {
    if (!start || !event.detail || !currentScore) return;
    const end = event.detail;
    if (start.part !== end.part || start.staff !== end.staff || start.measure !== end.measure || start.voice !== end.voice || start.note >= end.note) {
      start = end;
      return;
    }
    try {
      await applyCommand(
        {
          type: 'batch',
          label: 'SetGlissando',
          commands: [
            { type: 'set_glissando', part_index: start.part, staff_index: start.staff, measure_index: start.measure, voice: start.voice, note_index: start.note, start: true, end: false },
            { type: 'set_glissando', part_index: end.part, staff_index: end.staff, measure_index: end.measure, voice: end.voice, note_index: end.note, start: false, end: true },
          ],
        },
        'SetGlissando',
      );
    } catch (error) {
      uiAlert(`グリッサンドを変更できませんでした: ${userFacingError(error)}`);
    } finally {
      start = null;
    }
  });
  crossStaff.addEventListener('click', async () => {
    if (!currentScore || !selectedAddress) return;
    const staffCount = currentScore.parts?.[selectedAddress.part]?.staves?.length || 1;
    if (staffCount < 2) return uiAlert('Cross-staffには2つ以上の譜表が必要です。');
    const current =
      currentScore.parts[selectedAddress.part].staves[selectedAddress.staff].measures[selectedAddress.measure].voices[selectedAddress.voice][selectedAddress.note]?.cross_staff?.target_staff;
    const value = await uiPrompt(`Cross-staff target (1-${staffCount}, blank clears)`, current == null ? '' : String(current + 1));
    if (value === null) return;
    const target = value.trim() ? Number(value) - 1 : null;
    if (target !== null && (!Number.isInteger(target) || target < 0 || target >= staffCount || target === selectedAddress.staff))
      return uiAlert('Cross-staff targetは別の譜表番号を指定してください。');
    try {
      await applyCommand(
        {
          type: 'set_cross_staff',
          part_index: selectedAddress.part,
          staff_index: selectedAddress.staff,
          measure_index: selectedAddress.measure,
          voice: selectedAddress.voice,
          note_index: selectedAddress.note,
          placement: target === null ? null : { target_staff: target, target_voice: null },
        },
        'SetCrossStaff',
      );
    } catch (error) {
      uiAlert(`Cross-staffを変更できませんでした: ${userFacingError(error)}`);
    }
  });
}
function installTechniqueTextControl() {
  const button = document.createElement('button');
  button.id = 'technique-text-button';
  button.className = 'quiet';
  button.textContent = 'Technique text';
  $('score-meta').insertBefore(button, $('mixer-button'));
  button.addEventListener('click', async () => {
    if (!currentScore || !selectedAddress) return;
    const { part, staff, measure, voice, note } = selectedAddress;
    const item = currentScore.parts?.[part]?.staves?.[staff]?.measures?.[measure]?.voices?.[voice]?.[note];
    const value = await uiPrompt('Technique text (pizz., arco, con sord.; blank clears)', item?.technique_text || '');
    if (value === null) return;
    try {
      await applyCommand({ type: 'set_technique_text', part_index: part, staff_index: staff, measure_index: measure, voice, note_index: note, text: value.trim() || null }, 'SetTechniqueText');
    } catch (error) {
      uiAlert(`奏法テキストを変更できませんでした: ${userFacingError(error)}`);
    }
  });
}
function installOttavaControl() {
  const button = document.createElement('button');
  button.id = 'ottava-button';
  button.className = 'quiet';
  button.textContent = 'Ottava';
  const kind = document.createElement('select');
  kind.id = 'ottava-kind';
  kind.setAttribute('aria-label', 'Ottava type');
  kind.innerHTML = '<option value="Va8">8va</option><option value="Vb8">8vb</option><option value="Ma15">15ma</option><option value="Mb15">15mb</option><option value="clear">Clear ottava</option>';
  $('score-meta').insertBefore(kind, $('mixer-button'));
  $('score-meta').insertBefore(button, $('mixer-button'));
  button.addEventListener('click', () => {
    if (!currentScore) return;
    selectTool('ottava');
    button.classList.add('active');
  });
}
function installStemControl() {
  const button = document.createElement('button');
  button.id = 'stem-button';
  button.className = 'quiet';
  button.textContent = 'Stem';
  $('score-meta').insertBefore(button, $('mixer-button'));
  button.addEventListener('click', async () => {
    if (!currentScore || !selectedAddress) return;
    const { part, staff, measure, voice, note } = selectedAddress;
    const item = currentScore.parts?.[part]?.staves?.[staff]?.measures?.[measure]?.voices?.[voice]?.[note];
    const value = await uiPrompt('Stem direction: auto, up, or down', item?.stem_up === true ? 'up' : item?.stem_up === false ? 'down' : 'auto');
    if (value === null) return;
    const stemUp = value.trim().toLowerCase() === 'auto' ? null : value.trim().toLowerCase() === 'up' ? true : value.trim().toLowerCase() === 'down' ? false : undefined;
    if (stemUp === undefined) return uiAlert('Stem directionは auto / up / down のいずれかです。');
    try {
      await applyCommand({ type: 'set_stem', part_index: part, staff_index: staff, measure_index: measure, voice_index: voice, note_index: note, stem_up: stemUp }, 'SetStem');
    } catch (error) {
      uiAlert(`stem方向を変更できませんでした: ${userFacingError(error)}`);
    }
  });
}
function installPedalControl() {
  const button = document.createElement('button');
  button.id = 'pedal-button';
  button.className = 'quiet';
  button.textContent = 'Pedal';
  $('score-meta').insertBefore(button, $('mixer-button'));
  button.addEventListener('click', () => {
    if (!currentScore) return;
    selectTool('pedal');
    button.classList.add('active');
  });
}
function installLayoutControls() {
  const multiRest = document.createElement('button');
  multiRest.id = 'multi-rest-button';
  multiRest.className = 'quiet';
  multiRest.textContent = 'Multi-rest';
  const pageBreak = document.createElement('button');
  pageBreak.id = 'page-break-button';
  pageBreak.className = 'quiet';
  pageBreak.textContent = 'Page break';
  const systemBreak = document.createElement('button');
  systemBreak.id = 'system-break-button';
  systemBreak.className = 'quiet';
  systemBreak.textContent = 'System break';
  $('score-meta').insertBefore(multiRest, $('mixer-button'));
  $('score-meta').insertBefore(pageBreak, $('mixer-button'));
  $('score-meta').insertBefore(systemBreak, $('mixer-button'));
  const measureAtSelection = () => selectedAddress?.measure;
  multiRest.addEventListener('click', async () => {
    const measure = measureAtSelection();
    if (!currentScore || measure === undefined) return;
    const current = currentScore.parts?.[0]?.staves?.[0]?.measures?.[measure]?.multi_rest_count;
    const value = await uiPrompt('Multi-rest count (blank clears, 2-99)', current ? String(current) : '');
    if (value === null) return;
    const count = value.trim() ? Number(value) : null;
    if (count !== null && (!Number.isInteger(count) || count < 2 || count > 99)) return uiAlert('Multi-rest countは2〜99の整数です。');
    try {
      await applyCommand({ type: 'set_multi_rest', measure_index: measure, count }, 'SetMultiRest');
    } catch (error) {
      uiAlert(`マルチレストを変更できませんでした: ${userFacingError(error)}`);
    }
  });
  const toggleBreak = (type, button) => async () => {
    const measure = measureAtSelection();
    if (!currentScore || measure === undefined) return;
    const current = currentScore.parts?.[0]?.staves?.[0]?.measures?.[measure]?.[type];
    try {
      await applyCommand({ type: type === 'page_break' ? 'set_page_break' : 'set_system_break', measure_index: measure, value: !current }, type === 'page_break' ? 'SetPageBreak' : 'SetSystemBreak');
      button.classList.toggle('active', !current);
    } catch (error) {
      uiAlert(`レイアウト区切りを変更できませんでした: ${userFacingError(error)}`);
    }
  };
  pageBreak.addEventListener('click', toggleBreak('page_break', pageBreak));
  systemBreak.addEventListener('click', toggleBreak('system_break', systemBreak));
}
function installMidiInputControl() {
  const button = document.createElement('button');
  button.id = 'midi-input-button';
  button.className = 'quiet';
  button.textContent = 'MIDI input';
  const selector = document.createElement('select');
  selector.id = 'midi-input-select';
  selector.setAttribute('aria-label', 'MIDI input device');
  const status = document.createElement('span');
  status.id = 'midi-input-status';
  status.className = 'muted';
  status.textContent = 'MIDI off';
  $('score-meta').insertBefore(selector, $('mixer-button'));
  $('score-meta').insertBefore(button, $('mixer-button'));
  $('score-meta').insertBefore(status, $('mixer-button'));
  selector.addEventListener('change', () => {
    mixerState.midiInputId = selector.value;
    saveMixer();
    if (!midiAccess || !midiInput) return;
    const next = [...midiAccess.inputs.values()].find((input) => input.id === selector.value);
    if (!next) return;
    midiInput.onmidimessage = null;
    midiInput = next;
    midiInput.onmidimessage = handleMessage;
    button.textContent = 'Disconnect MIDI';
    status.textContent = `MIDI: ${next.name || 'connected'}`;
  });
  let midiAccess = null;
  const refreshInputs = () => {
    if (!midiAccess) return;
    const previous = selector.value;
    const inputs = [...midiAccess.inputs.values()];
    selector.replaceChildren(
      ...inputs.map((input) => {
        const option = document.createElement('option');
        option.value = input.id;
        option.textContent = input.name || `MIDI input ${input.id}`;
        return option;
      }),
    );
    const preferred = mixerState.midiInputId;
    if (inputs.some((input) => input.id === preferred)) selector.value = preferred;
    else if (inputs.some((input) => input.id === previous)) selector.value = previous;
    selector.disabled = inputs.length === 0;
  };
  const handleMessage = async ({ data }) => {
    const [command, midi, velocity] = data || [];
    if ((command & 0xf0) !== 0x90 || !velocity || !currentScore) return;
    const part = currentScore.parts?.[activePartIndex];
    const staffIndex = Number($('staff-select')?.value || 0);
    const staff = part?.staves?.[staffIndex];
    const measureIndex = selectedAddress?.part === activePartIndex && selectedAddress?.staff === staffIndex ? selectedAddress.measure : 0;
    const voiceIndex = selectedAddress?.part === activePartIndex && selectedAddress?.staff === staffIndex ? selectedAddress.voice : activeVoiceIndex;
    const voice = staff?.measures?.[measureIndex]?.voices?.[voiceIndex];
    if (!voice) return;
    const position =
      selectedAddress?.part === activePartIndex && selectedAddress?.staff === staffIndex && selectedAddress.measure === measureIndex && selectedAddress.voice === voiceIndex
        ? selectedAddress.note
        : voice.length;
    try {
      await applyCommand(
        {
          type: 'add_note',
          part_index: activePartIndex,
          staff_index: staffIndex,
          measure_index: measureIndex,
          voice: voiceIndex,
          position,
          pitch: pitchFromMidi(midi),
          duration: 'quarter',
          dot_count: 0,
          is_rest: false,
        },
        'MidiInputNote',
      );
    } catch (error) {
      status.textContent = `MIDI error: ${userFacingError(error)}`;
    }
  };
  const handleStateChange = ({ port }) => {
    refreshInputs();
    if (port === midiInput && port.state === 'disconnected') {
      midiInput = null;
      button.textContent = 'MIDI input';
      status.textContent = 'MIDI disconnected';
    }
  };
  button.addEventListener('click', async () => {
    if (midiInput) {
      midiInput.onmidimessage = null;
      midiInput = null;
      button.textContent = 'MIDI input';
      status.textContent = 'MIDI off';
      return;
    }
    if (!navigator.requestMIDIAccess) {
      status.textContent = 'Web MIDI unavailable';
      return;
    }
    try {
      midiAccess = await navigator.requestMIDIAccess();
      midiAccess.onstatechange = handleStateChange;
      refreshInputs();
      const input = [...midiAccess.inputs.values()].find((candidate) => candidate.id === selector.value) || [...midiAccess.inputs.values()][0];
      if (!input) {
        status.textContent = 'No MIDI input';
        return;
      }
      selector.value = input.id;
      mixerState.midiInputId = input.id;
      saveMixer();
      midiInput = input;
      midiInput.onmidimessage = handleMessage;
      button.textContent = 'Disconnect MIDI';
      status.textContent = `MIDI: ${input.name || 'connected'}`;
    } catch (error) {
      status.textContent = `MIDI denied: ${userFacingError(error)}`;
    }
  });
}
function groupScoreMetaControls() {
  const meta = $('score-meta');
  if (!meta || meta.querySelector('.meta-groups')) return;
  const groups = {
    Score: ['time-select', 'key-select', 'add-measure-button', 'delete-measure-button'],
    Notation: [
      'lyric-button',
      'chord-button',
      'rehearsal-button',
      'measure-tempo-button',
      'repeat-start-button',
      'repeat-end-button',
      'navigation-button',
      'volta-button',
      'expression-button',
      'text-style-button',
      'cue-button',
      'note-head-button',
      'fingering-button',
      'string-number-button',
      'technique-button',
      'arpeggio-button',
      'trill-button',
      'glissando-button',
      'cross-staff-button',
      'technique-text-button',
      'ottava-kind',
      'ottava-button',
      'stem-button',
    ],
    Parts: [
      'part-select',
      'staff-select',
      'part-view-button',
      'add-part-button',
      'delete-part-button',
      'add-staff-button',
      'delete-staff-button',
      'rename-part-button',
      'export-part-button',
      'export-part-midi-button',
      'part-group-button',
    ],
    Layout: ['multi-rest-button', 'page-break-button', 'system-break-button'],
    Playback: ['pedal-button', 'midi-input-select', 'midi-input-button', 'midi-input-status'],
  };
  const grouped = new Set(Object.values(groups).flat());
  const container = document.createElement('div');
  container.className = 'meta-groups';
  Object.entries(groups).forEach(([label, ids]) => {
    const elements = ids.map((id) => $(id)).filter(Boolean);
    if (!elements.length) return;
    const details = document.createElement('details');
    details.className = `meta-group meta-group-${label.toLowerCase()}`;
    if (label === 'Score') details.open = true;
    const summary = document.createElement('summary');
    summary.textContent = label;
    details.append(summary, ...elements);
    container.append(details);
  });
  const extra = [...meta.children].filter((element) => !grouped.has(element.id) && !['project-title', 'project-summary', 'tempo-display', 'settings-button'].includes(element.id));
  if (extra.length) {
    const details = document.createElement('details');
    details.className = 'meta-group meta-group-more';
    const summary = document.createElement('summary');
    summary.textContent = 'More';
    details.append(summary, ...extra);
    container.append(details);
  }
  const settings = $('settings-button');
  meta.append(container);
  if (settings) meta.append(settings);
}
function activatePaletteItem(item) {
  if (item.command) return dispatchApplicationMenuCommand(item.command);
  const target = $(item.target);
  if (!target || target.disabled) return;
  if (item.target === 'clef-select') {
    if (!currentScore) return;
    return applyCommand({ type: 'set_clef', part_index: activePartIndex, staff_index: Number($('staff-select')?.value || 0), clef: item.value }, 'SetClef').catch((error) =>
      uiAlert(`Clef could not be changed: ${userFacingError(error)}`),
    );
  }
  if ('value' in item && 'value' in target) {
    target.value = item.value;
    target.dispatchEvent(new Event('change', { bubbles: true }));
    return;
  }
  target.click();
}
function refreshSelectionProperties() {
  const workspace = window.AcordeMuseScoreWorkspace;
  const snapshot = workspace?.selectionSnapshot(currentScore, selectedAddress) || { selected: false };
  const summary = $('selection-properties-summary');
  if (summary) summary.textContent = snapshot.selected ? snapshot.label : LANGUAGE_COPY[language]?.propertyHelp || 'Select a note or rest to edit its properties.';
  const status = $('selection-status');
  if (status) status.textContent = selectedRange ? `Measures ${selectedRange[0] + 1}–${selectedRange[1] + 1}` : snapshot.selected ? snapshot.label : 'No selection';
  const editor = $('selection-properties-editor');
  if (!editor) return;
  editor.querySelectorAll('input, select, button').forEach((control) => {
    control.disabled = !snapshot.selected;
  });
  if (!snapshot.selected) return;
  $('property-duration').value = snapshot.duration;
  $('property-dot').checked = snapshot.dotted;
  $('property-dynamic').value = snapshot.dynamic;
  $('property-stem').value = snapshot.stem;
  $('property-fingering').value = snapshot.fingering;
  $('property-string-number').value = snapshot.stringNumber;
}
async function applySelectionProperty(property, value) {
  const workspace = window.AcordeMuseScoreWorkspace;
  const snapshot = workspace?.selectionSnapshot(currentScore, selectedAddress);
  if (!snapshot?.selected) return;
  if (property === 'fingering' && value !== '' && (!Number.isInteger(Number(value)) || Number(value) < 0 || Number(value) > 5)) return uiAlert('Fingering must be an integer from 0 to 5.');
  if (property === 'string-number' && value !== '' && (!Number.isInteger(Number(value)) || Number(value) < 1 || Number(value) > 12)) return uiAlert('String number must be an integer from 1 to 12.');
  const normalized = property === 'duration' ? engineDuration(value) : property === 'dot' ? Boolean(value) : value;
  const command = workspace.propertyCommand(property, normalized, selectedAddress, { ...snapshot, duration: engineDuration(snapshot.duration) });
  if (!command) return;
  try {
    await applyCommand(command, `Properties:${property}`);
  } catch (error) {
    uiAlert(`Property could not be changed: ${userFacingError(error)}`);
  }
}
function installSelectionAwareProperties(panel) {
  panel.className = 'sidebar-panel sidebar-properties hidden';
  panel.innerHTML =
    '<div class="sidebar-panel-heading"><strong>Properties</strong><span>F8</span></div><p id="selection-properties-summary" class="sidebar-help">Select a note or rest to edit its properties.</p><section id="selection-properties-editor" class="property-section"><h2>Selection</h2><label>Duration<select id="property-duration"><option value="sixtyfourth">64th</option><option value="thirtysecond">32nd</option><option value="sixteenth">16th</option><option value="eighth">Eighth</option><option value="quarter">Quarter</option><option value="half">Half</option><option value="whole">Whole</option></select></label><label class="check-row"><input id="property-dot" type="checkbox" /> Dotted</label><label>Dynamic<select id="property-dynamic"><option value="">None</option><option value="P">p</option><option value="Mp">mp</option><option value="Mf">mf</option><option value="F">f</option><option value="Sfz">sfz</option></select></label><label>Stem<select id="property-stem"><option value="auto">Auto</option><option value="up">Up</option><option value="down">Down</option></select></label><label>Fingering<input id="property-fingering" type="number" min="0" max="5" /></label><label>String number<input id="property-string-number" type="number" min="1" max="12" /></label></section><section class="property-section property-score"><h2>Score</h2><div id="property-score-controls"></div><button id="property-score-settings" class="quiet">Score properties…</button><button id="property-page-settings" class="quiet">Page settings…</button><button id="property-text-style" class="quiet">Text style…</button><button id="property-history" class="quiet">Edit history</button></section>';
  const bindings = { 'property-duration': 'duration', 'property-dynamic': 'dynamic', 'property-stem': 'stem', 'property-fingering': 'fingering', 'property-string-number': 'string-number' };
  Object.entries(bindings).forEach(([id, property]) => $(id).addEventListener('change', () => applySelectionProperty(property, $(id).value)));
  $('property-dot').addEventListener('change', () => applySelectionProperty('dot', $('property-dot').checked));
  [
    ['property-score-settings', 'settings-button'],
    ['property-page-settings', 'page-layout-apply'],
    ['property-text-style', 'text-style-button'],
    ['property-history', 'history-button'],
  ].forEach(([source, target]) => $(source)?.addEventListener('click', () => (target === 'page-layout-apply' ? openPageSettings() : $(target)?.click())));
  refreshSelectionProperties();
}
function buildNoteInputButtons() {
  const model = window.AcordeNoteInputToolbar;
  const groups = { duration: [], accidentals: [], articulations: [], rhythm: [] };
  if (!model) return groups;
  const make = (definition, html, onClick, extraClass = '') => {
    const button = document.createElement('button');
    button.type = 'button';
    button.id = definition.id;
    button.className = `tool ni-button ${extraClass}`.trim();
    button.innerHTML = html;
    button.dataset.sourceLabel = definition.label;
    button.addEventListener('click', onClick);
    return button;
  };
  const cluster = (id, label, children) => {
    const element = document.createElement('div');
    element.id = id;
    element.className = 'ni-cluster';
    element.setAttribute('role', 'group');
    element.dataset.sourceLabel = label;
    element.append(...children);
    return element;
  };
  const durations = model.DURATIONS.map((definition) => {
    const button = make(definition, model.durationIcon(definition), () => dispatchApplicationMenuCommand(definition.command), 'duration-button');
    button.dataset.duration = definition.value;
    return button;
  });
  groups.duration.push(
    cluster('duration-buttons', 'Durations', durations),
    make(model.DOT, model.icon('dot'), () => dispatchApplicationMenuCommand(model.DOT.command), 'dot-button'),
  );
  groups.rhythm.push(
    make(model.TUPLET, model.icon('triplet'), () => {
      const source = $('tuplet-select');
      if (!selectedAddress) {
        if (source) source.value = source.value === model.TUPLET.value ? '' : model.TUPLET.value;
        syncNoteInputToolbar();
        return;
      }
      if (source?.value === model.TUPLET.value) applyTupletValue('clear');
      else dispatchApplicationMenuCommand(model.TUPLET.command);
    }),
  );
  const accidentals = model.ACCIDENTALS.map((definition) => make(definition, model.icon(definition.icon), () => dispatchApplicationMenuCommand(definition.command), 'accidental-button'));
  const articulations = model.ARTICULATIONS.map((definition) =>
    make(
      definition,
      model.icon(definition.icon),
      () => {
        const select = $('articulation-select');
        if (!select) return;
        select.value = definition.value;
        select.dispatchEvent(new Event('change', { bubbles: true }));
      },
      'articulation-button',
    ),
  );
  groups.accidentals.push(cluster('accidental-buttons', 'Accidentals', accidentals));
  groups.articulations.push(cluster('articulation-buttons', 'Articulations', articulations));
  groups.rhythm.push(make(model.FLIP, model.icon('flip'), () => dispatchApplicationMenuCommand(model.FLIP.command)));
  ['duration-select', 'dot-toggle', 'tuplet-select'].forEach((id) => $(id)?.addEventListener('change', syncNoteInputToolbar));
  return groups;
}
function relabelNoteInputToolbar() {
  const model = window.AcordeNoteInputToolbar;
  if (!model) return;
  const registry = window.AcordeCommandRegistry;
  const mac = /Mac/i.test(navigator.platform || '');
  const binding = (definition) => (definition.command && registry?.shortcutsForCommand(definition.command, shortcutOverrides)?.[0]) || null;
  const apply = (button, definition, name) => {
    const shortcut = binding(definition);
    button.title = model.tooltip({ label: name }, 'en', mac, shortcut ? registry.shortcutLabel(shortcut, mac ? 'darwin' : 'default') : '');
    const aria = model.ariaKeyShortcut(shortcut, mac);
    if (aria) button.setAttribute('aria-keyshortcuts', aria);
    else button.removeAttribute('aria-keyshortcuts');
  };
  [...model.DURATIONS, model.DOT, ...model.ACCIDENTALS, model.TUPLET, model.FLIP, ...model.ARTICULATIONS].forEach((definition) => {
    const button = $(definition.id);
    if (!button) return;
    const name = model.label(definition.label, language);
    button.setAttribute('aria-label', name);
    apply(button, definition, name);
  });
  document.querySelectorAll('.ni-cluster').forEach((element) => element.setAttribute('aria-label', model.label(element.dataset.sourceLabel, language)));
  const copy = LANGUAGE_COPY[language] || LANGUAGE_COPY.en;
  model.TOOLS.forEach((definition) => {
    const button = $(definition.id);
    if (!button) return;
    const name = copy[definition.copyKey] || LANGUAGE_COPY.en[definition.copyKey] || definition.copyKey;
    const hiddenName = document.createElement('span');
    hiddenName.className = 'visually-hidden';
    hiddenName.textContent = name;
    button.innerHTML = model.icon(definition.icon);
    button.append(hiddenName);
    button.classList.add('ni-button', 'ni-tool');
    apply(button, definition, name);
  });
  document.querySelectorAll('#toolbar-config-list input').forEach((input) => {
    const text = input.nextSibling;
    if (text?.nodeType === Node.TEXT_NODE) text.textContent = ` ${model.label(model.TOOLBAR_LABELS[input.value] || input.value, language)}`;
  });
}
function syncNoteInputToolbar() {
  const model = window.AcordeNoteInputToolbar;
  if (!model) return;
  const state = model.pressedState({ duration: $('duration-select')?.value, dotted: $('dot-toggle')?.checked, tuplet: $('tuplet-select')?.value });
  const press = (element, on) => {
    if (!element) return;
    element.classList.toggle('active', on);
    element.setAttribute('aria-pressed', String(on));
  };
  document.querySelectorAll('.duration-button').forEach((button) => press(button, button.dataset.duration === state.duration));
  press($('dot-button'), state.dot);
  press($('tuplet-button'), state.triplet);
}
