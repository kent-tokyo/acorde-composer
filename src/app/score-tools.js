// Measure and voice tools built on score-editing.js.
function editingText(key) {
  return scoreEditing.text(key, language);
}
function editingMeasureRange() {
  if (Array.isArray(selectedRange) && selectedRange.length === 2) return scoreEditing.normalizeRange(selectedRange);
  if (selectedAddress && Number.isInteger(selectedAddress.measure)) return [selectedAddress.measure, selectedAddress.measure];
  return null;
}
function scoreMeasureCount() {
  return currentScore?.parts?.[0]?.staves?.[0]?.measures?.length || 0;
}
async function applyCommandsInBatches(commands, label, failureText = null) {
  const chunks = window.AcordeFileIo ? window.AcordeFileIo.chunkCommands(commands) : [commands];
  try {
    for (const chunk of chunks) if (chunk.length) await applyCommand(chunk.length === 1 ? chunk[0] : { type: 'batch', commands: chunk, label }, label);
    return true;
  } catch (error) {
    const detail = userFacingError(error).replace(/^Error invoking remote method '[^']+': (?:Error: )?/, '');
    uiAlert(failureText ? `${failureText}\n\n${detail}` : `${editingText('failed')}: ${detail}`);
    return false;
  }
}
async function promptMeasureCount() {
  return scoreEditing.parseCount(await uiPrompt(editingText('count'), '1'));
}
async function insertMeasuresBeforeSelection(count) {
  if (!currentScore) return;
  const range = editingMeasureRange();
  if (!range) return uiAlert(editingText('selectMeasures'));
  if (range[0] === 0) return uiAlert(editingText('firstMeasure'));
  const total = count || (await promptMeasureCount());
  if (!total) return;
  await applyCommandsInBatches(scoreEditing.insertMeasureCommands(range[0], total), 'InsertMeasures');
}
async function appendMeasures() {
  if (!currentScore) return;
  const total = await promptMeasureCount();
  if (!total) return;
  await applyCommandsInBatches(scoreEditing.appendMeasureCommands(scoreMeasureCount(), total), 'AppendMeasures');
}
async function editSystemBreaks() {
  if (!currentScore) return;
  const value = await uiPrompt(editingText('interval'), '4');
  if (value === null || value === undefined || String(value).trim() === '') return;
  // Only an explicit measure range limits the change; otherwise the whole score is re-broken.
  const command = scoreEditing.systemBreakCommand(Number(value), Array.isArray(selectedRange) ? editingMeasureRange() : null);
  if (!command) return;
  await applyCommandsInBatches([command], 'SystemBreaks');
}
async function exchangeSelectedVoices(voices) {
  if (!currentScore) return;
  const range = editingMeasureRange();
  if (!range) return uiAlert(editingText('selectMeasures'));
  const address = { part: selectedAddress?.part ?? activePartIndex ?? 0, staff: selectedAddress?.staff ?? Number($('staff-select')?.value || 0) };
  const command = scoreEditing.exchangeVoicesCommand(address, range, voices);
  if (!command) return;
  await applyCommandsInBatches([command], 'ExchangeVoices');
}
async function splitMeasureAtSelection() {
  if (!currentScore) return;
  const measure = selectedAddress ? currentScore.parts?.[selectedAddress.part]?.staves?.[selectedAddress.staff]?.measures?.[selectedAddress.measure] : null;
  const command = scoreEditing.splitMeasureCommand(measure, selectedAddress);
  if (!command) return uiAlert(editingText('selectNote'));
  if (await applyCommandsInBatches([command], 'SplitMeasure', editingText('splitAlign'))) {
    selectedRange = null;
    selectedAddress = null;
  }
}
async function joinSelectedMeasures() {
  if (!currentScore) return;
  const commands = scoreEditing.joinMeasureCommands(editingMeasureRange());
  if (!commands) return uiAlert(editingText('selectTwo'));
  if (await applyCommandsInBatches(commands, 'JoinMeasures', editingText('joinFit'))) {
    selectedRange = null;
    selectedAddress = null;
  }
}
async function removeSelectedRange() {
  if (!currentScore) return;
  const range = editingMeasureRange();
  if (!range) return uiAlert(editingText('selectMeasures'));
  const commands = scoreEditing.removeRangeCommands(range, scoreMeasureCount());
  if (!commands) return uiAlert(editingText('keepOne'));
  // Cleared before the edit so the redraw never highlights removed measures.
  const kept = [selectedRange, selectedAddress];
  selectedRange = null;
  selectedAddress = null;
  if (!(await applyCommandsInBatches(commands, 'RemoveSelectedRange'))) [selectedRange, selectedAddress] = kept;
}
async function runScoreTool(command, label) {
  if (!currentScore) return;
  await applyCommandsInBatches([command], label);
}
