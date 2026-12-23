// Mixer dialog.
function saveMixer() {
  const serialized = JSON.stringify(mixerState);
  if (serialized === mixerSnapshot) return;
  storeValue(MIXER_KEY, serialized);
  mixerSnapshot = serialized;
}
async function refreshAudioOutputs() {
  const selector = $('audio-output-select');
  if (!selector || !navigator.mediaDevices?.enumerateDevices) return;
  try {
    const devices = window.AcordeAudioOutput.normalizeDevices(await navigator.mediaDevices.enumerateDevices());
    const resolvedId = window.AcordeAudioOutput.resolveOutputDeviceId(mixerState.outputDeviceId, devices);
    if (resolvedId !== mixerState.outputDeviceId) {
      mixerState.outputDeviceId = resolvedId;
      audioBackend.outputDeviceId = resolvedId;
      saveMixer();
    }
    selector.replaceChildren(new Option('Default system output', ''), ...devices.map((device) => new Option(device.label || `Audio output ${device.deviceId}`, device.deviceId)));
    selector.value = resolvedId || '';
  } catch {
    selector.replaceChildren(new Option('Default system output', ''));
    selector.value = '';
  }
}
function mixerRange(label, channel, min, max, value) {
  const control = document.createElement('label');
  control.textContent = `${label} `;
  const input = document.createElement('input');
  input.dataset.channel = channel;
  input.type = 'range';
  input.min = String(min);
  input.max = String(max);
  input.step = '0.01';
  input.value = String(value);
  control.append(input);
  return control;
}
function mixerToggle(label, channel, checked) {
  const control = document.createElement('label');
  control.className = 'check-row';
  const input = document.createElement('input');
  input.dataset.channel = channel;
  input.type = 'checkbox';
  input.checked = Boolean(checked);
  control.append(input, ` ${label}`);
  return control;
}
function mixerChannelRow(part, index, state) {
  const row = document.createElement('div');
  row.className = 'channel-row';
  row.dataset.partIndex = index;
  const title = document.createElement('strong');
  title.textContent = String(part?.name || `Part ${index + 1}`);
  const reset = document.createElement('button');
  reset.type = 'button';
  reset.dataset.channel = 'reset';
  reset.className = 'quiet';
  reset.textContent = 'Reset';
  row.append(
    title,
    mixerRange('Vol', 'volume', 0, 1, state.volume ?? 1),
    mixerRange('Pan', 'pan', -1, 1, state.pan ?? 0),
    mixerToggle('Mute', 'mute', state.mute),
    mixerToggle('Solo', 'solo', state.solo),
    reset,
  );
  reset.addEventListener('click', () => {
    mixerState.channels[index] = { volume: 1, pan: 0, mute: false, solo: false };
    row.querySelector('[data-channel="volume"]').value = '1';
    row.querySelector('[data-channel="pan"]').value = '0';
    row.querySelector('[data-channel="mute"]').checked = false;
    row.querySelector('[data-channel="solo"]').checked = false;
    saveMixer();
    if (audioContext) applyLiveMixerControls();
  });
  return row;
}
function openMixer(visible = true) {
  const dialog = $('mixer-settings');
  if (!visible) {
    if (dialog.open) dialog.close();
    syncApplicationMenuState();
    return;
  }
  $('soundfont-channels-select').value = String(mixerState.soundfont.channels);
  $('master-volume').value = mixerState.master.volume;
  $('master-pan').value = mixerState.master.pan;
  $('master-mute').checked = mixerState.master.mute;
  $('master-solo').checked = mixerState.soloPiano;
  $('metronome-toggle').checked = mixerState.metronome;
  const channels = $('part-channels');
  channels.replaceChildren(
    ...(currentScore?.parts || []).map((part, index) => {
      const state = mixerState.channels[index] || { volume: 1, pan: 0, mute: false, solo: false };
      mixerState.channels[index] = state;
      return mixerChannelRow(part, index, state);
    }),
  );
  refreshSoundfontStatus();
  if (!dialog.open) dialog.show();
  syncApplicationMenuState();
}
function applyLiveMixerControls() {
  const hasChannelSolo = Object.values(mixerState.channels).some((channel) => channel?.solo);
  Object.entries(mixerState.channels).forEach(([index, state]) => {
    if (audioContext) audioBackend.setChannelControls(Number(index), { ...state, mute: state.mute || (hasChannelSolo && !state.solo) || (mixerState.soloPiano && Number(index) > 0) });
  });
  if (audioContext) audioBackend.setMasterControls(mixerState.master);
}
function mixerIsVisible() {
  return Boolean($('mixer-settings')?.open);
}
