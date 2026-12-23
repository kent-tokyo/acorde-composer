const notes = [
  { id: 'n1', label: 'C4', left: 8, top: 28 },
  { id: 'n2', label: 'D4', left: 18, top: 22 },
  { id: 'n3', label: 'E4', left: 28, top: 16 },
  { id: 'n4', label: 'G4', left: 39, top: 4 },
  { id: 'n5', label: 'E4', left: 50, top: 16 },
  { id: 'n6', label: 'D4', left: 61, top: 22 },
  { id: 'n7', label: 'C4', left: 72, top: 28 },
  { id: 'n8', label: 'G3', left: 84, top: 40 },
];
const history = { past: [], future: [] };
const scoreCommands = [];
let currentScore = null;
let selectedAddress = null;
let activePartIndex = 0;
let activeVoiceIndex = 0;
let partViewOnly = false;
let toolMode = 'select';
let hairpinStart = null;
let ottavaStart = null;
let pedalStart = null;
let audioContext = null;
const audioBackend = new window.AcordeAudioBackend();
let playbackTimer = null;
let playbackFrame = null;
let scheduledEvents = [];
let playbackEventCursor = 0;
const playbackNoteByAddress = new Map();
let playbackDuration = 0;
let loopEnabled = false;
let selectedRange = null;
let slurStart = null;
let positionTimer = null;
let dirty = false;
// Notation of the opened file that saving would drop (see lib/fidelity.cjs).
let openedLosses = [];
let autosaveTimer = null;
let lastDiagnosticsReport = null;
let midiInput = null;
let audioDeviceChangeBound = false;
let scoreZoom = 1;
let omrReviewProposal = null;
let omrReviewItems = [];
const LEGACY_AUTOSAVE_KEY = 'acorde-composer.autosave.v1';
const draftStore = window.AcordeDraftStore.createDraftStore({
  indexedDB: window.indexedDB,
  storage: {
    getItem: (key) => storedValue(key),
    setItem: (key, value) => {
      if (!storeValue(key, value)) throw new Error('Draft storage is unavailable');
    },
  },
  session: crypto.randomUUID(),
});
const MIXER_KEY = 'acorde-composer.mixer.v1';
const ACCESSIBILITY_KEY = 'acorde-composer.accessibility.v1';
const PRINT_SETTINGS_KEY = 'acorde-composer.print-settings.v1';
const LAYOUT_DENSITY_KEY = 'acorde-composer.layout-density.v1';
const LANGUAGE_KEY = 'acorde-composer.language.v1';
const WORKSPACE_KEY = 'acorde-composer.workspace.v1';
const CUSTOM_WORKSPACES_KEY = 'acorde-composer.custom-workspaces.v1';
const SHORTCUTS_KEY = 'acorde-composer.shortcuts.v1';
let workspacePersistenceReady = false;
let customWorkspaces = {};
let contextTarget = null;
let viewportRenderTimer = null;
let viewportRenderWidth = null;
const renderCoordinator = new window.AcordeRenderCoordinator.RenderCoordinator();
const safeStorage = window.AcordeSafeStorage;
function browserStorage() {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}
function storedValue(key, fallback = null) {
  return safeStorage?.read(browserStorage(), key, fallback) ?? fallback;
}
function storedJson(key, fallback = null) {
  return safeStorage?.readJson(browserStorage(), key, fallback) ?? fallback;
}
function storeValue(key, value) {
  return safeStorage?.write(browserStorage(), key, value) === true;
}
function storeJson(key, value) {
  return safeStorage?.writeJson(browserStorage(), key, value) === true;
}
function removeStoredValue(key) {
  return safeStorage?.remove(browserStorage(), key) === true;
}
customWorkspaces = storedJson(CUSTOM_WORKSPACES_KEY, {});
if (!customWorkspaces || typeof customWorkspaces !== 'object' || Array.isArray(customWorkspaces)) customWorkspaces = {};
let language = LANGUAGE_COPY[storedValue(LANGUAGE_KEY)] ? storedValue(LANGUAGE_KEY) : 'en';
const aiProposal = {
  type: 'batch',
  label: 'AI proposal',
  commands: [
    { type: 'add_note', part_index: 0, staff_index: 0, measure_index: 0, voice: 0, position: 4, pitch: { step: 'C', octave: 3, alter: 0 }, duration: 'Quarter', dot_count: 0, is_rest: false },
    { type: 'add_note', part_index: 0, staff_index: 0, measure_index: 0, voice: 0, position: 5, pitch: { step: 'G', octave: 3, alter: 0 }, duration: 'Quarter', dot_count: 0, is_rest: false },
    { type: 'add_note', part_index: 0, staff_index: 0, measure_index: 0, voice: 0, position: 6, pitch: { step: 'C', octave: 4, alter: 0 }, duration: 'Quarter', dot_count: 0, is_rest: false },
  ],
};
const $ = (id) => document.getElementById(id);
let shortcutOverrides = window.AcordeCommandRegistry?.normalizeShortcutOverrides(storedJson(SHORTCUTS_KEY, {})) || {};
let layoutDensity = window.AcordeRenderPolicy?.normalizeDensity(storedValue(LAYOUT_DENSITY_KEY)) || 'adaptive';
const ENGINE_DURATIONS = Object.freeze({ whole: 'Whole', half: 'Half', quarter: 'Quarter', eighth: 'Eighth', sixteenth: 'Sixteenth', thirtysecond: 'ThirtySecond', sixtyfourth: 'SixtyFourth' });
function engineDuration(value) {
  return ENGINE_DURATIONS[String(value || '').toLowerCase()] || 'Quarter';
}
const basePlaybackPosition = window.acorde.playbackPosition;
let playbackPositionInFlight = false;
window.acorde.playbackPosition = async (...args) => {
  if (playbackPositionInFlight) return null;
  playbackPositionInFlight = true;
  try {
    return await basePlaybackPosition(...args);
  } finally {
    playbackPositionInFlight = false;
  }
};
document.querySelector('.left-rail')?.setAttribute('aria-label', 'Notation panels');
document.querySelector('.editor')?.setAttribute('aria-label', 'Score editor');
document.querySelector('.right-panel')?.setAttribute('aria-label', 'Acorde tools panel');
document.querySelectorAll('dialog').forEach((dialog) => {
  const heading = dialog.querySelector('h2');
  if (!heading) return;
  heading.id ||= `${dialog.id}-title`;
  dialog.setAttribute('aria-labelledby', heading.id);
});

const storedMixer = storedJson(MIXER_KEY);
let mixerState = window.AcordeMixerState.normalize(storedMixer || { soundfont: window.AcordeAudioProfile.fallback() });
let mixerSnapshot = '';
audioBackend.outputDeviceId = mixerState.outputDeviceId || null;
let accessibilityState = { reducedMotion: false, highContrast: false };
accessibilityState = { ...accessibilityState, ...storedJson(ACCESSIBILITY_KEY, {}) };
function applyAccessibilityPreferences() {
  document.documentElement.classList.toggle('reduced-motion', Boolean(accessibilityState.reducedMotion));
  document.documentElement.classList.toggle('high-contrast', Boolean(accessibilityState.highContrast));
}
function saveAccessibilityPreferences() {
  storeJson(ACCESSIBILITY_KEY, accessibilityState);
  applyAccessibilityPreferences();
}
applyAccessibilityPreferences();
applyLanguage();

function renderNotes() {
  $('notes').innerHTML = notes.map((note) => `<button class="note" data-note-id="${note.id}" style="left:${note.left}%;top:${note.top}%" title="${note.label}"><span></span></button>`).join('');
  document.querySelectorAll('.note').forEach((el) =>
    el.addEventListener('click', () => {
      document.querySelectorAll('.note').forEach((item) => item.classList.remove('selected'));
      el.classList.add('selected');
    }),
  );
}
let applicationMenuStateSnapshot = '';
const SELECTION_REQUIRED_IDS = [
  'lyric-button',
  'chord-button',
  'rehearsal-button',
  'measure-tempo-button',
  'navigation-button',
  'volta-button',
  'expression-button',
  'cue-button',
  'note-head-button',
  'fingering-button',
  'string-number-button',
  'technique-button',
  'arpeggio-button',
  'trill-button',
  'technique-text-button',
  'stem-button',
  'multi-rest-button',
  'page-break-button',
  'system-break-button',
];
['undo-button', 'redo-button'].forEach((id) => {
  const button = $(id);
  button?.setAttribute('aria-label', id === 'undo-button' ? 'Undo' : 'Redo');
  button?.setAttribute('title', id === 'undo-button' ? 'Undo' : 'Redo');
});
updateSaveStatus('saved');
window.addEventListener('beforeunload', (event) => {
  if (dirty) {
    persistAutosave();
    event.preventDefault();
    event.returnValue = '';
  }
  if (midiInput) midiInput.onmidimessage = null;
  audioBackend.dispose();
});
installMetadataFields();
installInstrumentApply();

renderNotes();
installActivePartControls();
installPartGroupControl();
const staffSelector = document.createElement('select');
staffSelector.id = 'staff-select';
staffSelector.setAttribute('aria-label', 'Active staff');
$('score-meta').insertBefore(staffSelector, $('mixer-button'));
staffSelector.addEventListener('change', updateScoreHeader);
refreshStaffSelector();
const partViewButton = document.createElement('button');
partViewButton.id = 'part-view-button';
partViewButton.className = 'quiet';
partViewButton.textContent = 'Part View';
partViewButton.setAttribute('aria-pressed', 'false');
$('score-meta').insertBefore(partViewButton, $('mixer-button'));
partViewButton.addEventListener('click', () => {
  partViewOnly = !partViewOnly;
  applyPartView();
});
installPartExport();
installPartMidiExport();
installAbcExport();
installPresentationControls();
installPrintSettingsPersistence();
$('page-layout-apply')?.addEventListener('click', applyPageSettings);
$('layout-density-apply')?.addEventListener('click', async () => {
  await applyLayoutDensity($('layout-density-select')?.value);
  $('layout-density-dialog')?.close();
});
installSingleSvgExport();
installPdfRenderDiagnostics();
window.addEventListener('score-changed', syncEditorAfterScoreChange);
updateZoom();
let recoverableDrafts = [];
offerRecovery();
function userFacingError(error) {
  const message = String(error?.message || error || 'Unknown error');
  if (message.includes('acorde engine stopped')) {
    updateEngineIndicator('unavailable');
    return 'acorde engineを起動できませんでした。ページを再読み込みしてもう一度お試しください。';
  }
  return message;
}
function updateEngineIndicator(state) {
  const badge = document.querySelector('.engine-badge');
  if (!badge) return;
  const label = badge.querySelector('small');
  const pulse = badge.querySelector('.pulse');
  const labels = { checking: 'Checking… · v3.4.0', ready: 'Ready · v3.4.0', unavailable: 'Unavailable · reload page' };
  badge.setAttribute('role', 'status');
  badge.setAttribute('aria-label', 'acorde engine status');
  badge.setAttribute('aria-live', 'polite');
  if (label) label.textContent = labels[state] || labels.checking;
  badge.dataset.state = state;
  pulse?.classList.toggle('error', state === 'unavailable');
}
document.addEventListener('keydown', (event) => {
  if (event.target.matches('textarea, input, select') || event.metaKey || event.ctrlKey || event.altKey) return;
  if (event.key === 'ArrowUp') {
    event.preventDefault();
    transposeSelected(1);
  }
  if (event.key === 'ArrowDown') {
    event.preventDefault();
    transposeSelected(-1);
  }
  if (event.key === 'ArrowLeft') {
    event.preventDefault();
    navigateSelection(-1, null, event.shiftKey);
  }
  if (event.key === 'ArrowRight') {
    event.preventDefault();
    navigateSelection(1, null, event.shiftKey);
  }
  if (event.key === 'Home') {
    event.preventDefault();
    navigateSelection(0, 'first', event.shiftKey);
  }
  if (event.key === 'End') {
    event.preventDefault();
    navigateSelection(0, 'last', event.shiftKey);
  }
});
document.addEventListener('pointerdown', (event) => {
  if (event.button === 0) contextTarget = null;
});
document.addEventListener('keydown', (event) => {
  if (event.target.matches('.shortcut-binding-input') || (event.target.matches('textarea, input, select') && !/^F(?:8|9|10)$/.test(event.key))) return;
  const platform = navigator.platform.includes('Mac') ? 'darwin' : 'default';
  const command = window.AcordeCommandRegistry?.commandForKeyboardEvent(event, platform, shortcutOverrides);
  if (!command) return;
  event.preventDefault();
  dispatchApplicationMenuCommand(command);
});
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
  try {
    await applyCommand(aiProposal, 'ApplyAI');
    $('apply-button').textContent = 'Applied ✓';
    $('apply-button').disabled = true;
    $('reject-button').disabled = true;
  } catch (error) {
    uiAlert(`提案を適用できませんでした: ${userFacingError(error)}`);
  }
});
$('reject-button').addEventListener('click', () => {
  $('suggestion').classList.add('hidden');
  $('apply-button').disabled = false;
  $('apply-button').textContent = 'Apply reviewed changes';
});
$('undo-button').addEventListener('click', async () => {
  try {
    currentScore = await window.acorde.undo();
    await renderAndUpdateCurrentScore();
    history.future.push(history.past.pop());
    scoreCommands.pop();
    $('apply-button').textContent = 'Preview & apply';
    $('apply-button').disabled = false;
    updateHistory();
  } catch (error) {
    uiAlert(`元に戻せませんでした: ${userFacingError(error)}`);
  }
});
$('redo-button').addEventListener('click', async () => {
  try {
    currentScore = await window.acorde.redo();
    await renderAndUpdateCurrentScore();
    history.past.push(history.future.pop());
    scoreCommands.push(history.past.at(-1));
    updateHistory();
  } catch (error) {
    uiAlert(`やり直せませんでした: ${userFacingError(error)}`);
  }
});
$('duration-select').addEventListener('change', async () => {
  if (!currentScore || !selectedAddress) return;
  const { part, staff, measure, voice, note } = selectedAddress;
  try {
    await applyCommand(
      {
        type: 'set_duration',
        part_index: part,
        staff_index: staff,
        measure_index: measure,
        voice,
        note_index: note,
        duration: engineDuration($('duration-select').value),
        dot_count: $('dot-toggle').checked ? 1 : 0,
      },
      'SetDuration',
    );
  } catch (error) {
    uiAlert(`音価を変更できませんでした: ${userFacingError(error)}`);
  }
});
$('dot-toggle').addEventListener('change', async () => {
  if (!currentScore || !selectedAddress) return;
  const { part, staff, measure, voice, note } = selectedAddress;
  try {
    await applyCommand(
      {
        type: 'set_duration',
        part_index: part,
        staff_index: staff,
        measure_index: measure,
        voice,
        note_index: note,
        duration: engineDuration($('duration-select').value),
        dot_count: $('dot-toggle').checked ? 1 : 0,
      },
      'SetDot',
    );
  } catch (error) {
    uiAlert(`付点を変更できませんでした: ${userFacingError(error)}`);
  }
});
const TUPLET_MENU_PRESETS = Object.freeze({ 2: '2:3', 3: '3:2', 4: '4:3', 5: '5:4', 6: '6:4', 7: '7:4', 8: '8:6', 9: '9:8' });
$('tuplet-select').addEventListener('change', () => applyTupletValue($('tuplet-select').value));
$('dynamic-select').addEventListener('change', async () => {
  if (!currentScore || !selectedAddress || $('dynamic-select').value === '') return;
  const { part, staff, measure, voice, note } = selectedAddress;
  const value = $('dynamic-select').value;
  try {
    await applyCommand({ type: 'set_dynamic', part_index: part, staff_index: staff, measure_index: measure, voice, note_index: note, dynamic: value === 'clear' ? null : value }, 'SetDynamic');
  } catch (error) {
    uiAlert(`強弱記号を変更できませんでした: ${userFacingError(error)}`);
  } finally {
    $('dynamic-select').value = value === 'clear' ? '' : value;
  }
});
$('grace-select').addEventListener('change', async () => {
  if (!currentScore || !selectedAddress || $('grace-select').value === '') return;
  const { part, staff, measure, voice, note } = selectedAddress;
  const value = $('grace-select').value;
  try {
    await applyCommand(
      { type: 'set_grace', part_index: part, staff_index: staff, measure_index: measure, voice, note_index: note, is_grace: value !== 'clear', slash: value === 'acciaccatura' },
      'SetGrace',
    );
  } catch (error) {
    uiAlert(`装飾音を変更できませんでした: ${userFacingError(error)}`);
  } finally {
    $('grace-select').value = value === 'clear' ? '' : value;
  }
});
$('lyric-button').addEventListener('click', async () => {
  if (!currentScore || !selectedAddress) return;
  const { part, staff, measure, voice, note } = selectedAddress;
  const item = currentScore.parts?.[part]?.staves?.[staff]?.measures?.[measure]?.voices?.[voice]?.[note];
  const text = await uiPrompt('Lyric syllable', item?.lyric?.text || '');
  if (text === null) return;
  try {
    await applyCommand(
      { type: 'set_lyric', part_index: part, staff_index: staff, measure_index: measure, voice, note_index: note, lyric: text.trim() ? { text: text.trim(), syllabic: 'single' } : null },
      'SetLyric',
    );
  } catch (error) {
    uiAlert(`歌詞を変更できませんでした: ${userFacingError(error)}`);
  }
});
$('chord-button').addEventListener('click', async () => {
  if (!currentScore || !selectedAddress) return;
  const { part, staff, measure, voice, note } = selectedAddress;
  const item = currentScore.parts?.[part]?.staves?.[staff]?.measures?.[measure]?.voices?.[voice]?.[note];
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
  try {
    await applyCommand(
      { type: 'set_chord_symbol', part_index: part, staff_index: staff, measure_index: measure, voice, note_index: note, chord: root ? { root, kind, bass: null } : null },
      'SetChordSymbol',
    );
  } catch (error) {
    uiAlert(`コード記号を変更できませんでした: ${userFacingError(error)}`);
  }
});
$('rehearsal-button').addEventListener('click', async () => {
  if (!currentScore || !selectedAddress) return;
  const measure = selectedAddress.measure;
  const current = currentScore.parts?.[selectedAddress.part]?.staves?.[selectedAddress.staff]?.measures?.[measure]?.rehearsal || '';
  const text = await uiPrompt(`Rehearsal mark for measure ${measure + 1}`, current);
  if (text === null) return;
  try {
    await applyCommand({ type: 'set_rehearsal_mark', measure_index: measure, text: text.trim() || null }, 'SetRehearsalMark');
  } catch (error) {
    uiAlert(`リハーサルマークを変更できませんでした: ${userFacingError(error)}`);
  }
});
$('measure-tempo-button').addEventListener('click', async () => {
  if (!currentScore || !selectedAddress) return;
  const measure = selectedAddress.measure;
  const current = currentScore.parts?.[selectedAddress.part]?.staves?.[selectedAddress.staff]?.measures?.[measure]?.tempo || '';
  const value = await uiPrompt(`Tempo BPM for measure ${measure + 1} (blank clears override)`, current ? String(current) : '');
  if (value === null) return;
  const bpm = value.trim() ? Number(value) : null;
  if (bpm !== null && (!Number.isInteger(bpm) || bpm < 1 || bpm > 400)) return uiAlert('テンポは1〜400の整数で入力してください。');
  try {
    await applyCommand({ type: 'set_tempo_at_measure', measure_index: measure, bpm }, 'SetTempoAtMeasure');
  } catch (error) {
    uiAlert(`小節テンポを変更できませんでした: ${userFacingError(error)}`);
  }
});
$('accidental-select').addEventListener('change', async () => {
  if (!currentScore || !selectedAddress || $('accidental-select').value === '') return;
  const { part, staff, measure, voice, note } = selectedAddress;
  const item = currentScore.parts?.[part]?.staves?.[staff]?.measures?.[measure]?.voices?.[voice]?.[note];
  const pitch = item?.pitches?.[0];
  if (!pitch || item.is_rest) {
    $('accidental-select').value = '';
    return;
  }
  try {
    await applyCommand(
      { type: 'add_pitch', part_index: part, staff_index: staff, measure_index: measure, voice, note_index: note, pitch: { ...pitch, alter: Number($('accidental-select').value) } },
      'SetAccidental',
    );
  } catch (error) {
    uiAlert(`臨時記号を変更できませんでした: ${userFacingError(error)}`);
  } finally {
    $('accidental-select').value = '';
  }
});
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
  if (!currentScore || !selectedAddress || !$('articulation-select').value) return;
  const { part, staff, measure, voice, note } = selectedAddress;
  let articulation = $('articulation-select').value;
  try {
    articulation = JSON.parse(articulation);
  } catch {}
  try {
    await applyCommand({ type: 'toggle_articulation', part_index: part, staff_index: staff, measure_index: measure, voice, note_index: note, articulation }, 'ToggleArticulation');
  } catch (error) {
    uiAlert(`アーティキュレーションを変更できませんでした: ${userFacingError(error)}`);
  } finally {
    $('articulation-select').value = '';
  }
});
let highlightedPlaybackNote = null;
let highlightedPlaybackAddress = null;
const selectionPlayButton = document.createElement('button');
selectionPlayButton.id = 'selection-play-button';
selectionPlayButton.className = 'transport-button small';
selectionPlayButton.textContent = 'Selection';
selectionPlayButton.title = 'Select a measure range first';
selectionPlayButton.disabled = true;
$('play-button').after(selectionPlayButton);
const shortcutList = document.querySelector('#shortcuts-dialog dl');
if (shortcutList) {
  const entries = [
    ['H', 'Hairpin tool'],
    ['Space', 'Play / stop'],
  ];
  entries.forEach(([termText, descriptionText]) => {
    if ([...shortcutList.querySelectorAll('dt')].some((item) => item.textContent === termText)) return;
    const term = document.createElement('dt');
    term.textContent = termText;
    const description = document.createElement('dd');
    description.textContent = descriptionText;
    shortcutList.append(term, description);
  });
}
installShortcutEditor();
renderShortcutEditor();
let playbackStartInFlight = false;
let playbackOffset = 0;
let playbackSelection = null;
let playbackStartedAt = null;
$('play-button').addEventListener('click', async () => {
  if ($('play-button').classList.contains('playing')) stopPlayback();
  else {
    try {
      await startPlayback();
    } catch (error) {
      stopPlayback();
      uiAlert(`再生できませんでした: ${userFacingError(error)}`);
    }
  }
});
const playButton = $('play-button');
playButton?.setAttribute('aria-label', 'Play or stop score');
const loopButton = $('loop-button');
loopButton?.setAttribute('aria-label', 'Toggle loop playback');
$('loop-button').addEventListener('click', () => {
  loopEnabled = !loopEnabled;
  $('loop-button').classList.toggle('active', loopEnabled);
  $('loop-button').title = loopEnabled && selectedRange ? `Loop measures ${selectedRange[0] + 1}–${selectedRange[1] + 1}` : 'Loop';
});
selectionPlayButton.addEventListener('click', async () => {
  if (!selectedRange) return;
  try {
    await startPlayback(0, selectedRange);
  } catch (error) {
    stopPlayback();
    uiAlert(`選択範囲を再生できませんでした: ${userFacingError(error)}`);
  }
});
$('transport-track').addEventListener('click', async (event) => {
  if (!currentScore || !playbackDuration) return;
  const rect = event.currentTarget.getBoundingClientRect();
  const offset = playbackDuration * Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width));
  try {
    await startPlayback(offset);
  } catch (error) {
    stopPlayback();
    uiAlert(`シークできませんでした: ${userFacingError(error)}`);
  }
});
const panelTabs = [...document.querySelectorAll('.panel-tab:not([data-panel="properties"])')];
panelTabs.forEach((tab, index) => {
  tab.setAttribute('role', 'tab');
  tab.setAttribute('aria-controls', `${tab.dataset.panel}-panel`);
  tab.setAttribute('aria-keyshortcuts', 'ArrowLeft ArrowRight Home End');
  tab.setAttribute('aria-selected', String(tab.classList.contains('active')));
  tab.tabIndex = tab.classList.contains('active') ? 0 : -1;
  tab.addEventListener('click', () => {
    panelTabs.forEach((item) => {
      item.classList.remove('active');
      item.setAttribute('aria-selected', 'false');
      item.tabIndex = -1;
    });
    tab.classList.add('active');
    tab.setAttribute('aria-selected', 'true');
    tab.tabIndex = 0;
    ['ai', 'omr'].forEach((name) => $(`${name}-panel`)?.classList.toggle('hidden', tab.dataset.panel !== name));
    syncApplicationMenuState();
  });
  tab.addEventListener('keydown', (event) => {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? panelTabs.length - 1 : (index + (event.key === 'ArrowRight' ? 1 : -1) + panelTabs.length) % panelTabs.length;
    panelTabs[next].focus();
    panelTabs[next].click();
  });
});
const panelTabList = document.querySelector('.panel-tabs');
if (panelTabList) panelTabList.setAttribute('role', 'tablist');
panelTabs.forEach((tab) => {
  const panel = $(tab.getAttribute('aria-controls'));
  tab.id = `${tab.dataset.panel}-tab`;
  if (panel) {
    panel.setAttribute('role', 'tabpanel');
    panel.setAttribute('aria-labelledby', tab.id);
    panel.tabIndex = 0;
  }
});
$('undo-button').addEventListener('click', () => markDirty());
$('redo-button').addEventListener('click', () => markDirty());
selectTool('select');
$('open-button').addEventListener('click', async () => {
  if (dirty && !(await uiConfirm('Discard unsaved changes and open another score?'))) return;
  try {
    const result = await window.acorde.openScore();
    if (result) applyOpenedScoreResult(result);
  } catch (error) {
    uiAlert(`楽譜を読み込めませんでした: ${userFacingError(error)}`);
  }
});
$('recent-files-button').addEventListener('click', async () => {
  if (dirty && !(await uiConfirm('Discard unsaved changes and open a recent score?'))) return;
  try {
    const items = await window.acorde.recentFiles();
    if (!items.length) return uiAlert('最近使ったファイルはありません。');
    const choice = await uiPrompt(items.map((item, index) => `${index + 1}. ${item.name}`).join('\n'), '1');
    const index = Number(choice) - 1;
    if (!Number.isInteger(index) || index < 0 || index >= items.length) return;
    await openRecentScoreAt(index, false);
  } catch (error) {
    uiAlert(`最近使った楽譜を開けませんでした: ${userFacingError(error)}`);
  }
});
$('save-button').addEventListener('click', () => saveCurrentDocument(false));
$('midi-save-button').addEventListener('click', async () => {
  if (!currentScore) return uiAlert('先に楽譜を開いてください。');
  try {
    const report = await window.acorde.serializeMidiReport(currentScore);
    showDiagnostics(report);
    const saved = await window.acorde.saveMidi({ suggestedName: 'morning-sketch.mid', data: report.output });
    if (saved) $('file-name').textContent = saved.split('/').pop();
  } catch (error) {
    uiAlert(`MIDIを書き出せませんでした: ${userFacingError(error)}`);
  }
});
$('recover-button').addEventListener('click', async () => {
  try {
    openedLosses = [];
    const draft = recoverableDrafts[Number($('recovery-version').value) || 0];
    if (!draft?.score) throw new Error('Saved draft is unavailable');
    currentScore = await window.acorde.loadScore(draft.score);
    resetArrangement();
    window.acorde.detachDocument();
    selectedAddress = null;
    selectedRange = null;
    updateScoreHeader();
    await renderAndUpdateCurrentScore();
    $('file-name').textContent = 'Recovered draft';
    history.past.length = 0;
    history.future.length = 0;
    scoreCommands.length = 0;
    updateHistory();
    $('recovery').classList.add('hidden');
    revealQuickStartAfterRecovery();
    markDirty();
    persistAutosave();
    draftStore.discard([draft.session]).catch(() => {});
    removeStoredValue(LEGACY_AUTOSAVE_KEY);
  } catch (error) {
    uiAlert(`下書きを復旧できませんでした: ${userFacingError(error)}`);
  }
});
$('discard-recovery').addEventListener('click', () => {
  removeStoredValue(LEGACY_AUTOSAVE_KEY);
  draftStore.discard(recoverableDrafts.map((draft) => draft.session)).catch(() => {});
  $('recovery').classList.add('hidden');
  revealQuickStartAfterRecovery();
});
$('omr-button').addEventListener('click', async () => {
  try {
    const input = await window.acorde.chooseOmrInput();
    if (!input) return;
    $('drop-zone').classList.add('processing');
    $('drop-zone').querySelector('strong').textContent = input.usable ? `${input.inputFormat.toUpperCase()} ready for review` : `OMR input unavailable (${input.reason})`;
    $('drop-zone').querySelector('span').textContent = input.usable ? `${input.path} · connect an approved OMR provider to create a draft` : 'Choose a bounded PNG, JPG, or PDF file';
    renderOmrReviewQueue();
  } catch (error) {
    $('drop-zone').querySelector('strong').textContent = `OMR input unavailable (${userFacingError(error)})`;
  }
});
$('omr-review-filter')?.addEventListener('change', renderOmrReviewQueue);
window.addEventListener('omr-proposal-ready', async (event) => {
  if (!event.detail) return;
  try {
    const result = await loadOmrReviewProposal(event.detail);
    if (!result.usable) $('omr-review-summary').textContent = `Proposal unavailable: ${result.diagnostics.join(', ')}`;
  } catch (error) {
    $('omr-review-summary').textContent = `Review queue unavailable: ${userFacingError(error)}`;
  }
});
$('new-button').addEventListener('click', async () => {
  if (dirty && !(await uiConfirm('Discard unsaved changes and create a new score?'))) return;
  try {
    const result = await window.acorde.newScore();
    openedLosses = [];
    resetArrangement();
    currentScore = result.score;
    selectedAddress = null;
    selectedRange = null;
    history.past.length = 0;
    history.future.length = 0;
    scoreCommands.length = 0;
    updateHistory();
    updateScoreHeader();
    showDiagnostics(result.report);
    commitRenderedScore(result.svg);
    $('file-name').textContent = 'Untitled score';
    clearDirty();
  } catch (error) {
    uiAlert(`新規譜面を作成できませんでした: ${userFacingError(error)}`);
  }
});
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
  try {
    const saved = await window.acorde.saveSupportBundle({ suggestedName: 'acorde-support-bundle.json', diagnostics: [lastDiagnosticsReport] });
    if (saved) $('file-name').textContent = saved.split(/[\\/]/).pop();
  } catch (error) {
    uiAlert(`support bundleを書き出せませんでした: ${userFacingError(error)}`);
  }
});
$('shortcuts-button').addEventListener('click', () => {
  renderShortcutEditor();
  $('shortcuts-dialog').showModal();
});
$('template-button').addEventListener('click', () => $('template-dialog').showModal());
$('template-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  if (event.submitter?.value === 'cancel') {
    $('template-dialog').close();
    return;
  }
  if (dirty && !(await uiConfirm('Discard unsaved changes and create a new score?'))) return;
  try {
    const result = await window.acorde.newScore($('template-select').value, newScoreTemplateOptions());
    openedLosses = [];
    resetArrangement();
    currentScore = result.score;
    selectedAddress = null;
    selectedRange = null;
    activePartIndex = 0;
    activeVoiceIndex = 0;
    history.past.length = 0;
    history.future.length = 0;
    scoreCommands.length = 0;
    updateHistory();
    updateScoreHeader();
    showDiagnostics(result.report);
    commitRenderedScore(result.svg);
    $('file-name').textContent = 'Untitled score';
    $('template-dialog').close();
    clearDirty();
    await applyNewScoreSetup();
  } catch (error) {
    uiAlert(`テンプレートから新規譜面を作成できませんでした: ${userFacingError(error)}`);
  }
});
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
  try {
    await applyCommand({ type: 'add_measure', after_index: currentScore.parts[0].staves[0].measures.length - 1 }, 'AddMeasure');
  } catch (error) {
    uiAlert(`小節を追加できませんでした: ${userFacingError(error)}`);
  }
});
$('delete-measure-button').addEventListener('click', async () => {
  if (!currentScore) return;
  const count = currentScore.parts[0].staves[0].measures.length;
  if (count <= 1) return;
  try {
    await applyCommand({ type: 'delete_measure', measure_index: count - 1 }, 'DeleteMeasure');
  } catch (error) {
    uiAlert(`小節を削除できませんでした: ${userFacingError(error)}`);
  }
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
  try {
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
  } catch (error) {
    uiAlert(`スコア設定を変更できませんでした: ${userFacingError(error)}`);
  }
});
$('select-tool').addEventListener('click', () => selectTool('select'));
$('note-tool').addEventListener('click', () => selectTool(toolMode === 'note' ? 'select' : 'note'));
$('rest-tool').addEventListener('click', () => selectTool('rest'));
$('slur-tool').addEventListener('click', () => selectTool('slur'));
$('tie-tool').addEventListener('click', () => selectTool('tie'));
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
groupAdvancedNotationControls();
installRepeatControls();
installNavigationControls();
installExpressionControls();
installTextStyleEditor();
installNoteAppearanceControls();
installGuitarControls();
installOrnamentControls();
installAdvancedNotationControls();
installTechniqueTextControl();
installOttavaControl();
installStemControl();
installPedalControl();
installLayoutControls();
installMidiInputControl();
groupScoreMetaControls();
installMuseScoreWorkspaceLayout();
installFocusCycle();
restoreWorkspaceState();
installAdaptiveViewportRendering();
installQuickStartGuide();
updateSoundfontIndicator(mixerState.soundfont.path ? 'configured' : 'fallback');
updateEngineIndicator('checking');
window.acorde.inspectEngine?.().then(
  () => updateEngineIndicator('ready'),
  () => updateEngineIndicator('unavailable'),
);
installUiSemantics();
window.acorde.onMenuCommand?.(dispatchApplicationMenuCommand);
installNewScoreDialog();
installExportDialog();
showStartingScore();
// MuseScore Studio Edit/Add/Format/Tools measure operations. Command construction lives in
// score-editing.js; work larger than Acorde's 64-operation batch limit is applied in
// consecutive batches.
const scoreEditing = window.AcordeScoreEditing;
let arrangeSource = null;
const arrangeDialog = window.AcordeArrange.install({
  document,
  host: window.acorde,
  getScore: () => currentScore,
  stop: () => stopPlayback(),
  preview: async (score) => {
    const context = await audioBackend.resume();
    audioBackend.setMasterControls(mixerState.master);
    const events = await window.acorde.playbackEvents(score, { bpm: Number($('bpm-select').value) || null });
    audioBackend.schedule(
      events.filter((item) => !item.is_metronome),
      context.currentTime + 0.1,
    );
  },
  apply: async (score) => {
    const source = currentScore;
    await replaceScore(score);
    arrangeSource = { source, arranged: currentScore };
  },
  revert: async () => {
    if (!arrangeSource) return;
    const { source, arranged } = arrangeSource;
    arrangeSource = null;
    await replaceScore(window.AcordeArrange.removeAccompaniment(currentScore, source, arranged));
  },
});
$('arrange-button').addEventListener('click', async () => {
  try {
    if (!(await arrangeDialog.open())) uiAlert('先に楽譜を開いてください。');
  } catch (error) {
    uiAlert(`伴奏の準備に失敗しました: ${userFacingError(error)}`);
  }
});
// Stopping (or any other playback) clears onPlaybackEnd, which ends practice.
var onPlaybackEnd = null;
const practiceDialog = window.AcordePractice.install({ document, storage: { read: (key) => storedValue(key), write: (key, value) => storeValue(key, value) } });
$('practice-settings-button').addEventListener('click', () => practiceDialog.open());
// Passes played through in the running session, written to the history on stop.
let practiceRun = null;
$('practice-button').addEventListener('click', async () => {
  const running = $('practice-button').classList.contains('active');
  stopPlayback();
  $('practice-button').textContent = '練習';
  const measures = currentScore?.parts?.[0]?.staves?.[0]?.measures;
  if (!running && measures?.length) {
    const range = selectedRange || [0, measures.length - 1];
    practiceRun = { name: $('file-name')?.textContent?.trim() || 'score', measures: `${range[0] + 1}〜${range[1] + 1}小節`, passes: 0, reached: 0 };
    await practicePass(range, 0);
  }
});
