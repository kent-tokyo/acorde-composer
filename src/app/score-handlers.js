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
  $('score-settings-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    if (event.submitter?.value === 'cancel') {
      $('score-settings').close();
      return;
    }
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
    await attempt('スコア設定を変更できませんでした', async () => {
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
    });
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
