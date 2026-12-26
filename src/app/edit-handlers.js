// The suggestion panel.
function bindSuggestionControls() {
  $('generate-button').addEventListener('click', () => {
    renderAiPreview();
    $('suggestion').classList.remove('hidden');
    $('generate-button').textContent = '✦ Regenerate suggestions';
  });
  document.querySelectorAll('.chip').forEach((chip) =>
    chip.addEventListener('click', () => {
      $('prompt').value = chip.textContent;
      $('suggestion').classList.remove('hidden');
    }),
  );
  $('apply-button').addEventListener('click', async () => {
    if (!currentScore) return uiAlert('先にMusicXMLを開いてください。');
    await attempt('提案を適用できませんでした', async () => {
      await applyCommand(aiProposal, 'ApplyAI');
      $('apply-button').textContent = 'Applied ✓';
      $('apply-button').disabled = true;
      $('reject-button').disabled = true;
    });
  });
  $('reject-button').addEventListener('click', () => {
    $('suggestion').classList.add('hidden');
    $('apply-button').disabled = false;
    $('apply-button').textContent = 'Apply reviewed changes';
  });
}
// Undo and redo.
function bindUndoRedoControls() {
  $('undo-button').addEventListener('click', async () => {
    await attempt('元に戻せませんでした', async () => {
      currentScore = await window.acorde.undo();
      markDirty();
      history.future.push(history.past.pop());
      scoreCommands.pop();
      $('apply-button').textContent = 'Preview & apply';
      $('apply-button').disabled = false;
      updateHistory();
      await renderAndUpdateCurrentScore();
    });
  });
  $('redo-button').addEventListener('click', async () => {
    await attempt('やり直せませんでした', async () => {
      currentScore = await window.acorde.redo();
      markDirty();
      history.past.push(history.future.pop());
      scoreCommands.push(history.past.at(-1));
      updateHistory();
      await renderAndUpdateCurrentScore();
    });
  });
}
// Duration, dot, tuplet, dynamic and grace note of the selected note.
function bindNoteValueControls() {
  $('duration-select').addEventListener('change', async () => {
    // While entering notes the value is for the next one.
    if (!currentScore || !selectedAddress || toolMode !== 'select') return;
    const address = selectedAddress;
    await attempt('音価を変更できませんでした', () =>
      applyCommand(
        {
          type: 'set_duration',
          ...noteTarget(address),
          duration: engineDuration($('duration-select').value),
          dot_count: $('dot-toggle').checked ? 1 : 0,
        },
        'SetDuration',
      ),
    );
  });
  $('dot-toggle').addEventListener('change', async () => {
    if (!currentScore || !selectedAddress || toolMode !== 'select') return;
    const address = selectedAddress;
    await attempt('付点を変更できませんでした', () =>
      applyCommand(
        {
          type: 'set_duration',
          ...noteTarget(address),
          duration: engineDuration($('duration-select').value),
          dot_count: $('dot-toggle').checked ? 1 : 0,
        },
        'SetDot',
      ),
    );
  });
  $('tuplet-select').addEventListener('change', () => applyTupletValue($('tuplet-select').value));
  $('dynamic-select').addEventListener('change', async () => {
    if (!currentScore || !selectedAddress || $('dynamic-select').value === '') return;
    const address = selectedAddress;
    const value = $('dynamic-select').value;
    try {
      await applyCommand({ type: 'set_dynamic', ...noteTarget(address), dynamic: value === 'clear' ? null : value }, 'SetDynamic');
    } catch (error) {
      uiAlert(`強弱記号を変更できませんでした: ${userFacingError(error)}`);
    } finally {
      $('dynamic-select').value = value === 'clear' ? '' : value;
    }
  });
  $('grace-select').addEventListener('change', async () => {
    if (!currentScore || !selectedAddress || $('grace-select').value === '') return;
    const address = selectedAddress;
    const value = $('grace-select').value;
    try {
      await applyCommand({ type: 'set_grace', ...noteTarget(address), is_grace: value !== 'clear', slash: value === 'acciaccatura' }, 'SetGrace');
    } catch (error) {
      uiAlert(`装飾音を変更できませんでした: ${userFacingError(error)}`);
    } finally {
      $('grace-select').value = value === 'clear' ? '' : value;
    }
  });
}
// Lyric, chord symbol, rehearsal mark, measure tempo and accidental.
function bindNoteTextControls() {
  $('lyric-button').addEventListener('click', async () => {
    if (!currentScore || !selectedAddress) return;
    const address = selectedAddress;
    const item = noteAt(address);
    const text = await uiPrompt('Lyric syllable', item?.lyric?.text || '');
    if (text === null) return;
    await attempt('歌詞を変更できませんでした', () => applyCommand({ type: 'set_lyric', ...noteTarget(address), lyric: text.trim() ? { text: text.trim(), syllabic: 'single' } : null }, 'SetLyric'));
  });
  $('chord-button').addEventListener('click', async () => {
    if (!currentScore || !selectedAddress) return;
    const address = selectedAddress;
    const item = noteAt(address);
    const value = await uiPrompt('Chord symbol (e.g. C, Am7, F#)', item?.chord_symbol?.root || '');
    if (value === null) return;
    const match = value.trim().match(/^([A-Ga-g])([#b]?)(.*)$/);
    if (value.trim() && !match) return uiAlert('コード記号は C / Am7 / F# の形式で入力してください。');
    const root = match ? `${match[1].toUpperCase()}${match[2]}` : '';
    const suffix = match ? match[3].toLowerCase() : '';
    const kind =
      suffix === 'm'
        ? 'minor'
        : suffix === 'maj7'
          ? 'major-seventh'
          : suffix === 'm7'
            ? 'minor-seventh'
            : suffix === '7'
              ? 'dominant'
              : suffix === 'dim'
                ? 'diminished'
                : suffix === 'sus2'
                  ? 'suspended-second'
                  : suffix === 'sus4'
                    ? 'suspended-fourth'
                    : suffix === '6'
                      ? 'major-sixth'
                      : 'major';
    await attempt('コード記号を変更できませんでした', () => applyCommand({ type: 'set_chord_symbol', ...noteTarget(address), chord: root ? { root, kind, bass: null } : null }, 'SetChordSymbol'));
  });
  $('rehearsal-button').addEventListener('click', async () => {
    if (!currentScore || !selectedAddress) return;
    const measure = selectedAddress.measure;
    const current = currentScore.parts?.[selectedAddress.part]?.staves?.[selectedAddress.staff]?.measures?.[measure]?.rehearsal || '';
    const text = await uiPrompt(`Rehearsal mark for measure ${measure + 1}`, current);
    if (text === null) return;
    await attempt('リハーサルマークを変更できませんでした', () => applyCommand({ type: 'set_rehearsal_mark', measure_index: measure, text: text.trim() || null }, 'SetRehearsalMark'));
  });
  $('measure-tempo-button').addEventListener('click', async () => {
    if (!currentScore || !selectedAddress) return;
    const measure = selectedAddress.measure;
    const current = currentScore.parts?.[selectedAddress.part]?.staves?.[selectedAddress.staff]?.measures?.[measure]?.tempo || '';
    const value = await uiPrompt(`Tempo BPM for measure ${measure + 1} (blank clears override)`, current ? String(current) : '');
    if (value === null) return;
    const bpm = value.trim() ? Number(value) : null;
    if (bpm !== null && (!Number.isInteger(bpm) || bpm < 1 || bpm > 400)) return uiAlert('テンポは1〜400の整数で入力してください。');
    await attempt('小節テンポを変更できませんでした', () => applyCommand({ type: 'set_tempo_at_measure', measure_index: measure, bpm }, 'SetTempoAtMeasure'));
  });
  $('accidental-select').addEventListener('change', async () => {
    if (!currentScore || !selectedAddress || $('accidental-select').value === '') return;
    const address = selectedAddress;
    const item = noteAt(address);
    const pitch = item?.pitches?.[0];
    if (!pitch || item.is_rest) {
      $('accidental-select').value = '';
      return;
    }
    try {
      await applyCommand(window.AcordeNoteEntry.repitch(currentScore, address, { alter: Number($('accidental-select').value) }), 'SetAccidental');
    } catch (error) {
      uiAlert(`臨時記号を変更できませんでした: ${userFacingError(error)}`);
    } finally {
      $('accidental-select').value = '';
    }
  });
}
function bindArticulationControl() {
  const extendedArticulations = [
    ['Mordent', 'Mordent'],
    ['InvertedMordent', 'Inverted mordent'],
    ['Turn', 'Turn'],
    ['InvertedTurn', 'Inverted turn'],
    ['Shake', 'Shake'],
    ['{"Tremolo":1}', 'Tremolo'],
    ['BreathMark', 'Breath mark'],
    ['Caesura', 'Caesura'],
  ];
  extendedArticulations.forEach(([value, label]) => {
    if ([...$('articulation-select').options].some((option) => option.value === value)) return;
    $('articulation-select').append(new Option(label, value));
  });
  $('articulation-select').addEventListener('change', async () => {
    const range = rangeTarget();
    if (!currentScore || (!range && !selectedAddress) || !$('articulation-select').value) return;
    const address = selectedAddress;
    let articulation = $('articulation-select').value;
    try {
      articulation = JSON.parse(articulation);
    } catch {}
    if (range) {
      const commands = window.AcordeNoteEntry.toggleRangeArticulation(currentScore, range.part, range.staff, range.from, range.to, articulation);
      if (commands.length) await applyCommandsInBatches(commands, 'ToggleRangeArticulation');
      $('articulation-select').value = '';
      return;
    }
    try {
      await applyCommand({ type: 'toggle_articulation', ...noteTarget(address), articulation }, 'ToggleArticulation');
    } catch (error) {
      uiAlert(`アーティキュレーションを変更できませんでした: ${userFacingError(error)}`);
    } finally {
      $('articulation-select').value = '';
    }
  });
}
