// Voices, staves, parts and score settings.
function activeVoiceSlots() {
  return window.AcordeVoiceSelection.slots(currentScore, activePartIndex);
}
function voiceCount() {
  return activeVoiceSlots().length;
}
function sourceVoiceNumber(slot) {
  return window.AcordeVoiceSelection.sourceNumber(currentScore, activePartIndex, slot);
}
function setActiveVoice(slot, allowEmpty = false) {
  activeVoiceIndex = allowEmpty ? window.AcordeVoiceSelection.resolveEditableSlot(currentScore, activePartIndex, slot) : window.AcordeVoiceSelection.resolveSlot(currentScore, activePartIndex, slot);
  const slots = [...new Set([...activeVoiceSlots(), activeVoiceIndex])].sort((left, right) => left - right);
  const ordinal = slots.indexOf(activeVoiceIndex) + 1;
  const source = sourceVoiceNumber(activeVoiceIndex);
  const selector = $('voice-select');
  if (selector) {
    if (![...selector.options].some((option) => Number(option.value) === activeVoiceIndex)) selector.add(new Option(`Voice ${source}`, String(activeVoiceIndex)));
    selector.value = String(activeVoiceIndex);
    selector.title = `Voice ${source} (${ordinal} of ${slots.length}). Use [ / ] to switch.`;
    selector.setAttribute('aria-describedby', 'voice-status');
  }
  const status = $('voice-status');
  if (status) {
    status.setAttribute('role', 'status');
    status.textContent = slots.length > 1 ? `Voice ${source} (${ordinal} / ${slots.length})` : `Voice ${source}`;
  }
  document.querySelectorAll('.voice-button').forEach((button) => {
    const active = Number(button.dataset.voice) === activeVoiceIndex;
    button.classList.toggle('active', active);
    button.setAttribute('aria-pressed', String(active));
  });
  document.documentElement.dataset.activeVoice = String(Math.max(1, Math.min(4, source)));
  const hint = document.querySelector('.score-hint');
  if (hint) hint.dataset.activeVoice = String(source);
}
function stepActiveVoice(direction) {
  setActiveVoice(window.AcordeVoiceSelection.stepSlot(currentScore, activePartIndex, activeVoiceIndex, direction));
}
function refreshVoiceSelector() {
  const selector = $('voice-select');
  if (!selector) return;
  const slots = activeVoiceSlots();
  selector.replaceChildren(
    ...slots.map((slot) => {
      const option = document.createElement('option');
      option.value = String(slot);
      option.textContent = `Voice ${sourceVoiceNumber(slot)}`;
      return option;
    }),
  );
  setActiveVoice(activeVoiceIndex);
}
function refreshStaffSelector() {
  const selector = $('staff-select');
  if (!selector) return;
  const count = Math.max(1, currentScore?.parts?.[activePartIndex]?.staves?.length || 1);
  selector.replaceChildren(
    ...Array.from({ length: count }, (_, index) => {
      const option = document.createElement('option');
      option.value = index;
      option.textContent = `Staff ${index + 1}`;
      return option;
    }),
  );
  selector.value = String(Math.min(Number(selector.value || 0), count - 1));
}
function applyPartView() {
  const button = $('part-view-button');
  $('score')
    .querySelectorAll('[data-acorde-kind="staff-group"]')
    .forEach((group) => {
      group.hidden = partViewOnly && Number(group.dataset.part) !== activePartIndex;
    });
  if (button) {
    button.textContent = partViewOnly ? 'Full Score' : 'Part View';
    button.setAttribute('aria-pressed', String(partViewOnly));
  }
}
function openScoreSettings() {
  if (!currentScore) return;
  const part = currentScore.parts?.[activePartIndex] || {};
  const staffIndex = Number($('staff-select')?.value || 0);
  const staff = part.staves?.[staffIndex] || {};
  $('title-input').value = currentScore.metadata?.title || '';
  $('composer-input').value = currentScore.metadata?.composer || '';
  $('lyricist-input').value = currentScore.metadata?.lyricist || '';
  $('copyright-input').value = currentScore.metadata?.copyright || '';
  $('work-number-input').value = currentScore.metadata?.work_number || '';
  $('movement-title-input').value = currentScore.metadata?.movement_title || '';
  $('tempo-input').value = currentScore.settings?.tempo_bpm || 120;
  $('midi-channel-input').value = Number(part.midi_channel ?? 0) + 1;
  $('midi-program-input').value = Number(part.midi_program ?? 0) + 1;
  $('clef-select').value = staff.clef || 'Treble';
  $('transpose-input').value = Number(staff.transpose_semitones || 0);
  const instrument = $('instrument-key');
  instrument.value = String(Number(staff.transpose_semitones || 0));
  if (!instrument.value) instrument.value = '0';
  $('reduced-motion').checked = Boolean(accessibilityState.reducedMotion);
  $('high-contrast').checked = Boolean(accessibilityState.highContrast);
  $('score-settings').showModal();
}
function installMetadataFields() {
  const tempo = $('tempo-input');
  if (!tempo || $('lyricist-input')) return;
  for (const [id, labelText, maxLength] of [
    ['lyricist-input', 'Lyricist', 120],
    ['copyright-input', 'Copyright', 200],
    ['work-number-input', 'Work number', 80],
    ['movement-title-input', 'Movement title', 120],
  ]) {
    const label = document.createElement('label');
    label.textContent = labelText;
    const input = document.createElement('input');
    input.id = id;
    input.maxLength = maxLength;
    label.append(input);
    tempo.closest('label').before(label);
  }
}
function installActivePartControls() {
  const meta = $('score-meta');
  const selector = document.createElement('select');
  selector.id = 'part-select';
  selector.setAttribute('aria-label', 'Active part');
  const actions = [
    ['add-part-button', '＋ Part'],
    ['delete-part-button', '− Part'],
    ['add-staff-button', '＋ Staff'],
    ['delete-staff-button', '− Staff'],
    ['rename-part-button', 'Rename Part'],
  ].map(([id, label]) => {
    const button = document.createElement('button');
    button.id = id;
    button.className = 'quiet';
    button.type = 'button';
    button.textContent = label;
    return button;
  });
  meta.insertBefore(selector, $('mixer-button'));
  actions.forEach((button) => meta.insertBefore(button, $('mixer-button')));
  const refresh = () => {
    const parts = currentScore?.parts || [];
    activePartIndex = Math.min(activePartIndex, Math.max(0, parts.length - 1));
    selector.replaceChildren(
      ...parts.map((part, index) => {
        const option = document.createElement('option');
        option.value = String(index);
        option.textContent = part.name || `Part ${index + 1}`;
        return option;
      }),
    );
    selector.value = String(activePartIndex);
    selector.disabled = parts.length === 0;
    $('delete-part-button').disabled = parts.length <= 1;
    const staffCount = parts[activePartIndex]?.staves?.length || 0;
    $('delete-staff-button').disabled = staffCount <= 1;
  };
  const execute = async (command, label, message) => {
    try {
      await applyCommand(command, label);
      refresh();
    } catch (error) {
      uiAlert(`${message}: ${userFacingError(error)}`);
    }
  };
  selector.addEventListener('change', () => {
    activePartIndex = Number(selector.value);
    refresh();
    updateScoreHeader();
    refreshStaffSelector();
    applyPartView();
  });
  $('add-part-button').addEventListener('click', () => {
    if (!currentScore) return;
    return execute(
      { type: 'add_part', name: `Piano ${currentScore.parts.length + 1}`, short_name: '', clefs: ['Treble'], midi_channel: Math.min(15, currentScore.parts.length), midi_program: 0 },
      'AddPart',
      'パートを追加できませんでした',
    );
  });
  $('delete-part-button').addEventListener('click', () => {
    if (!currentScore || currentScore.parts.length <= 1) return;
    const target = activePartIndex;
    return execute({ type: 'delete_part', part_index: target }, 'DeletePart', 'パートを削除できませんでした').then(() => {
      activePartIndex = Math.max(0, Math.min(target, (currentScore?.parts?.length || 1) - 1));
      refresh();
    });
  });
  $('add-staff-button').addEventListener('click', () => {
    if (!currentScore) return;
    return execute({ type: 'add_staff', part_index: activePartIndex, clef: 'Treble' }, 'AddStaff', '譜表を追加できませんでした');
  });
  $('delete-staff-button').addEventListener('click', () => {
    const staffCount = currentScore?.parts?.[activePartIndex]?.staves?.length || 0;
    if (staffCount <= 1) return;
    return execute({ type: 'delete_staff', part_index: activePartIndex, staff_index: staffCount - 1 }, 'DeleteStaff', '譜表を削除できませんでした');
  });
  $('rename-part-button').addEventListener('click', async () => {
    const part = currentScore?.parts?.[activePartIndex];
    if (!part) return;
    const name = await uiPrompt('Part name', part.name || `Part ${activePartIndex + 1}`);
    if (name?.trim()) await execute({ type: 'set_part_name', part_index: activePartIndex, name: name.trim(), short_name: '' }, 'SetPartName', 'パート名を変更できませんでした');
  });
  window.addEventListener('score-changed', refresh);
  refresh();
}
function installPresentationControls() {
  const actions = document.querySelector('.top-actions');
  const preset = document.createElement('select');
  preset.id = 'page-preset';
  preset.setAttribute('aria-label', 'Page preset');
  preset.innerHTML = '<option value="a4">A4</option><option value="letter">Letter</option><option value="a3">A3</option><option value="a3">A3</option><option value="compact">Compact (A5)</option>';
  const orientation = document.createElement('select');
  orientation.id = 'page-orientation';
  orientation.setAttribute('aria-label', 'Page orientation');
  orientation.innerHTML = '<option value="portrait">Portrait</option><option value="landscape">Landscape</option>';
  const margin = document.createElement('select');
  margin.id = 'page-margin';
  margin.setAttribute('aria-label', 'Page margin');
  margin.innerHTML = '<option value="standard">Standard margin</option><option value="narrow">Narrow margin</option><option value="wide">Wide margin</option>';
  const svg = document.createElement('button');
  svg.id = 'svg-save-button';
  svg.className = 'quiet';
  svg.textContent = 'Export SVG';
  const pdf = document.createElement('button');
  pdf.id = 'pdf-save-button';
  pdf.className = 'quiet';
  pdf.textContent = 'Export PDF';
  const print = document.createElement('button');
  print.id = 'print-button';
  print.className = 'quiet';
  print.textContent = 'Print';
  actions.insertBefore(preset, $('midi-save-button'));
  actions.insertBefore(orientation, $('midi-save-button'));
  actions.insertBefore(margin, $('midi-save-button'));
  actions.insertBefore(svg, $('midi-save-button'));
  actions.insertBefore(pdf, $('midi-save-button'));
  actions.append(print);
  const exportIds = ['abc-save-button', 'page-preset', 'page-orientation', 'page-margin', 'svg-save-button', 'pdf-save-button', 'midi-save-button', 'print-button'];
  const exportMenu = document.createElement('details');
  exportMenu.id = 'export-menu';
  exportMenu.className = 'export-menu';
  const exportSummary = document.createElement('summary');
  exportSummary.textContent = 'Export';
  exportMenu.append(exportSummary);
  const exportElements = exportIds.map((id) => $(id)).filter(Boolean);
  exportElements.forEach((element) => exportMenu.append(element));
  actions.insertBefore(exportMenu, actions.firstChild);
  const presets = {
    a4: { width: 1200, staffSize: 10, measuresPerSystem: 4 },
    letter: { width: 1200, staffSize: 10, measuresPerSystem: 4 },
    compact: { width: 900, staffSize: 8, measuresPerSystem: 5 },
    a3: { width: 1600, staffSize: 10, measuresPerSystem: 5 },
  };
  const margins = { standard: 0.4, narrow: 0.2, wide: 0.7 };
  const pageNames = { a4: 'A4', letter: 'Letter', compact: 'A5', a3: 'A3' };
  const pageConfig = () => `${pageNames[preset.value]} ${orientation.value}, margin ${margins[margin.value]}in`;
  svg.addEventListener('click', async () => {
    if (!currentScore) return;
    try {
      const output = await window.acorde.renderSvg(currentScore, presets[preset.value].width, presets[preset.value]);
      const saved = await window.acorde.saveScore({ suggestedName: `score-${preset.value}.svg`, content: output });
      if (saved) $('file-name').textContent = saved.split('/').pop();
    } catch (error) {
      uiAlert(`SVGを書き出せませんでした: ${userFacingError(error)}`);
    }
  });
  pdf.addEventListener('click', async () => {
    if (!currentScore) return;
    try {
      showDiagnostics({ format: 'pdf', diagnostics: [{ code: 'print.page-config', severity: 'Info', preserved_value: pageConfig() }] });
      const saved = await window.acorde.savePdf({
        score: currentScore,
        suggestedName: `score-${preset.value}.pdf`,
        pageSize: pageNames[preset.value],
        landscape: orientation.value === 'landscape',
        margin: margins[margin.value],
      });
      if (saved) $('file-name').textContent = saved.split('/').pop();
    } catch (error) {
      uiAlert(`PDFを書き出せませんでした: ${userFacingError(error)}`);
    }
  });
  print.addEventListener('click', () => {
    showDiagnostics({ format: 'print', diagnostics: [{ code: 'print.page-config', severity: 'Info', preserved_value: pageConfig() }] });
    const printStyle = document.getElementById('print-page-config') || document.head.appendChild(Object.assign(document.createElement('style'), { id: 'print-page-config' }));
    printStyle.textContent = `@media print { @page { size: ${pageNames[preset.value]} ${orientation.value}; margin: ${margins[margin.value]}in; } }`;
    window.print();
  });
}
function installPartGroupControl() {
  const button = document.createElement('button');
  button.id = 'part-group-button';
  button.className = 'quiet';
  button.textContent = 'Part group';
  $('score-meta').insertBefore(button, $('mixer-button'));
  button.addEventListener('click', async () => {
    if (!currentScore || currentScore.parts.length < 2) return uiAlert('Part groupには2つ以上のpartが必要です。');
    const first = Number(await uiPrompt(`First part (1-${currentScore.parts.length})`, '1'));
    const last = Number(await uiPrompt(`Last part (${first || 1}-${currentScore.parts.length})`, String(currentScore.parts.length)));
    if (!Number.isInteger(first) || !Number.isInteger(last) || first < 1 || last < first || last > currentScore.parts.length) return;
    const symbol = await uiPrompt('Group symbol: Bracket, Brace, Line', 'Bracket');
    if (symbol === null) return;
    const normalized = symbol.trim().toLowerCase();
    const groupSymbol = normalized === 'brace' ? 'Brace' : normalized === 'line' ? 'Line' : normalized === 'bracket' ? 'Bracket' : null;
    if (!groupSymbol) return uiAlert('Group symbolは Bracket / Brace / Line のいずれかです。');
    try {
      await applyCommand({ type: 'set_part_group', group: { first_part: first - 1, last_part: last - 1, symbol: groupSymbol, barlines_connect: true } }, 'SetPartGroup');
    } catch (error) {
      uiAlert(`パートグループを変更できませんでした: ${userFacingError(error)}`);
    }
  });
}
async function applyScoreSettingsFromButton(event) {
  event.preventDefault();
  accessibilityState.reducedMotion = $('reduced-motion').checked;
  accessibilityState.highContrast = $('high-contrast').checked;
  saveAccessibilityPreferences();
  if (!currentScore) return;
  const bpm = Number($('tempo-input').value);
  const midiChannel = Number($('midi-channel-input').value) - 1;
  const midiProgram = Number($('midi-program-input').value) - 1;
  const semitones = Number($('transpose-input').value);
  const staffIndex = Number($('staff-select')?.value || 0);
  if (
    !Number.isInteger(bpm) ||
    bpm < 1 ||
    bpm > 400 ||
    !Number.isInteger(midiChannel) ||
    midiChannel < 0 ||
    midiChannel > 15 ||
    !Number.isInteger(midiProgram) ||
    midiProgram < 0 ||
    midiProgram > 127 ||
    !Number.isInteger(semitones) ||
    semitones < -48 ||
    semitones > 48
  )
    return;
  try {
    await applyCommand(
      {
        type: 'batch',
        commands: [
          {
            type: 'set_metadata',
            title: $('title-input').value.trim() || null,
            composer: $('composer-input').value.trim() || null,
            lyricist: $('lyricist-input').value.trim() || null,
            copyright: $('copyright-input').value.trim() || null,
            work_number: $('work-number-input').value.trim() || null,
            movement_title: $('movement-title-input').value.trim() || null,
          },
          { type: 'set_tempo', bpm },
          { type: 'set_midi_instrument', part_index: activePartIndex, midi_channel: midiChannel, midi_program: midiProgram },
          { type: 'set_clef', part_index: activePartIndex, staff_index: staffIndex, clef: $('clef-select').value },
          { type: 'set_transpose', part_index: activePartIndex, staff_index: staffIndex, semitones },
        ],
        label: 'UpdateScoreSettings',
      },
      'UpdateScoreSettings',
    );
    $('score-settings').close();
  } catch (error) {
    uiAlert(`スコア設定を変更できませんでした: ${userFacingError(error)}`);
  }
}
// Rewrites the active part for another instrument as one step that Undo takes back.
async function applyInstrument() {
  if (!currentScore) return;
  try {
    const score = await window.acorde.setInstrument(currentScore, activePartIndex, Number($('instrument-key').value));
    $('score-settings').close();
    await replaceScore(score);
  } catch (error) {
    uiAlert(`移調楽器への書き換えに失敗しました: ${userFacingError(error)}`);
  }
}
function installInstrumentApply() {
  $('instrument-apply').addEventListener('click', applyInstrument);
}
