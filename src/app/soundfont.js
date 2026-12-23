// SoundFont samples for playback and their status display.
async function prepareSoundfontEvents(events) {
  const soundfont = mixerState.soundfont;
  if (!soundfont.path || !soundfont.preset) return { events, diagnostics: [] };
  try {
    const prepared = await window.acorde.prepareSoundfontPlaybackFile({
      filePath: soundfont.path,
      providerVersion: `acorde-soundfont/${ENGINE_VERSION}`,
      bank: soundfont.preset.bank,
      program: soundfont.preset.program,
      channels: soundfont.channels,
      events,
    });
    const samples = prepared?.samples && typeof prepared.samples === 'object' ? prepared.samples : {};
    const hydrated = Array.isArray(prepared?.events)
      ? prepared.events.map((event) => (event?.soundfont_sample_key && samples[event.soundfont_sample_key] ? { ...event, decoded_sample: samples[event.soundfont_sample_key] } : event))
      : events;
    return { events: hydrated, diagnostics: Array.isArray(prepared?.diagnostics) ? prepared.diagnostics : [] };
  } catch (error) {
    return { events, diagnostics: [`soundfont-playback-fallback:${userFacingError(error)}`] };
  }
}
function refreshSoundfontPresetSelect() {
  const select = $('soundfont-preset-select');
  if (!select) return;
  select.replaceChildren(
    new Option('No preset selected', ''),
    ...(mixerState.soundfont.presets || []).map((preset) => new Option(`${preset.bank}:${preset.program} ${preset.name || 'Unnamed'}`, `${preset.bank}:${preset.program}`)),
  );
  select.value = mixerState.soundfont.preset ? `${mixerState.soundfont.preset.bank}:${mixerState.soundfont.preset.program}` : '';
  select.disabled = !mixerState.soundfont.path || !(mixerState.soundfont.presets || []).length;
}
async function loadSoundfontStatus() {
  if (!mixerState.soundfont.path) {
    $('soundfont-path').textContent = 'Oscillator fallback (SoundFont provider not loaded)';
    refreshSoundfontPresetSelect();
    return;
  }
  const status = await window.acorde.validateSoundfont(mixerState.soundfont.path);
  if (!status.exists) {
    $('soundfont-path').textContent = `${status.path} (${status.reason}; oscillator fallback)`;
    refreshSoundfontPresetSelect();
    return;
  }
  try {
    const selected = mixerState.soundfont.preset || {};
    const metadata = await window.acorde.inspectSoundfontFile(mixerState.soundfont.path, `acorde-soundfont/${ENGINE_VERSION}`, selected.bank, selected.program);
    const presets = Array.isArray(metadata.presets) ? metadata.presets : [];
    const resolvedPreset = metadata.preset || presets.find((preset) => preset.bank === selected.bank && preset.program === selected.program) || presets[0] || null;
    mixerState.soundfont = { ...mixerState.soundfont, version: metadata.provider_version, checksum: String(metadata.checksum), presetCount: metadata.preset_count, presets, preset: resolvedPreset };
    refreshSoundfontPresetSelect();
    saveMixer();
    const diagnosticText = Array.isArray(metadata.diagnostics) && metadata.diagnostics.length ? `; ${metadata.diagnostics.join(', ')}` : '';
    $('soundfont-path').textContent =
      `${status.path} (${metadata.format.toUpperCase()}, ${metadata.preset_count} presets; ${mixerState.soundfont.channels === 2 ? 'stereo' : 'mono'} decode${diagnosticText})`;
  } catch (error) {
    $('soundfont-path').textContent = `${status.path} (metadata unavailable: ${userFacingError(error)}; oscillator fallback)`;
    refreshSoundfontPresetSelect();
  }
}
function updateSoundfontIndicator(label) {
  let indicator = $('soundfont-indicator');
  if (!indicator) {
    indicator = document.createElement('span');
    indicator.id = 'soundfont-indicator';
    indicator.className = 'soundfont-indicator';
    indicator.setAttribute('role', 'status');
    indicator.setAttribute('aria-live', 'polite');
    document.querySelector('.transport')?.append(indicator);
  }
  indicator.textContent = `SoundFont: ${label}`;
  indicator.setAttribute('aria-label', `SoundFont status: ${label}`);
  indicator.className = `soundfont-indicator ${label.startsWith('active') ? 'active' : 'fallback'}`;
}
async function refreshSoundfontStatus() {
  await loadSoundfontStatus();
  updateSoundfontIndicator(mixerState.soundfont.presetCount ? `active · ${mixerState.soundfont.presetCount} presets` : mixerState.soundfont.path ? 'configured' : 'fallback');
}
