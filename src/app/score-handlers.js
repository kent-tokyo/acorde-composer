// Time and key signature, measures and the score settings form.
function bindScoreStructureControls() {
  $('time-select').addEventListener('change', async () => {
    if (!currentScore) return;
    const [numerator, denominator] = $('time-select').value.split('/').map(Number);
    try {
      await applyCommand({ type: 'set_time_signature', numerator, denominator }, 'SetTimeSignature');
    } catch (error) {
      uiAlert(`拍子を変更できませんでした: ${userFacingError(error)}`);
      updateScoreHeader();
    }
  });
  $('key-select').addEventListener('change', async () => {
    if (!currentScore) return;
    try {
      await applyCommand({ type: 'set_key_signature', fifths: Number($('key-select').value) }, 'SetKeySignature');
    } catch (error) {
      uiAlert(`調号を変更できませんでした: ${userFacingError(error)}`);
      updateScoreHeader();
    }
  });
  $('add-measure-button').addEventListener('click', async () => {
    if (!currentScore) return;
    await attempt('小節を追加できませんでした', () => applyCommand({ type: 'add_measure', after_index: currentScore.parts[0].staves[0].measures.length - 1 }, 'AddMeasure'));
  });
  $('delete-measure-button').addEventListener('click', async () => {
    if (!currentScore) return;
    const count = currentScore.parts[0].staves[0].measures.length;
    if (count <= 1) return;
    await attempt('小節を削除できませんでした', () => applyCommand({ type: 'delete_measure', measure_index: count - 1 }, 'DeleteMeasure'));
  });
  // Only Cancel (and Enter, which presses it) submits this form; "Apply changes" has its own handler.
  $('score-settings-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    if (event.submitter?.value === 'cancel') {
      $('score-settings').close();
      return;
    }
  });
}
// The hairpin tool sits next to the tie tool.
function installHairpinControls() {
  const hairpinTool = document.createElement('button');
  hairpinTool.id = 'hairpin-tool';
  hairpinTool.className = 'tool';
  hairpinTool.textContent = '< Hairpin';
  const hairpinKind = document.createElement('select');
  hairpinKind.id = 'hairpin-kind';
  hairpinKind.setAttribute('aria-label', 'Hairpin type');
  hairpinKind.innerHTML = '<option value="Crescendo">Crescendo</option><option value="Decrescendo">Diminuendo</option>';
  $('tie-tool').after(hairpinKind, hairpinTool);
  hairpinTool.addEventListener('click', () => selectTool('hairpin'));
}
