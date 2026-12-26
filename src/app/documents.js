// Saving, drafts, opening and exporting documents.
function updateSaveStatus(state) {
  const status = $('save-status');
  const dot = document.querySelector('.status-dot');
  if (!status) return;
  const labels = { saved: 'Saved', unsaved: 'Unsaved changes', saving: 'Saving…', error: 'Save failed', 'draft-error': 'Autosave failed' };
  const label = labels[state] || labels.saved;
  status.textContent = label;
  status.setAttribute('aria-label', `Document save status: ${label}`);
  status.className = `muted save-status ${state}`;
  dot?.classList.toggle('unsaved', state === 'unsaved' || state === 'saving');
  dot?.classList.toggle('error', state === 'error');
}
function persistAutosave() {
  autosaveTimer = null;
  if (!currentScore || !dirty) return Promise.resolve(false);
  return draftStore.save({ name: $('file-name')?.textContent?.trim() || 'score', score: currentScore }).then(
    () => true,
    () => {
      updateSaveStatus('draft-error');
      return false;
    },
  );
}
function markDirty() {
  editRevision += 1;
  dirty = true;
  document.title = '• Acorde Composer';
  updateSaveStatus('unsaved');
  refreshSelectionActions();
  clearTimeout(autosaveTimer);
  autosaveTimer = setTimeout(persistAutosave, 150);
}
function clearDirty() {
  dirty = false;
  document.title = 'Acorde Composer';
  updateSaveStatus('saved');
  clearTimeout(autosaveTimer);
  autosaveTimer = null;
  draftStore.clear().catch(() => {});
  removeStoredValue(LEGACY_AUTOSAVE_KEY);
}
async function saveCurrentDocument(saveAs = false) {
  if (!currentScore) return uiAlert('先に楽譜を開いてください。');
  await openedLossCheck;
  if (openedLosses.length) {
    if (!(await uiConfirm(`この楽譜には、保存すると失われる記譜があります: ${openedLosses.map((item) => item.loss_reason).join('、')}。元のファイルは残し、別のファイルとして保存しますか？`)))
      return null;
    saveAs = true;
  }
  updateSaveStatus('saving');
  try {
    const revision = editRevision;
    const documentId = currentDocumentId;
    const report = await window.acorde.serializeMusicxmlReport(currentScore);
    showDiagnostics(report);
    const visibleName = $('file-name')?.textContent?.trim() || 'score';
    const suggestedName = `${visibleName.replace(/\.[^.]+$/, '') || 'score'}.musicxml`;
    const saved = await window.acorde.saveDocument({ suggestedName, content: report.output, saveAs, documentId });
    // Another score may have been opened while this one was being written.
    if (!saved || documentId !== currentDocumentId) {
      updateSaveStatus(dirty ? 'unsaved' : 'saved');
      return null;
    }
    $('file-name').textContent = saved.split(/[\\/]/).pop();
    openedLosses = [];
    if (revision === editRevision) clearDirty();
    else {
      // The file does not have the edits made since; keep them as unsaved.
      updateSaveStatus('unsaved');
      persistAutosave();
    }
    return saved;
  } catch (error) {
    updateSaveStatus('error');
    uiAlert(`MusicXMLを保存できませんでした: ${userFacingError(error)}`);
    return null;
  }
}
function installPartExport() {
  const button = document.createElement('button');
  button.id = 'export-part-button';
  button.className = 'quiet';
  button.textContent = 'Export Part';
  $('score-meta').insertBefore(button, $('mixer-button'));
  button.addEventListener('click', async () => {
    if (!currentScore) return;
    await attempt('パートを書き出せませんでした', async () => {
      const part = await window.acorde.extractPart(currentScore, activePartIndex);
      const report = await window.acorde.serializeMusicxmlReport(part);
      showDiagnostics(report);
      const saved = await window.acorde.saveScore({ suggestedName: `${part.parts[0]?.name || 'part'}.musicxml`, content: report.output });
      if (saved) $('file-name').textContent = saved.split('/').pop();
    });
  });
}
function installPartMidiExport() {
  const button = document.createElement('button');
  button.id = 'export-part-midi-button';
  button.className = 'quiet';
  button.textContent = 'Part MIDI';
  $('score-meta').insertBefore(button, $('mixer-button'));
  button.addEventListener('click', async () => {
    if (!currentScore) return;
    await attempt('パートMIDIを書き出せませんでした', async () => {
      const part = await window.acorde.extractPart(currentScore, activePartIndex);
      const report = await window.acorde.serializeMidiReport(part);
      showDiagnostics(report);
      const saved = await window.acorde.saveMidi({ suggestedName: `${part.parts[0]?.name || 'part'}.mid`, data: report.output });
      if (saved) $('file-name').textContent = saved.split('/').pop();
    });
  });
}
function installAbcExport() {
  const button = document.createElement('button');
  button.id = 'abc-save-button';
  button.className = 'quiet';
  button.textContent = 'Export ABC';
  const actions = document.querySelector('.top-actions');
  actions.insertBefore(button, $('midi-save-button'));
  button.addEventListener('click', async () => {
    if (!currentScore) return;
    await attempt('ABCを書き出せませんでした', async () => {
      const report = addComposerAbcExportWarnings(await window.acorde.serializeAbcReport(currentScore), currentScore);
      showDiagnostics(report);
      const saved = await window.acorde.saveScore({ suggestedName: 'morning-sketch.abc', content: report.output });
      if (saved) $('file-name').textContent = saved.split(/[\\/]/).pop();
    });
  });
}
async function offerRecovery() {
  const legacy = storedJson(LEGACY_AUTOSAVE_KEY);
  recoverableDrafts = await draftStore.list().catch(() => []);
  if (legacy?.score) recoverableDrafts.push({ session: null, name: 'score', savedAt: legacy.savedAt, score: legacy.score });
  if (!recoverableDrafts.length || currentScore) return;
  $('recovery-version').replaceChildren(...recoverableDrafts.map((draft, index) => new Option(`${draft.name} — ${new Date(draft.savedAt).toLocaleString()}`, String(index))));
  $('recovery').classList.remove('hidden');
  $('first-use-guide').classList.add('hidden');
}
function revealQuickStartAfterRecovery() {
  if (storedValue('acorde-composer.quick-start-dismissed') !== '1') $('first-use-guide')?.classList.remove('hidden');
}
function applyOpenedScoreResult(result) {
  resetArrangement();
  openedLosses = [];
  currentDocumentId = result.documentId;
  currentScore = result.score;
  selectedAddress = null;
  selectedRange = null;
  resetHistory();
  updateScoreHeader();
  $('file-name').textContent = result.filePath.split(/[\\/]/).pop();
  showDiagnostics(result.report);
  commitRenderedScore(result.svg);
  clearDirty();
  const check = result.lossCheck?.then(({ report, losses }) => {
    // Another score may have been opened or created meanwhile.
    if (openedLossCheck !== check) return;
    openedLosses = losses;
    showDiagnostics(report);
  });
  openedLossCheck = check || null;
}
async function openRecentScoreAt(index, confirmDiscard = true) {
  if (!Number.isInteger(index) || index < 0) return;
  if (confirmDiscard && dirty && !(await uiConfirm('Discard unsaved changes and open a recent score?'))) return;
  await attempt('最近使った楽譜を開けませんでした', async () => {
    applyOpenedScoreResult(await window.acorde.openRecentScore(index));
  });
}
function fileIoText(key) {
  return window.AcordeFileIo?.label(key, language) || key;
}
function currentDocumentStem() {
  return window.AcordeFileIo?.safeFileStem($('file-name')?.textContent || '') || 'score';
}
async function saveDocumentCopy() {
  if (!currentScore) return uiAlert('先に楽譜を開いてください。');
  await attempt('コピーを保存できませんでした', async () => {
    const report = await window.acorde.serializeMusicxmlReport(currentScore);
    showDiagnostics(report);
    await window.acorde.saveDocument({ suggestedName: `${currentDocumentStem()} copy.musicxml`, content: report.output, copy: true });
  });
}
function installExportDialog() {
  const model = window.AcordeFileIo;
  if (!model || $('export-dialog')) return;
  const dialog = document.createElement('dialog');
  dialog.id = 'export-dialog';
  dialog.className = 'export-dialog';
  dialog.innerHTML =
    '<form method="dialog" class="export-form"><h2 data-fileio-label="Export">Export</h2><div class="export-layout"><fieldset class="export-targets"><legend data-fileio-label="What to export">What to export</legend><div id="export-target-list" class="export-target-list"></div></fieldset><fieldset class="export-options"><legend data-fileio-label="Export as">Export as</legend><select id="export-format" aria-label="Export format"></select><p id="export-format-description" class="muted"></p><div id="export-page-options" class="export-page-options"><p class="export-subheading" data-fileio-label="Page settings">Page settings</p></div><p id="export-note" class="muted export-note" data-fileio-label="Parts can be exported in every score format except ABC.">Parts can be exported in every score format except ABC.</p></fieldset></div><div class="dialog-actions"><button type="button" id="export-cancel" class="quiet" data-fileio-label="Cancel">Cancel</button><button type="button" id="export-confirm" class="primary" data-fileio-label="Export…">Export…</button></div></form>';
  document.body.append(dialog);
  const format = dialog.querySelector('#export-format');
  ['Graphics', 'Score', 'Sound'].forEach((group) => {
    const optgroup = document.createElement('optgroup');
    optgroup.dataset.fileioGroup = group;
    optgroup.label = group;
    model.EXPORT_FORMATS.filter((item) => item.group === group).forEach((item) => optgroup.append(new Option(item.label, item.id)));
    format.append(optgroup);
  });
  const pageOptions = dialog.querySelector('#export-page-options');
  ['page-preset', 'page-orientation', 'page-margin'].forEach((id) => {
    const control = $(id);
    if (control) pageOptions.append(control);
  });
  format.addEventListener('change', syncExportDialog);
  dialog.querySelector('#export-cancel').addEventListener('click', () => dialog.close());
  dialog.querySelector('#export-confirm').addEventListener('click', async () => {
    const selected = dialog.querySelector('#export-target-list input:checked')?.value || 'score';
    const formatId = format.value;
    dialog.close();
    await runExport(formatId, model.parseExportTarget(selected));
  });
  relabelFileIo();
}
function renderExportTargets() {
  const model = window.AcordeFileIo;
  const host = $('export-target-list');
  if (!model || !host) return;
  const previous = host.querySelector('input:checked')?.value || 'score';
  host.replaceChildren(
    ...model.exportTargets(currentScore).map((target) => {
      const row = document.createElement('label');
      row.className = 'export-target';
      const input = document.createElement('input');
      input.type = 'radio';
      input.name = 'export-target';
      input.value = target.value;
      input.checked = target.value === previous;
      input.addEventListener('change', syncExportDialog);
      const text = document.createElement('span');
      text.textContent = target.partIndex === null ? fileIoText(target.label) : target.label;
      text.dataset.partIndex = target.partIndex === null ? '' : String(target.partIndex);
      row.append(input, text);
      return row;
    }),
  );
  if (!host.querySelector('input:checked')) host.querySelector('input')?.click();
}
function syncExportDialog() {
  const model = window.AcordeFileIo;
  const dialog = $('export-dialog');
  if (!model || !dialog) return;
  const format = model.exportFormat(dialog.querySelector('#export-format').value);
  dialog.querySelector('#export-format-description').textContent = fileIoText(format.description);
  dialog.querySelector('#export-page-options').classList.toggle('hidden', !format.pageOptions);
  const partInputs = [...dialog.querySelectorAll('#export-target-list input')].filter((input) => input.value !== 'score');
  partInputs.forEach((input) => {
    input.disabled = !format.parts;
    if (!format.parts && input.checked) dialog.querySelector('#export-target-list input[value="score"]').checked = true;
  });
  dialog.querySelector('#export-note').classList.toggle('hidden', format.parts || partInputs.length === 0);
}
function openExportDialog(formatId = null) {
  if (!currentScore) return uiAlert('先に楽譜を開いてください。');
  installExportDialog();
  const dialog = $('export-dialog');
  if (!dialog) return;
  if (formatId) dialog.querySelector('#export-format').value = window.AcordeFileIo.exportFormat(formatId).id;
  renderExportTargets();
  syncExportDialog();
  relabelFileIo();
  if (!dialog.open) dialog.showModal();
  dialog.querySelector('#export-format')?.focus();
}
// The score formats that can be written for the whole score or for one part.
async function writtenScore(formatId, score) {
  if (formatId === 'musicxml' || formatId === 'mxl') {
    const report = await window.acorde.serializeMusicxmlReport(score);
    return { report, extension: formatId, data: formatId === 'mxl' ? await window.AcordeZip.mxl(report.output) : report.output };
  }
  const write = { midi: 'serializeMidiReport', mscz: 'serializeMsczReport', mei: 'serializeMeiReport' }[formatId];
  const report = await window.acorde[write](score);
  return { report, extension: formatId === 'midi' ? 'mid' : formatId, data: report.output };
}
async function saveWrittenScore(formatId, score, stem) {
  const { report, extension, data } = await writtenScore(formatId, score);
  showDiagnostics(report);
  const suggestedName = `${stem}.${extension}`;
  if (formatId === 'musicxml') await window.acorde.saveScore({ suggestedName, content: data });
  else if (formatId === 'midi') await window.acorde.saveMidi({ suggestedName, data });
  else await window.acorde.saveExport({ suggestedName, data, extension, description: window.AcordeFileIo.exportFormat(formatId).label });
}
// One PNG per print page; several pages go in one ZIP.
async function exportPng() {
  const sizes = { a4: 'A4', letter: 'Letter', a3: 'A3', compact: 'A5' };
  const margins = { standard: 0.4, narrow: 0.2, wide: 0.7 };
  const pages = await window.acorde.renderCurrentPages({
    pageSize: sizes[$('page-preset')?.value] || 'A4',
    landscape: $('page-orientation')?.value === 'landscape',
    margin: margins[$('page-margin')?.value] || 0.4,
  });
  const images = [];
  for (const page of pages) images.push(await window.AcordePng.fromSvg(page));
  const stem = currentDocumentStem();
  if (images.length === 1) return window.acorde.saveExport({ suggestedName: `${stem}.png`, data: images[0], extension: 'png', description: 'PNG' });
  const files = images.map((data, index) => ({ name: `${stem} ${index + 1}.png`, data }));
  return window.acorde.saveExport({ suggestedName: `${stem} - pages.zip`, data: window.AcordeZip.zip(files), extension: 'zip', description: 'ZIP' });
}
async function runExport(formatId, partIndex = null) {
  const model = window.AcordeFileIo;
  if (!model || !currentScore) return;
  const format = model.exportFormat(formatId);
  try {
    if (partIndex === null) {
      if (format.id === 'png') return await exportPng();
      if (format.id === 'wav') return await exportWav();
      if (format.parts) return await saveWrittenScore(format.id, currentScore, currentDocumentStem());
      $({ pdf: 'pdf-save-button', svg: 'svg-save-button', abc: 'abc-save-button' }[format.id])?.click();
      return;
    }
    if (!format.parts) return;
    if (partIndex === 'all-parts') return await exportAllParts(format.id);
    const part = await window.acorde.extractPart(currentScore, partIndex);
    const stem = model.safeFileStem(`${currentDocumentStem()} - ${part.parts?.[0]?.name || `Part ${partIndex + 1}`}`);
    await saveWrittenScore(format.id, part, stem);
  } catch (error) {
    uiAlert(`書き出せませんでした: ${userFacingError(error)}`);
  }
}
// One file per part, in one archive.
async function exportAllParts(formatId) {
  const stems = [];
  const files = [];
  const diagnostics = [];
  let extension = formatId;
  for (const [index, source] of currentScore.parts.entries()) {
    const written = await writtenScore(formatId, await window.acorde.extractPart(currentScore, index));
    extension = written.extension;
    stems.push(window.AcordeFileIo.safeFileStem(`${currentDocumentStem()} - ${source.name || `Part ${index + 1}`}`));
    files.push({ data: written.data });
    diagnostics.push(...(written.report.diagnostics || []));
  }
  showDiagnostics({ format: formatId, diagnostics });
  const names = window.AcordeZip.uniqueNames(stems, extension);
  const data = window.AcordeZip.zip(files.map((file, index) => ({ name: names[index], data: file.data })));
  await window.acorde.saveArchive({ suggestedName: `${currentDocumentStem()} - parts.zip`, data });
}
function installNewScoreDialog() {
  const model = window.AcordeFileIo;
  if (!model) return;
  const key = $('new-score-key');
  if (key && !key.options.length) model.KEY_SIGNATURES.forEach((item) => key.append(new Option(item.label, String(item.fifths), item.fifths === 0, item.fifths === 0)));
  const time = $('new-score-time');
  if (time && !time.options.length) model.TIME_SIGNATURES.forEach((value) => time.append(new Option(value, value, value === model.NEW_SCORE_DEFAULTS.time, value === model.NEW_SCORE_DEFAULTS.time)));
}
function newScoreTemplateOptions() {
  const model = window.AcordeFileIo;
  if (!model) return {};
  const setup = model.normalizeNewScoreSetup({ fifths: Number($('new-score-key')?.value), time: $('new-score-time')?.value });
  const [beats, beatType] = setup.time.split('/').map(Number);
  return { fifths: setup.fifths, beats, beatType };
}
async function applyNewScoreSetup() {
  const model = window.AcordeFileIo;
  if (!model || !currentScore) return;
  const setup = model.normalizeNewScoreSetup({
    title: $('new-score-title')?.value,
    composer: $('new-score-composer')?.value,
    fifths: Number($('new-score-key')?.value),
    time: $('new-score-time')?.value,
    tempo: Number($('new-score-tempo')?.value),
    measures: Number($('new-score-measures')?.value),
  });
  const existing = currentScore.parts?.[0]?.staves?.[0]?.measures?.length || 1;
  await attempt('楽譜の初期設定を適用できませんでした', async () => {
    for (const chunk of model.chunkCommands(model.newScoreSetupCommands(setup, existing)))
      await applyCommand(chunk.length === 1 ? chunk[0] : { type: 'batch', commands: chunk, label: 'NewScoreSetup' }, 'NewScoreSetup');
  });
  resetHistory();
  if (setup.title) $('file-name').textContent = setup.title;
  clearDirty();
}
function relabelFileIo() {
  const model = window.AcordeFileIo;
  if (!model) return;
  document.querySelectorAll('[data-fileio-label]').forEach((element) => {
    element.textContent = fileIoText(element.dataset.fileioLabel);
  });
  document.querySelectorAll('#export-format optgroup').forEach((group) => {
    group.label = fileIoText(group.dataset.fileioGroup);
  });
  const dialog = $('export-dialog');
  if (dialog?.querySelector('#export-format')) {
    dialog.setAttribute('aria-label', fileIoText('Export'));
    const format = model.exportFormat(dialog.querySelector('#export-format').value);
    dialog.querySelector('#export-format-description').textContent = fileIoText(format.description);
  }
  document.querySelectorAll('#export-target-list span[data-part-index=""]').forEach((element) => {
    element.textContent = fileIoText('Main score');
  });
  const template = $('template-select');
  if (template)
    [...template.options].forEach((option) => {
      option.dataset.sourceLabel ||= option.textContent;
      option.textContent = fileIoText(option.dataset.sourceLabel);
    });
}
