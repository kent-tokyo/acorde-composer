// Starting, stopping and following playback, and its toolbar.
function highlightPlayback(address) {
  if (address === highlightedPlaybackAddress) return;
  highlightedPlaybackNote?.classList.remove('acorde-playing');
  highlightedPlaybackAddress = address || null;
  highlightedPlaybackNote = address ? playbackNoteByAddress.get(address) || null : null;
  highlightedPlaybackNote?.classList.add('acorde-playing');
}
function updatePlaybackFrame(start) {
  if (!$('play-button').classList.contains('playing')) return;
  const elapsed = Math.max(0, audioContext.currentTime - start);
  while (playbackEventCursor + 1 < scheduledEvents.length && scheduledEvents[playbackEventCursor + 1].time_secs <= elapsed) playbackEventCursor += 1;
  const active = scheduledEvents[playbackEventCursor]?.time_secs <= elapsed ? scheduledEvents[playbackEventCursor] : null;
  highlightPlayback(active?.address);
  const total = playbackDuration || 0;
  $('timecode').textContent =
    `${String(Math.floor(elapsed / 60)).padStart(2, '0')}:${String(Math.floor(elapsed % 60)).padStart(2, '0')} / ${String(Math.floor(total / 60)).padStart(2, '0')}:${String(Math.floor(total % 60)).padStart(2, '0')}`;
  setPlaybackTime(elapsed + playbackOffset);
  document.querySelector('.transport-progress').style.width = `${Math.min(100, total ? (elapsed / total) * 100 : 0)}%`;
  playbackFrame = requestAnimationFrame(() => updatePlaybackFrame(start));
}
function stopPlayback() {
  if (onPlaybackEnd) {
    onPlaybackEnd = null;
    recordPractice();
  }
  $('practice-button')?.classList.remove('active');
  audioBackend.stopAll();
  practiceTake = null;
  if (playbackTimer) clearTimeout(playbackTimer);
  if (positionTimer) clearInterval(positionTimer);
  if (playbackFrame) cancelAnimationFrame(playbackFrame);
  playbackTimer = null;
  positionTimer = null;
  playbackFrame = null;
  scheduledEvents = [];
  playbackEventCursor = 0;
  playbackDuration = 0;
  highlightPlayback(null);
  $('position-label').textContent = 'Measure — · Beat —';
  $('position-label').removeAttribute('title');
  resetPlaybackCounters();
  document.querySelector('.transport-progress').classList.remove('running');
  document.querySelector('.transport-progress').style.width = '0';
  $('play-button').classList.remove('playing');
  setPlayButtonState(false);
}
// Each part goes to its own channel, with its instrument and mixer settings.
function scheduleParts(backend, events, start) {
  const byPart = new Map();
  events.forEach((item) => {
    const partIndex = item.is_metronome ? -1 : item.part_index;
    if (!byPart.has(partIndex)) byPart.set(partIndex, []);
    byPart.get(partIndex).push(item);
  });
  const hasChannelSolo = Object.values(mixerState.channels).some((channel) => channel?.solo);
  byPart.forEach((list, partIndex) => {
    const channel = partIndex < 0 ? {} : { program: currentScore.parts?.[partIndex]?.midi_program, ...(mixerState.channels[partIndex] || {}) };
    if (mixerState.soloPiano && partIndex > 0) channel.mute = true;
    if (hasChannelSolo && partIndex >= 0 && !mixerState.channels[partIndex]?.solo) channel.mute = true;
    backend.schedule(list, start, channel, partIndex);
  });
}
// The recordings of the score's instruments, unless a SoundFont plays them.
function loadRecordedInstruments(backend, score = currentScore) {
  if (mixerState.soundfont.path && mixerState.soundfont.preset) return Promise.resolve();
  return backend.loadInstruments((score?.parts || []).map((part) => part.midi_program));
}
// The events of the whole score (or of `loopRegion`) as they are played, without
// the metronome.
async function timedPlaybackEvents(bpm, loopRegion = null) {
  const timed = await window.acorde.playbackEvents(currentScore, { bpm, loopRegion });
  return window.AcordeExpression.shaped(currentScore, timed, window.AcordeScoreEditing.noteBeats);
}
// Longest sound file written; 20 minutes of stereo is about 200 MB.
const WAV_LIMIT_SECONDS = 20 * 60;
// The score as it sounds in playback, rendered to a WAV file.
async function exportWav() {
  const bpm = Number($('bpm-select').value) || null;
  const events = window.AcordeAccordion.voiced(currentScore, (await timedPlaybackEvents(bpm)).filter((item) => !item.is_metronome), window.AcordeScoreEditing.noteBeats);
  const prepared = await prepareSoundfontEvents(events);
  const end = prepared.events.reduce((max, item) => Math.max(max, item.time_secs + item.duration_secs), 0);
  if (!end) throw new Error('この楽譜には鳴らす音がありません');
  if (end > WAV_LIMIT_SECONDS) throw new Error('20分を超える楽譜は音声にできません');
  const rate = 44100;
  // A second more for the last notes to die away.
  const context = new OfflineAudioContext(2, Math.ceil((end + 1) * rate), rate);
  const backend = new window.AcordeAudioBackend();
  backend.useContext(context);
  backend.setMasterControls(mixerState.master);
  await loadRecordedInstruments(backend);
  scheduleParts(backend, prepared.events, 0);
  const data = window.AcordeWav.encode(await context.startRendering());
  return window.acorde.saveExport({ suggestedName: `${currentDocumentStem()}.wav`, data, extension: 'wav', description: 'WAV' });
}
async function beginPlayback(offset = 0, selection = null, tempoOverride = null, practice = null) {
  if (!currentScore) return;
  stopPlayback();
  audioContext = await audioBackend.resume();
  audioBackend.setMasterControls(mixerState.master);
  const bpm = tempoOverride || Number($('bpm-select').value) || null;
  const lastMeasure = currentScore.parts[0].staves[0].measures.length - 1;
  const loopRegion = loopEnabled && !selection ? selectedRange || [0, lastMeasure] : null;
  const allEvents = (await timedPlaybackEvents(bpm, loopRegion)).filter((item) => mixerState.metronome || !item.is_metronome);
  const rangeEvents = selection
    ? allEvents.filter((item) => {
        const measure = Number(item.address?.split(':')[2]);
        return Number.isInteger(measure) && measure >= selection[0] && measure <= selection[1];
      })
    : allEvents;
  const baseTime = selection && rangeEvents.length ? Math.min(...rangeEvents.map((item) => item.time_secs)) : 0;
  const normalizedEvents = rangeEvents.map((item) => ({ ...item, time_secs: Math.max(0, item.time_secs - baseTime) }));
  const fullDuration = normalizedEvents.reduce((max, item) => Math.max(max, item.time_secs + item.duration_secs), 0);
  scheduledEvents = normalizedEvents.filter((item) => item.time_secs + item.duration_secs > offset).map((item) => ({ ...item, time_secs: Math.max(0, item.time_secs - offset) }));
  playbackDuration = Math.max(0, fullDuration - offset);
  let countIn = 0;
  // What the player is to play, when the pass is graded.
  const graded = practice && midiInput && practice.grade !== 'off' ? window.AcordePractice.handEvents(scheduledEvents, practice.grade).filter((item) => !item.is_metronome) : null;
  if (practice) {
    scheduledEvents = window.AcordePractice.handEvents(scheduledEvents, practice.hand);
    if (practice.countIn) {
      const counted = window.AcordePractice.withCountIn(scheduledEvents, practice.countIn, bpm);
      scheduledEvents = counted.events;
      countIn = counted.length;
      playbackDuration += countIn;
    }
  }
  scheduledEvents = window.AcordeAccordion.voiced(currentScore, scheduledEvents, window.AcordeScoreEditing.noteBeats);
  const soundfontPrepared = await prepareSoundfontEvents(scheduledEvents);
  if (soundfontPrepared.diagnostics.length)
    showDiagnostics({
      format: 'soundfont',
      diagnostics: soundfontPrepared.diagnostics.map((loss_reason) => ({
        code: 'soundfont.playback',
        severity: /^(soundfont-playback-fallback|decode-failed:|missing-zone:)/.test(loss_reason) ? 'Warning' : 'Info',
        loss_reason,
      })),
    });
  await loadRecordedInstruments(audioBackend);
  const start = audioContext.currentTime + 0.05;
  if (graded) {
    const startMs = performance.now() + (start - audioContext.currentTime + countIn) * 1000;
    practiceTake = { expected: graded, played: [], startMs };
  }
  scheduleParts(audioBackend, soundfontPrepared.events, start);
  $('play-button').classList.add('playing');
  setPlayButtonState(true);
  document.querySelector('.transport-progress').classList.add('running');
  positionTimer = setInterval(async () => {
    const elapsed = Math.max(0, audioContext.currentTime - start);
    const position = await window.acorde.playbackPosition(Math.max(0, elapsed - countIn) + offset + baseTime, bpm);
    if (position) {
      $('position-label').textContent = `Measure ${position.measure_index + 1} · Beat ${position.beat.toFixed(2)}`;
      setPlaybackMeasureBeat(position);
      $('position-label').title = `Playback position from acorde: measure ${position.measure_index + 1}, beat ${position.beat.toFixed(2)}`;
    }
  }, 100);
  updatePlaybackFrame(start);
  playbackTimer = setTimeout(
    () => {
      const next = onPlaybackEnd;
      onPlaybackEnd = null;
      // Read before stopping clears it.
      const take = practiceTake;
      stopPlayback();
      next?.(take);
    },
    (playbackDuration + 0.2) * 1000,
  );
}
async function startPlayback(...args) {
  if (playbackStartInFlight) return;
  const measures = currentScore?.parts?.[0]?.staves?.[0]?.measures;
  if (!Array.isArray(measures) || measures.length === 0) return;
  playbackStartInFlight = true;
  playbackOffset = Math.max(0, Number(args[0]) || 0);
  playbackSelection = args[1] || null;
  try {
    const result = await beginPlayback(...args);
    playbackStartedAt = audioContext?.currentTime ?? null;
    return result;
  } finally {
    playbackStartInFlight = false;
  }
}
function playbackIsRunning() {
  return Boolean($('play-button')?.classList.contains('playing'));
}
function currentPlaybackElapsed() {
  return playbackIsRunning() && audioContext && playbackStartedAt !== null ? Math.max(0, audioContext.currentTime - playbackStartedAt) + playbackOffset : 0;
}
function installPlaybackToolbar(playback) {
  const model = window.AcordePlaybackToolbar;
  const control = (id) => {
    let element = $(id);
    if (!element) {
      element = document.createElement('button');
      element.id = id;
      element.type = 'button';
    }
    element.classList.add('pb-button');
    return element;
  };
  const rewind = control('rewind-button');
  rewind.addEventListener('click', rewindPlayback);
  const play = control('play-button');
  const loop = control('loop-button');
  loop.addEventListener('click', () => loop.setAttribute('aria-pressed', String(Boolean(loopEnabled))));
  const metronome = control('metronome-button');
  metronome.addEventListener('click', toggleMetronomeFromToolbar);
  const settings = control('playback-settings-button');
  settings.setAttribute('aria-haspopup', 'dialog');
  settings.setAttribute('aria-expanded', 'false');
  settings.setAttribute('aria-controls', 'playback-settings-popover');
  if (model) {
    rewind.innerHTML = model.icon('rewind');
    loop.innerHTML = model.icon('loop');
    metronome.innerHTML = model.icon('metronome');
    settings.innerHTML = model.icon('settings');
  }
  loop.setAttribute('aria-pressed', String(Boolean(loopEnabled)));
  const popover = document.createElement('div');
  popover.id = 'playback-settings-popover';
  popover.className = 'playback-popover hidden';
  popover.setAttribute('role', 'dialog');
  const heading = (key) => {
    const element = document.createElement('p');
    element.className = 'playback-popover-heading';
    element.dataset.label = key;
    return element;
  };
  const rangeRow = document.createElement('div');
  rangeRow.className = 'playback-popover-row';
  const selectionButton = $('selection-play-button');
  if (selectionButton) {
    selectionButton.className = 'quiet playback-selection-button';
    rangeRow.append(selectionButton);
  }
  const seekRow = document.createElement('div');
  seekRow.className = 'playback-popover-row playback-seek-row';
  ['transport-track', 'timecode'].forEach((id) => {
    const element = $(id);
    if (element) seekRow.append(element);
  });
  popover.append(heading('Playback range'), rangeRow, heading('Seek'), seekRow);
  document.body.append(popover);
  const closePopover = () => {
    popover.classList.add('hidden');
    settings.setAttribute('aria-expanded', 'false');
  };
  settings.addEventListener('click', () => {
    const opening = popover.classList.contains('hidden');
    if (!opening) {
      closePopover();
      return;
    }
    const bounds = settings.getBoundingClientRect();
    popover.style.top = `${Math.round(bounds.bottom + 6)}px`;
    popover.style.right = `${Math.max(8, Math.round(window.innerWidth - bounds.right))}px`;
    popover.classList.remove('hidden');
    settings.setAttribute('aria-expanded', 'true');
    (popover.querySelector('button:not(:disabled)') || popover).focus?.();
  });
  document.addEventListener('pointerdown', (event) => {
    if (!popover.classList.contains('hidden') && !popover.contains(event.target) && !settings.contains(event.target)) closePopover();
  });
  popover.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      event.stopPropagation();
      closePopover();
      settings.focus();
    }
  });
  popover.tabIndex = -1;
  const counters = document.createElement('div');
  counters.className = 'playback-counters';
  counters.setAttribute('role', 'group');
  const time = document.createElement('span');
  time.id = 'playback-time';
  const measureBeat = document.createElement('span');
  measureBeat.id = 'playback-measure-beat';
  counters.append(time, measureBeat);
  const speed = $('bpm-select');
  if (speed) speed.classList.add('playback-speed');
  playback.append(rewind, play, loop, metronome, settings, counters, ...(speed ? [speed] : []));
  // The toolbar is still detached here, so initialize through element references; later
  // relabel/sync calls (language refresh, playback state changes) look elements up by id.
  if (model) {
    play.innerHTML = model.icon('play');
    time.textContent = model.formatTime(0);
    measureBeat.textContent = model.formatMeasureBeat(null);
  }
  play.setAttribute('aria-pressed', 'false');
  const metronomeOn = Boolean(mixerState?.metronome);
  metronome.classList.toggle('active', metronomeOn);
  metronome.setAttribute('aria-pressed', String(metronomeOn));
}
function relabelPlaybackToolbar() {
  const model = window.AcordePlaybackToolbar;
  if (!model) return;
  const text = (key) => model.label(key, language);
  model.CONTROLS.forEach((definition) => {
    const element = $(definition.id);
    if (!element || definition.id === 'play-button') return;
    element.title = text(definition.label);
    element.setAttribute('aria-label', text(definition.label));
  });
  setPlayButtonState(playbackIsRunning());
  const counters = document.querySelector('.playback-counters');
  if (counters) counters.setAttribute('aria-label', text('Playback position'));
  if ($('playback-time')) $('playback-time').title = text('Elapsed time');
  if ($('playback-measure-beat')) $('playback-measure-beat').title = text('Measure and beat');
  const speed = $('bpm-select');
  if (speed) {
    speed.setAttribute('aria-label', text('Playback speed'));
    speed.title = text('Playback speed');
    [...speed.options].forEach((option) => {
      option.textContent = Number(option.value) > 0 ? model.tempoLabel(option.value) : `♩ = ${text('Score tempo')}`;
    });
  }
  document.querySelectorAll('#playback-settings-popover .playback-popover-heading').forEach((element) => {
    element.textContent = text(element.dataset.label);
  });
  const popover = $('playback-settings-popover');
  if (popover) popover.setAttribute('aria-label', text('Playback settings'));
  const selectionButton = $('selection-play-button');
  if (selectionButton) {
    selectionButton.textContent = text('Play selected measures');
    if (!selectedRange) selectionButton.title = text('Select a measure range first');
  }
  const track = $('transport-track');
  if (track) {
    track.setAttribute('role', 'slider');
    track.setAttribute('aria-label', text('Seek'));
  }
}
function setPlayButtonState(playing) {
  const model = window.AcordePlaybackToolbar;
  const button = $('play-button');
  if (!button) return;
  const name = model ? model.label(playing ? 'Stop' : 'Play', language) : playing ? 'Stop' : 'Play';
  if (model) button.innerHTML = model.icon(playing ? 'stop' : 'play');
  else button.textContent = playing ? 'Ⅱ' : '▶';
  button.title = `${name} (Space)`;
  button.setAttribute('aria-label', name);
  button.setAttribute('aria-pressed', String(Boolean(playing)));
}
function setPlaybackTime(seconds) {
  const model = window.AcordePlaybackToolbar;
  const element = $('playback-time');
  if (model && element) element.textContent = model.formatTime(seconds);
}
function setPlaybackMeasureBeat(position) {
  const model = window.AcordePlaybackToolbar;
  const element = $('playback-measure-beat');
  if (model && element) element.textContent = model.formatMeasureBeat(position);
}
function resetPlaybackCounters() {
  setPlaybackTime(0);
  setPlaybackMeasureBeat(null);
}
function syncMetronomeButton() {
  const button = $('metronome-button');
  if (!button) return;
  const on = Boolean(mixerState?.metronome);
  button.classList.toggle('active', on);
  button.setAttribute('aria-pressed', String(on));
}
async function restartPlaybackAt(offset) {
  try {
    await startPlayback(offset, playbackSelection);
  } catch (error) {
    stopPlayback();
    uiAlert(`再生できませんでした: ${userFacingError(error)}`);
  }
}
async function toggleMetronomeFromToolbar() {
  mixerState.metronome = !mixerState.metronome;
  const checkbox = $('metronome-toggle');
  if (checkbox) checkbox.checked = mixerState.metronome;
  saveMixer();
  syncMetronomeButton();
  if (playbackIsRunning()) await restartPlaybackAt(currentPlaybackElapsed());
}
async function rewindPlayback() {
  if (playbackIsRunning()) await restartPlaybackAt(0);
  else resetPlaybackCounters();
}
