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
// The graded practice pass in progress: what to play, and what was played.
let practiceTake = null;
const playbackNoteByAddress = new Map();
let playbackDuration = 0;
let loopEnabled = false;
let selectedRange = null;
let slurStart = null;
let positionTimer = null;
let dirty = false;
// Counts the changes to the score, to notice edits made while it was being saved.
let editRevision = 0;
// Which file the host writes on Save, for the score on screen (createDocumentSession).
let currentDocumentId = null;
// Notation of the opened file that saving would drop (see lib/fidelity.cjs).
let openedLosses = [];
// Resolves once the opened file has been compared with what saving would write.
let openedLossCheck = null;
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
  locks: navigator.locks,
});
const MIXER_KEY = 'acorde-composer.mixer.v1';
const ACCESSIBILITY_KEY = 'acorde-composer.accessibility.v1';
const PRINT_SETTINGS_KEY = 'acorde-composer.print-settings.v1';
const LAYOUT_DENSITY_KEY = 'acorde-composer.layout-density.v1';
const LANGUAGE_KEY = 'acorde-composer.language.v1';
// The acorde release the engine is built from.
const ENGINE_VERSION = '3.7.0';
const TUPLET_MENU_PRESETS = Object.freeze({ 2: '2:3', 3: '3:2', 4: '4:3', 5: '5:4', 6: '6:4', 7: '7:4', 8: '8:6', 9: '9:8' });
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
  const labels = { checking: `Checking… · v${ENGINE_VERSION}`, ready: `Ready · v${ENGINE_VERSION}`, unavailable: 'Unavailable · reload page' };
  badge.setAttribute('role', 'status');
  badge.setAttribute('aria-label', 'acorde engine status');
  badge.setAttribute('aria-live', 'polite');
  if (label) label.textContent = labels[state] || labels.checking;
  badge.dataset.state = state;
  pulse?.classList.toggle('error', state === 'unavailable');
}
bindScoreKeys();
bindSuggestionControls();
bindUndoRedoControls();
bindNoteValueControls();
bindNoteTextControls();
bindArticulationControl();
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
bindTransportControls();
installPanelTabs();
selectTool('select');
bindFileControls();
bindRecoveryControls();
bindOmrControls();
bindNewScoreButton();
bindZoomAndVoiceControls();
bindMixerControls();
bindDialogButtons();
bindTemplateForm();
bindScoreStructureControls();
$('select-tool').addEventListener('click', () => selectTool('select'));
$('note-tool').addEventListener('click', () => selectTool(toolMode === 'note' ? 'select' : 'note'));
$('rest-tool').addEventListener('click', () => selectTool('rest'));
$('slur-tool').addEventListener('click', () => selectTool('slur'));
$('tie-tool').addEventListener('click', () => selectTool('tie'));
installHairpinControls();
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
    await loadRecordedInstruments(audioBackend, score);
    const events = await window.acorde.playbackEvents(score, { bpm: Number($('bpm-select').value) || null });
    // The accompaniment preview sounds like the part it is written for.
    audioBackend.schedule(
      window.AcordeAccordion.voiced(score, events.filter((item) => !item.is_metronome), window.AcordeScoreEditing.noteBeats),
      context.currentTime + 0.1,
      { program: score.parts?.[0]?.midi_program },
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
  await attempt('伴奏の準備に失敗しました', async () => {
    if (!(await arrangeDialog.open())) uiAlert('先に楽譜を開いてください。');
  });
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
