// Toolbar buttons for notation that needs a prompt or a second click.
// Buttons added to the score toolbar sit before the Mixer button, in the order they are added.
function insertMetaControl(element) {
  $('score-meta').insertBefore(element, $('mixer-button'));
}
function addMetaButton(id, label) {
  const button = document.createElement('button');
  button.id = id;
  button.className = 'quiet';
  button.textContent = label;
  insertMetaControl(button);
  return button;
}
function installRepeatControls() {
  const start = addMetaButton('repeat-start-button', 'Repeat Start');
  const end = addMetaButton('repeat-end-button', 'Repeat End');
  const apply = async (side, barline) => {
    if (!currentScore || !selectedAddress) return;
    const measure = currentScore.parts?.[selectedAddress.part]?.staves?.[selectedAddress.staff]?.measures?.[selectedAddress.measure];
    const current = side === 'left' ? measure?.barline_left : measure?.barline_right;
    const next = current === barline ? 'Normal' : barline;
    await attempt('反復記号を変更できませんでした', () =>
      applyCommand({ type: 'set_barline', measure_index: selectedAddress.measure, side, barline: next }, next === 'Normal' ? 'ClearBarline' : 'SetBarline'),
    );
  };
  start.addEventListener('click', () => apply('left', 'RepeatStart'));
  end.addEventListener('click', () => apply('right', 'RepeatEnd'));
}
function installNavigationControls() {
  const navigation = addMetaButton('navigation-button', 'Navigation');
  const volta = addMetaButton('volta-button', 'Volta');
  navigation.addEventListener('click', async () => {
    if (!currentScore || !selectedAddress) return;
    const measure = selectedAddress.measure;
    const current = currentScore.parts?.[selectedAddress.part]?.staves?.[selectedAddress.staff]?.measures?.[measure]?.navigation || '';
    const value = await uiPrompt('Navigation mark (Segno, Coda, Fine, DaCapo...)', current);
    if (value === null) return;
    const allowed = ['Segno', 'Coda', 'Fine', 'DaCapo', 'DaCapoAlFine', 'DaCapoAlCoda', 'DalSegno', 'DalSegnoAlFine', 'DalSegnoAlCoda', 'ToCoda'];
    if (value.trim() && !allowed.includes(value.trim())) return uiAlert(`Navigation markは ${allowed.join(', ')} のいずれかです。`);
    await attempt('ナビゲーション記号を変更できませんでした', () => applyCommand({ type: 'set_navigation_mark', measure_index: measure, mark: value.trim() || null }, 'SetNavigationMark'));
  });
  volta.addEventListener('click', async () => {
    if (!currentScore || !selectedAddress) return;
    const measure = selectedAddress.measure;
    const current = currentScore.parts?.[selectedAddress.part]?.staves?.[selectedAddress.staff]?.measures?.[measure]?.volta;
    const value = await uiPrompt('Volta ending number (blank clears, e.g. 1 or 2)', current?.number ? String(current.number) : '');
    if (value === null) return;
    const number = value.trim() ? Number(value) : null;
    if (number !== null && (!Number.isInteger(number) || number < 1 || number > 8)) return uiAlert('Volta numberは1〜8の整数で入力してください。');
    await attempt('Voltaを変更できませんでした', () => applyCommand({ type: 'set_volta', measure_index: measure, volta: number === null ? null : { number, kind: 'begin_end' } }, 'SetVolta'));
  });
}
function installExpressionControls() {
  const expression = addMetaButton('expression-button', 'Expression');
  const cue = addMetaButton('cue-button', 'Cue');
  expression.addEventListener('click', async () => {
    if (!currentScore || !selectedAddress) return;
    const measure = selectedAddress.measure;
    const current = currentScore.parts?.[selectedAddress.part]?.staves?.[selectedAddress.staff]?.measures?.[measure]?.expression_text || '';
    const text = await uiPrompt(`Expression for measure ${measure + 1}`, current);
    if (text === null) return;
    await attempt('表現記号を変更できませんでした', () => applyCommand({ type: 'set_expression_text', measure_index: measure, text: text.trim() || null }, 'SetExpressionText'));
  });
  cue.addEventListener('click', async () => {
    if (!currentScore || !selectedAddress) return;
    const address = selectedAddress;
    const item = noteAt(address);
    if (!item) return;
    await attempt('キュー音符を変更できませんでした', () => applyCommand({ type: 'set_cue', ...noteTarget(address), is_cue: !item.is_cue }, 'SetCue'));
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
  const address = selectedAddress;
  const { part, staff, measure, voice, note } = address;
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
  await attempt('Text styleを変更できませんでした', async () => {
    const command =
      styleName === 'Technique'
        ? { type: 'set_technique_text', ...noteTarget(address), text: text.trim() || null }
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
  });
}
function installTextStyleEditor() {
  const button = addMetaButton('text-style-button', 'Text style');
  button.addEventListener('click', () => openTextStyleEditor());
}
function installNoteAppearanceControls() {
  const head = addMetaButton('note-head-button', 'Notehead');
  const fingering = addMetaButton('fingering-button', 'Fingering');
  head.addEventListener('click', async () => {
    if (!currentScore || !selectedAddress) return;
    const address = selectedAddress;
    const value = await uiPrompt('Notehead: Normal, Diamond, X, Triangle', 'Normal');
    if (value === null) return;
    const normalized = value.trim().toLowerCase();
    const noteHead = normalized === 'diamond' ? 'Diamond' : normalized === 'x' ? 'X' : normalized === 'triangle' ? 'Triangle' : normalized === 'normal' ? 'Normal' : null;
    if (!noteHead) return uiAlert('Noteheadは Normal / Diamond / X / Triangle のいずれかです。');
    await attempt('符頭を変更できませんでした', () => applyCommand({ type: 'set_note_head', ...noteTarget(address), note_head: noteHead }, 'SetNoteHead'));
  });
  fingering.addEventListener('click', async () => {
    if (!currentScore || !selectedAddress) return;
    const address = selectedAddress;
    const item = noteAt(address);
    const value = await uiPrompt('Fingering: blank clears, 0-5', item?.fingering == null ? '' : String(item.fingering));
    if (value === null) return;
    const fingeringValue = value.trim() ? Number(value) : null;
    if (fingeringValue !== null && (!Number.isInteger(fingeringValue) || fingeringValue < 0 || fingeringValue > 5)) return uiAlert('Fingeringは0〜5の整数です。');
    await attempt('運指を変更できませんでした', () => applyCommand({ type: 'set_fingering', ...noteTarget(address), fingering: fingeringValue }, 'SetFingering'));
  });
}
function installGuitarControls() {
  const stringButton = addMetaButton('string-number-button', 'String');
  const techniqueButton = addMetaButton('technique-button', 'Technique');
  stringButton.addEventListener('click', async () => {
    if (!currentScore || !selectedAddress) return;
    const address = selectedAddress;
    const item = noteAt(address);
    const value = await uiPrompt('String number: blank clears, 1-12', item?.string_number == null ? '' : String(item.string_number));
    if (value === null) return;
    const stringNumber = value.trim() ? Number(value) : null;
    if (stringNumber !== null && (!Number.isInteger(stringNumber) || stringNumber < 1 || stringNumber > 12)) return uiAlert('String numberは1〜12の整数です。');
    await attempt('弦番号を変更できませんでした', () => applyCommand({ type: 'set_string_number', ...noteTarget(address), string_number: stringNumber }, 'SetStringNumber'));
  });
  techniqueButton.addEventListener('click', async () => {
    if (!currentScore || !selectedAddress) return;
    const address = selectedAddress;
    const value = await uiPrompt('Technique: Bend, Slide, HammerOn, PullOff (blank clears)', '');
    if (value === null) return;
    const normalized = value.trim().toLowerCase();
    const technique = normalized ? { bend: 'Bend', slide: 'Slide', hammeron: 'HammerOn', 'hammer-on': 'HammerOn', pulloff: 'PullOff', 'pull-off': 'PullOff' }[normalized] || null : null;
    if (value.trim() && !technique) return uiAlert('Techniqueは Bend / Slide / HammerOn / PullOff のいずれかです。');
    await attempt('奏法を変更できませんでした', () => applyCommand({ type: 'set_guitar_technique', ...noteTarget(address), technique }, 'SetGuitarTechnique'));
  });
}
function installOrnamentControls() {
  const arpeggio = addMetaButton('arpeggio-button', 'Arpeggio');
  const trill = addMetaButton('trill-button', 'Trill line');
  arpeggio.addEventListener('click', async () => {
    if (!currentScore || !selectedAddress) return;
    const address = selectedAddress;
    const value = await uiPrompt('Arpeggio: up, down, or blank to clear', 'up');
    if (value === null) return;
    const direction = value.trim() ? (value.trim().toLowerCase() === 'up' ? true : value.trim().toLowerCase() === 'down' ? false : undefined) : null;
    if (direction === undefined) return uiAlert('Arpeggioは up / down のいずれかです。');
    await attempt('アルペジオを変更できませんでした', () => applyCommand({ type: 'set_arpeggio', ...noteTarget(address, 'voice_index'), direction }, 'SetArpeggio'));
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
  const glissando = addMetaButton('glissando-button', 'Glissando');
  const crossStaff = addMetaButton('cross-staff-button', 'Cross-staff');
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
            { type: 'set_glissando', ...noteTarget(start), start: true, end: false },
            { type: 'set_glissando', ...noteTarget(end), start: false, end: true },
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
    await attempt('Cross-staffを変更できませんでした', () =>
      applyCommand(
        {
          type: 'set_cross_staff',
          ...noteTarget(selectedAddress),
          placement: target === null ? null : { target_staff: target, target_voice: null },
        },
        'SetCrossStaff',
      ),
    );
  });
}
function installTechniqueTextControl() {
  const button = addMetaButton('technique-text-button', 'Technique text');
  button.addEventListener('click', async () => {
    if (!currentScore || !selectedAddress) return;
    const address = selectedAddress;
    const item = noteAt(address);
    const value = await uiPrompt('Technique text (pizz., arco, con sord.; blank clears)', item?.technique_text || '');
    if (value === null) return;
    await attempt('奏法テキストを変更できませんでした', () => applyCommand({ type: 'set_technique_text', ...noteTarget(address), text: value.trim() || null }, 'SetTechniqueText'));
  });
}
function installOttavaControl() {
  const kind = document.createElement('select');
  kind.id = 'ottava-kind';
  kind.setAttribute('aria-label', 'Ottava type');
  kind.innerHTML = '<option value="Va8">8va</option><option value="Vb8">8vb</option><option value="Ma15">15ma</option><option value="Mb15">15mb</option><option value="clear">Clear ottava</option>';
  insertMetaControl(kind);
  const button = addMetaButton('ottava-button', 'Ottava');
  button.addEventListener('click', () => {
    if (!currentScore) return;
    selectTool('ottava');
    button.classList.add('active');
  });
}
function installStemControl() {
  const button = addMetaButton('stem-button', 'Stem');
  button.addEventListener('click', async () => {
    if (!currentScore || !selectedAddress) return;
    const address = selectedAddress;
    const item = noteAt(address);
    const value = await uiPrompt('Stem direction: auto, up, or down', item?.stem_up === true ? 'up' : item?.stem_up === false ? 'down' : 'auto');
    if (value === null) return;
    const stemUp = value.trim().toLowerCase() === 'auto' ? null : value.trim().toLowerCase() === 'up' ? true : value.trim().toLowerCase() === 'down' ? false : undefined;
    if (stemUp === undefined) return uiAlert('Stem directionは auto / up / down のいずれかです。');
    await attempt('stem方向を変更できませんでした', () => applyCommand({ type: 'set_stem', ...noteTarget(address, 'voice_index'), stem_up: stemUp }, 'SetStem'));
  });
}
function installPedalControl() {
  const button = addMetaButton('pedal-button', 'Pedal');
  button.addEventListener('click', () => {
    if (!currentScore) return;
    selectTool('pedal');
    button.classList.add('active');
  });
}
function installLayoutControls() {
  const multiRest = addMetaButton('multi-rest-button', 'Multi-rest');
  const pageBreak = addMetaButton('page-break-button', 'Page break');
  const systemBreak = addMetaButton('system-break-button', 'System break');
  const measureAtSelection = () => selectedAddress?.measure;
  multiRest.addEventListener('click', async () => {
    const measure = measureAtSelection();
    if (!currentScore || measure === undefined) return;
    const current = currentScore.parts?.[0]?.staves?.[0]?.measures?.[measure]?.multi_rest_count;
    const value = await uiPrompt('Multi-rest count (blank clears, 2-99)', current ? String(current) : '');
    if (value === null) return;
    const count = value.trim() ? Number(value) : null;
    if (count !== null && (!Number.isInteger(count) || count < 2 || count > 99)) return uiAlert('Multi-rest countは2〜99の整数です。');
    await attempt('マルチレストを変更できませんでした', () => applyCommand({ type: 'set_multi_rest', measure_index: measure, count }, 'SetMultiRest'));
  });
  const toggleBreak = (type, button) => async () => {
    const measure = measureAtSelection();
    if (!currentScore || measure === undefined) return;
    const current = currentScore.parts?.[0]?.staves?.[0]?.measures?.[measure]?.[type];
    await attempt('レイアウト区切りを変更できませんでした', async () => {
      await applyCommand({ type: type === 'page_break' ? 'set_page_break' : 'set_system_break', measure_index: measure, value: !current }, type === 'page_break' ? 'SetPageBreak' : 'SetSystemBreak');
      button.classList.toggle('active', !current);
    });
  };
  pageBreak.addEventListener('click', toggleBreak('page_break', pageBreak));
  systemBreak.addEventListener('click', toggleBreak('system_break', systemBreak));
}
