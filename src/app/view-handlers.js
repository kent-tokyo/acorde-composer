// Zoom and the voice selector.
function bindZoomAndVoiceControls() {
  $('zoom-out-button').addEventListener('click', () => {
    scoreZoom = Math.max(0.75, scoreZoom - 0.1);
    updateZoom();
  });
  $('zoom-in-button').addEventListener('click', () => {
    scoreZoom = Math.min(1.5, scoreZoom + 0.1);
    updateZoom();
  });
  $('zoom-value').setAttribute('aria-live', 'polite');
  $('voice-select').addEventListener('change', () => {
    setActiveVoice($('voice-select').value);
  });
}
// Mixer, audio output and SoundFont.
function bindMixerControls() {
  $('mixer-button').addEventListener('click', () => openMixer(!$('mixer-settings').open));
  $('mixer-button').addEventListener('click', refreshAudioOutputs);
  $('mixer-button').addEventListener('click', () => {
    if (!audioDeviceChangeBound && navigator.mediaDevices?.addEventListener) {
      navigator.mediaDevices.addEventListener('devicechange', refreshAudioOutputs);
      audioDeviceChangeBound = true;
    }
  });
  $('audio-output-select').addEventListener('change', async () => {
    mixerState.outputDeviceId = $('audio-output-select').value || null;
    audioBackend.outputDeviceId = mixerState.outputDeviceId;
    try {
      if (audioContext) await audioBackend.setOutputDevice(mixerState.outputDeviceId);
    } catch {
      mixerState.outputDeviceId = null;
      audioBackend.outputDeviceId = null;
      $('audio-output-select').value = '';
    }
    saveMixer();
  });
  $('mixer-apply').addEventListener('click', () => {
    mixerState.master.volume = Number($('master-volume').value);
    mixerState.master.pan = Number($('master-pan').value);
    mixerState.master.mute = $('master-mute').checked;
    mixerState.soloPiano = $('master-solo').checked;
    mixerState.metronome = $('metronome-toggle').checked;
    syncMetronomeButton();
    document.querySelectorAll('.channel-row').forEach((row) => {
      const index = Number(row.dataset.partIndex);
      mixerState.channels[index] = {
        volume: Number(row.querySelector('[data-channel="volume"]').value),
        pan: Number(row.querySelector('[data-channel="pan"]').value),
        mute: row.querySelector('[data-channel="mute"]').checked,
        solo: row.querySelector('[data-channel="solo"]').checked,
      };
    });
    applyLiveMixerControls();
    saveMixer();
  });
  $('soundfont-button').addEventListener('click', async () => {
    const path = await window.acorde.chooseSoundfont();
    if (!path) return;
    mixerState.soundfont = window.AcordeAudioProfile.soundfont(path);
    $('soundfont-path').textContent = `${path} (analyzing with acorde-soundfont...)`;
    saveMixer();
    await refreshSoundfontStatus();
  });
  $('soundfont-preset-select').addEventListener('change', () => {
    const [bank, program] = $('soundfont-preset-select').value.split(':').map(Number);
    mixerState.soundfont.preset =
      Number.isInteger(bank) && Number.isInteger(program) ? (mixerState.soundfont.presets || []).find((preset) => preset.bank === bank && preset.program === program) || null : null;
    saveMixer();
  });
  $('soundfont-channels-select').addEventListener('change', () => {
    mixerState.soundfont.channels = Number($('soundfont-channels-select').value) === 2 ? 2 : 1;
    saveMixer();
  });
  $('mixer-close').addEventListener('click', () => openMixer(false));
}
// Buttons that open the settings, preferences, history, shortcut and template dialogs.
function bindDialogButtons() {
  $('settings-button').addEventListener('click', openScoreSettings);
  $('score-apply').addEventListener('click', applyScoreSettingsFromButton);
  $('preferences-button').addEventListener('click', () => {
    $('language-select').value = language;
    $('preferences-dialog').showModal();
  });
  $('language-select').addEventListener('change', (event) => saveLanguagePreference(event.target.value));
  $('history-button').addEventListener('click', () => {
    const dialog = $('history-dialog');
    if (dialog.open) dialog.close();
    else {
      renderHistory();
      dialog.show();
    }
    syncApplicationMenuState();
  });
  $('mixer-settings').addEventListener('close', syncApplicationMenuState);
  $('history-dialog').addEventListener('close', syncApplicationMenuState);
  $('diagnostics-export').addEventListener('click', async () => {
    if (!lastDiagnosticsReport) return;
    await attempt('support bundleを書き出せませんでした', async () => {
      const saved = await window.acorde.saveSupportBundle({ suggestedName: 'acorde-support-bundle.json', diagnostics: [lastDiagnosticsReport] });
      if (saved) $('file-name').textContent = saved.split(/[\\/]/).pop();
    });
  });
  $('shortcuts-button').addEventListener('click', () => {
    renderShortcutEditor();
    $('shortcuts-dialog').showModal();
  });
  $('template-button').addEventListener('click', () => $('template-dialog').showModal());
}
