// Applying and removing an accompaniment.
function resetArrangement() {
  arrangeSource = null;
  arrangeDialog.reset();
}
// Replaces the whole score as one step that Undo can take back.
async function replaceScore(score) {
  currentScore = await window.acorde.replaceScore(score);
  selectedAddress = null;
  selectedRange = null;
  const step = { type: 'replace_score' };
  history.past.push(step);
  history.future.length = 0;
  scoreCommands.push(step);
  updateHistory();
  updateScoreHeader();
  markDirty();
  await renderAndUpdateCurrentScore();
}
