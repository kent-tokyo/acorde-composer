const notes = [
  { id: 'n1', label: 'C4', left: 8, top: 28 }, { id: 'n2', label: 'D4', left: 18, top: 22 },
  { id: 'n3', label: 'E4', left: 28, top: 16 }, { id: 'n4', label: 'G4', left: 39, top: 4 },
  { id: 'n5', label: 'E4', left: 50, top: 16 }, { id: 'n6', label: 'D4', left: 61, top: 22 },
  { id: 'n7', label: 'C4', left: 72, top: 28 }, { id: 'n8', label: 'G3', left: 84, top: 40 },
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
const draftStore = window.AcordeDraftStore.createDraftStore({ indexedDB: window.indexedDB, storage: { getItem: (key) => storedValue(key), setItem: (key, value) => { if (!storeValue(key, value)) throw new Error('Draft storage is unavailable'); } }, session: crypto.randomUUID() });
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
function browserStorage() { try { return window.localStorage; } catch { return null; } }
function storedValue(key, fallback = null) { return safeStorage?.read(browserStorage(), key, fallback) ?? fallback; }
function storedJson(key, fallback = null) { return safeStorage?.readJson(browserStorage(), key, fallback) ?? fallback; }
function storeValue(key, value) { return safeStorage?.write(browserStorage(), key, value) === true; }
function storeJson(key, value) { return safeStorage?.writeJson(browserStorage(), key, value) === true; }
function removeStoredValue(key) { return safeStorage?.remove(browserStorage(), key) === true; }
customWorkspaces = storedJson(CUSTOM_WORKSPACES_KEY, {});
if (!customWorkspaces || typeof customWorkspaces !== 'object' || Array.isArray(customWorkspaces)) customWorkspaces = {};
const LANGUAGE_COPY = {
  en: {
    preferences: 'Application preferences', preferencesHelp: 'Choose the language used by Acorde Composer. Changes apply immediately.', language: 'Language', close: 'Close', done: 'Done',
    new: 'New', template: 'Template', open: 'Open', save: 'Save MusicXML', midi: 'Export MIDI', keyboard: 'Keyboard', preferencesButton: 'Preferences',
    select: 'Select', note: 'Note', rest: 'Rest', slur: 'Slur', tie: 'Tie', scoreSettings: 'Edit score settings', history: 'History', mixer: 'Mixer',
    voice: 'Voice', duration: 'Duration', dot: 'Dot', tuplet: 'Tuplet', dynamic: 'Dynamic', grace: 'Grace note', accidental: 'Accidental', articulation: 'Articulation',
    scoreSettingsTitle: 'Score settings', accessibility: 'Accessibility', reduceMotion: 'Reduce animation and motion', highContrast: 'High contrast notation', apply: 'Apply changes', cancel: 'Cancel',
    saved: 'Saved', unsaved: 'Unsaved changes', saving: 'Saving…', saveFailed: 'Save failed', pageSettings: 'Page settings', layoutDensity: 'Layout density', pageSize: 'Page size', orientation: 'Orientation', margins: 'Margins', adaptive: 'Adaptive to window', measuresPerSystem: 'measures per system',
    palettes: 'Palettes', instruments: 'Instruments', layout: 'Layout', properties: 'Properties', paletteSearch: 'Search palettes', instrumentHelp: 'Manage parts, staves, instruments, and MIDI input.', propertyHelp: 'Select a note or rest to edit its properties.', selection: 'Selection', score: 'Score', dotted: 'Dotted', stem: 'Stem', fingering: 'Fingering', stringNumber: 'String number', scoreProperties: 'Project properties…', pageSettingsAction: 'Page settings…', textStyle: 'Text style…', editHistory: 'Edit history', modeHome: 'Home', modeScore: 'Score', modePublish: 'Publish', parts: 'Parts', partView: 'Part view', timeline: 'Timeline', piano: 'Piano', navigator: 'Navigator', theme: 'Theme', homeTitle: 'Create and open scores', homeLead: 'Start from a template or continue a local score.', newScore: 'New score', openScore: 'Open score', continueEditing: 'Continue editing', recentScores: 'Recent scores', browse: 'Open other…', publishTitle: 'Export the current score', publishLead: 'Create notation, exchange, and playback files from one place.', backToScore: 'Back to score',
  },
  ja: {
    preferences: 'アプリの環境設定', preferencesHelp: 'Acorde Composerで使用する言語を選択します。変更はすぐに反映されます。', language: '言語', close: '閉じる', done: '完了',
    new: '新規', template: 'テンプレート', open: '開く', save: 'MusicXMLを保存', midi: 'MIDIを書き出す', keyboard: 'キーボード', preferencesButton: '環境設定',
    select: '選択', note: '音符', rest: '休符', slur: 'スラー', tie: 'タイ', scoreSettings: '譜面設定', history: '履歴', mixer: 'ミキサー',
    voice: 'ボイス', duration: '音価', dot: '付点', tuplet: '連符', dynamic: 'ダイナミクス', grace: '装飾音', accidental: '臨時記号', articulation: 'アーティキュレーション',
    scoreSettingsTitle: '譜面設定', accessibility: 'アクセシビリティ', reduceMotion: 'アニメーションを減らす', highContrast: '譜面の高コントラスト表示', apply: '変更を適用', cancel: 'キャンセル',
    saved: '保存済み', unsaved: '未保存の変更', saving: '保存中…', saveFailed: '保存に失敗', pageSettings: 'ページ設定', layoutDensity: 'レイアウト密度', pageSize: '用紙サイズ', orientation: '向き', margins: '余白', adaptive: 'ウィンドウに合わせる', measuresPerSystem: '小節／段',
    palettes: 'パレット', instruments: '楽器', layout: 'レイアウト', properties: 'プロパティ', paletteSearch: 'パレットを検索', instrumentHelp: 'パート、譜表、楽器、MIDI入力を管理します。', propertyHelp: '音符または休符を選択するとプロパティを編集できます。', selection: '選択要素', score: '楽譜', dotted: '付点', stem: '符尾', fingering: '運指', stringNumber: '弦番号', scoreProperties: 'プロジェクトのプロパティ…', pageSettingsAction: 'ページ設定…', textStyle: 'テキストスタイル…', editHistory: '編集履歴', modeHome: 'ホーム', modeScore: '楽譜', modePublish: '公開', parts: 'パート', partView: 'パート表示', timeline: 'タイムライン', piano: 'ピアノ', navigator: 'ナビゲーター', theme: 'テーマ', homeTitle: '楽譜を作成・開く', homeLead: 'テンプレートから始めるか、ローカルの楽譜を続きから編集します。', newScore: '新しい楽譜', openScore: '楽譜を開く', continueEditing: '編集を続ける', recentScores: '最近使った楽譜', browse: 'その他を開く…', publishTitle: '現在の楽譜を書き出す', publishLead: '譜面、交換用データ、再生データを作成します。', backToScore: '楽譜に戻る',
  },
  zh: {
    preferences: '应用偏好设置', preferencesHelp: '选择 Acorde Composer 使用的语言。更改会立即生效。', language: '语言', close: '关闭', done: '完成',
    new: '新建', template: '模板', open: '打开', save: '保存 MusicXML', midi: '导出 MIDI', keyboard: '键盘', preferencesButton: '偏好设置',
    select: '选择', note: '音符', rest: '休止符', slur: '连线', tie: '连音线', scoreSettings: '乐谱设置', history: '历史', mixer: '混音器',
    voice: '声部', duration: '时值', dot: '附点', tuplet: '连音', dynamic: '力度', grace: '装饰音', accidental: '变音记号', articulation: '奏法',
    scoreSettingsTitle: '乐谱设置', accessibility: '无障碍', reduceMotion: '减少动画和动态效果', highContrast: '高对比度乐谱', apply: '应用更改', cancel: '取消',
    saved: '已保存', unsaved: '有未保存的更改', saving: '保存中…', saveFailed: '保存失败', pageSettings: '页面设置', layoutDensity: '布局密度', pageSize: '页面大小', orientation: '方向', margins: '页边距', adaptive: '适应窗口', measuresPerSystem: '小节／系统',
    palettes: '符号面板', instruments: '乐器', layout: '布局', properties: '属性', paletteSearch: '搜索符号面板', instrumentHelp: '管理分谱、五线谱、乐器和 MIDI 输入。', propertyHelp: '选择音符或休止符后可编辑属性。', selection: '所选内容', score: '乐谱', dotted: '附点', stem: '符干', fingering: '指法', stringNumber: '弦号', scoreProperties: '项目属性…', pageSettingsAction: '页面设置…', textStyle: '文本样式…', editHistory: '编辑历史', modeHome: '主页', modeScore: '乐谱', modePublish: '发布', parts: '分谱', partView: '分谱视图', timeline: '时间线', piano: '钢琴', navigator: '导航器', theme: '主题', homeTitle: '创建或打开乐谱', homeLead: '从模板开始，或继续编辑本地乐谱。', newScore: '新建乐谱', openScore: '打开乐谱', continueEditing: '继续编辑', recentScores: '最近使用的乐谱', browse: '打开其他…', publishTitle: '导出当前乐谱', publishLead: '创建乐谱、交换和播放文件。', backToScore: '返回乐谱',
  },
};
let language = LANGUAGE_COPY[storedValue(LANGUAGE_KEY)] ? storedValue(LANGUAGE_KEY) : 'en';
function applyLanguage(nextLanguage = language) {
  language = LANGUAGE_COPY[nextLanguage] ? nextLanguage : 'en';
  const copy = LANGUAGE_COPY[language];
  document.documentElement.lang = language;
  document.documentElement.dataset.language = language;
  const text = (id, value) => { const element = $(id); if (element) element.textContent = value; };
  [['new-button', copy.new], ['template-button', copy.template], ['open-button', copy.open], ['save-button', copy.save], ['midi-save-button', copy.midi], ['shortcuts-button', copy.keyboard], ['preferences-button', copy.preferencesButton], ['select-tool', `↖ ${copy.select}`], ['note-tool', `♩ ${copy.note}`], ['rest-tool', `𝄽 ${copy.rest}`], ['slur-tool', `⌁ ${copy.slur}`], ['tie-tool', `⌒ ${copy.tie}`], ['settings-button', copy.scoreSettings], ['history-button', copy.history], ['mixer-button', copy.mixer]].forEach(([id, value]) => text(id, value));
  const dialogTitle = (id, value) => { const heading = $(id)?.querySelector('h2'); if (heading) heading.textContent = value; };
  dialogTitle('score-settings', copy.scoreSettingsTitle); dialogTitle('preferences-dialog', copy.preferences); dialogTitle('page-layout-dialog', copy.pageSettings); dialogTitle('layout-density-dialog', copy.layoutDensity);
  [['preferences-help', copy.preferencesHelp], ['preferences-close', copy.close], ['preferences-done', copy.done], ['accessibility-legend', copy.accessibility], ['score-cancel', copy.cancel], ['score-apply', copy.apply]].forEach(([id, value]) => text(id, value));
  const setLabelText = (id, value) => { const label = $(id); if (label?.firstChild?.nodeType === Node.TEXT_NODE) label.firstChild.textContent = `${value} `; };
  setLabelText('language-label', copy.language); setLabelText('reduce-motion-label', copy.reduceMotion); setLabelText('high-contrast-label', copy.highContrast); setLabelText('page-layout-preset-label', copy.pageSize); setLabelText('page-layout-orientation-label', copy.orientation); setLabelText('page-layout-margin-label', copy.margins); setLabelText('layout-density-label', copy.layoutDensity);
  [['page-layout-apply', copy.apply], ['layout-density-apply', copy.apply], ['page-layout-cancel', copy.cancel], ['layout-density-cancel', copy.cancel], ['layout-density-adaptive', copy.adaptive]].forEach(([id, value]) => text(id, value));
  const select = $('language-select'); if (select) select.value = language;
  window.acorde.setApplicationLanguage?.(language).catch(() => {});
  const toolLabels = { 'voice-select': copy.voice, 'duration-select': copy.duration, 'tuplet-select': copy.tuplet, 'dynamic-select': copy.dynamic, 'grace-select': copy.grace, 'accidental-select': copy.accidental, 'articulation-select': copy.articulation };
  Object.entries(toolLabels).forEach(([id, label]) => $(id)?.setAttribute('aria-label', label));
  refreshWorkspaceLanguage();
  if ($('save-status')) updateSaveStatus(dirty ? 'unsaved' : 'saved');
}
function saveLanguagePreference(nextLanguage) { language = LANGUAGE_COPY[nextLanguage] ? nextLanguage : 'en'; storeValue(LANGUAGE_KEY, language); applyLanguage(language); }
function refreshWorkspaceLanguage() {
  const copy = LANGUAGE_COPY[language]; if (!copy) return;
  relabelNoteInputToolbar(); relabelPlaybackToolbar(); relabelFileIo();
  const sidebarNames = { palettes: copy.palettes, instruments: copy.instruments, layout: copy.layout, properties: copy.properties };
  Object.entries(sidebarNames).forEach(([name, label]) => { const tab = document.querySelector(`.sidebar-tabs [data-sidebar="${name}"]`); if (tab) tab.textContent = label; const heading = document.querySelector(`.sidebar-${name} .sidebar-panel-heading strong`); if (heading) heading.textContent = label; });
  const search = $('palette-search'); if (search) { search.placeholder = copy.paletteSearch; search.setAttribute('aria-label', copy.paletteSearch); }
  const instrumentHelp = document.querySelector('.sidebar-instruments .sidebar-help'); if (instrumentHelp) instrumentHelp.textContent = copy.instrumentHelp;
  document.querySelectorAll('.palette-section').forEach((section) => { const summary = section.querySelector('summary'); if (summary?.dataset.sourceLabel) summary.textContent = window.AcordeMuseScoreWorkspace.paletteLabel(summary.dataset.sourceLabel, language); });
  document.querySelectorAll('.palette-item').forEach((item) => { if (item.dataset.sourceLabel) item.textContent = window.AcordeMuseScoreWorkspace.paletteLabel(item.dataset.sourceLabel, language); });
  const propertyLabels = { 'property-duration': copy.duration, 'property-dot': copy.dotted, 'property-dynamic': copy.dynamic, 'property-stem': copy.stem, 'property-fingering': copy.fingering, 'property-string-number': copy.stringNumber };
  Object.entries(propertyLabels).forEach(([id, label]) => { const control = $(id); const owner = control?.closest('label'); if (owner?.firstChild?.nodeType === Node.TEXT_NODE) owner.firstChild.textContent = `${label} `; else if (id === 'property-dot' && owner) owner.lastChild.textContent = ` ${label}`; });
  const selectionHeading = $('selection-properties-editor')?.querySelector('h2'); if (selectionHeading) selectionHeading.textContent = copy.selection;
  const scoreHeading = document.querySelector('.property-score h2'); if (scoreHeading) scoreHeading.textContent = copy.score;
  [['property-score-settings', copy.scoreProperties], ['property-page-settings', copy.pageSettingsAction], ['property-text-style', copy.textStyle], ['property-history', copy.editHistory]].forEach(([id, label]) => { if ($(id)) $(id).textContent = label; });
  document.querySelectorAll('.composer-mode-button').forEach((button) => { button.textContent = { home: copy.modeHome, score: copy.modeScore, publish: copy.modePublish }[button.dataset.mode] || button.textContent; });
  [['home-title', copy.homeTitle], ['home-lead', copy.homeLead], ['home-new-title', copy.newScore], ['home-open-title', copy.openScore], ['home-continue-title', copy.continueEditing], ['home-recent-title', copy.recentScores], ['home-browse-button', copy.browse], ['publish-title', copy.publishTitle], ['publish-lead', copy.publishLead], ['publish-back-button', copy.backToScore], ['publish-export-button', window.AcordeFileIo?.label('Export…', language) || 'Export…'], ['publish-print-button', window.AcordeFileIo?.label('Print…', language) || 'Print…']].forEach(([id, label]) => { if ($(id)) $(id).textContent = label; });
  if ($('parts-button')) $('parts-button').textContent = copy.parts;
  if ($('part-view-button')) $('part-view-button').textContent = copy.partView;
  document.querySelector('#timeline-panel .utility-panel-heading strong')?.replaceChildren(document.createTextNode(copy.timeline));
  document.querySelector('#piano-panel .utility-panel-heading strong')?.replaceChildren(document.createTextNode(copy.piano));
  document.querySelector('#navigator-panel .navigator-heading strong')?.replaceChildren(document.createTextNode(copy.navigator));
  const themeLabel = $('theme-label'); if (themeLabel?.firstChild?.nodeType === Node.TEXT_NODE) themeLabel.firstChild.textContent = `${copy.theme} `;
  refreshSelectionProperties();
}
const aiProposal = { type: 'batch', label: 'AI proposal', commands: [
  { type: 'add_note', part_index: 0, staff_index: 0, measure_index: 0, voice: 0, position: 4, pitch: { step: 'C', octave: 3, alter: 0 }, duration: 'Quarter', dot_count: 0, is_rest: false },
  { type: 'add_note', part_index: 0, staff_index: 0, measure_index: 0, voice: 0, position: 5, pitch: { step: 'G', octave: 3, alter: 0 }, duration: 'Quarter', dot_count: 0, is_rest: false },
  { type: 'add_note', part_index: 0, staff_index: 0, measure_index: 0, voice: 0, position: 6, pitch: { step: 'C', octave: 4, alter: 0 }, duration: 'Quarter', dot_count: 0, is_rest: false },
] };
const $ = (id) => document.getElementById(id);
let shortcutOverrides = window.AcordeCommandRegistry?.normalizeShortcutOverrides(storedJson(SHORTCUTS_KEY, {})) || {};
let layoutDensity = window.AcordeRenderPolicy?.normalizeDensity(storedValue(LAYOUT_DENSITY_KEY)) || 'adaptive';
function saveShortcutOverrides(next = shortcutOverrides) {
  shortcutOverrides = window.AcordeCommandRegistry?.normalizeShortcutOverrides(next) || {};
  storeJson(SHORTCUTS_KEY, shortcutOverrides);
  syncApplicationMenuState();
  renderShortcutEditor();
  relabelNoteInputToolbar();
}
const ENGINE_DURATIONS = Object.freeze({ whole: 'Whole', half: 'Half', quarter: 'Quarter', eighth: 'Eighth', sixteenth: 'Sixteenth', thirtysecond: 'ThirtySecond', sixtyfourth: 'SixtyFourth' });
function engineDuration(value) { return ENGINE_DURATIONS[String(value || '').toLowerCase()] || 'Quarter'; }
const basePlaybackPosition = window.acorde.playbackPosition;
let playbackPositionInFlight = false;
window.acorde.playbackPosition = async (...args) => {
  if (playbackPositionInFlight) return null;
  playbackPositionInFlight = true;
  try { return await basePlaybackPosition(...args); } finally { playbackPositionInFlight = false; }
};
function ensureUiDialog() { let dialog = $('ui-dialog'); if (dialog) return dialog; dialog = document.createElement('dialog'); dialog.id = 'ui-dialog'; dialog.className = 'ui-dialog'; document.body.append(dialog); return dialog; }
function uiAlert(message) { return new Promise((resolve) => { const dialog = ensureUiDialog(); dialog.returnValue = ''; dialog.setAttribute('role', 'alertdialog'); dialog.setAttribute('aria-labelledby', 'ui-dialog-title'); dialog.innerHTML = `<form method="dialog" class="ui-dialog-form"><h2 id="ui-dialog-title">Notice</h2><p class="ui-dialog-message"></p><div class="dialog-actions"><button value="default" class="primary">OK</button></div></form>`; dialog.querySelector('.ui-dialog-message').textContent = String(message); dialog.addEventListener('close', resolve, { once: true }); dialog.showModal(); }); }
function uiPrompt(label, initial = '') { return new Promise((resolve) => { const dialog = ensureUiDialog(); dialog.returnValue = ''; dialog.setAttribute('role', 'dialog'); dialog.setAttribute('aria-labelledby', 'ui-dialog-title'); dialog.innerHTML = `<form method="dialog" class="ui-dialog-form"><h2 id="ui-dialog-title"></h2><label class="ui-dialog-label"><span></span><input class="ui-dialog-input" /></label><div class="dialog-actions"><button value="cancel" class="quiet">Cancel</button><button value="default" class="primary">OK</button></div></form>`; dialog.querySelector('h2').textContent = label; dialog.querySelector('.ui-dialog-label span').textContent = label; const input = dialog.querySelector('.ui-dialog-input'); input.value = initial; const finish = () => resolve(dialog.returnValue === 'cancel' || !dialog.returnValue ? null : input.value); dialog.addEventListener('close', finish, { once: true }); dialog.showModal(); input.focus(); input.select(); }); }
function uiConfirm(message) { return new Promise((resolve) => { const dialog = ensureUiDialog(); dialog.returnValue = ''; dialog.setAttribute('role', 'alertdialog'); dialog.setAttribute('aria-labelledby', 'ui-dialog-title'); dialog.innerHTML = `<form method="dialog" class="ui-dialog-form"><h2 id="ui-dialog-title">Confirm</h2><p class="ui-dialog-message"></p><div class="dialog-actions"><button value="cancel" class="quiet">Cancel</button><button value="default" class="primary">Continue</button></div></form>`; dialog.querySelector('.ui-dialog-message').textContent = String(message); dialog.addEventListener('close', () => resolve(dialog.returnValue === 'default'), { once: true }); dialog.showModal(); dialog.querySelector('button[value="default"]').focus(); }); }
document.querySelector('.left-rail')?.setAttribute('aria-label', 'Notation panels'); document.querySelector('.editor')?.setAttribute('aria-label', 'Score editor'); document.querySelector('.right-panel')?.setAttribute('aria-label', 'Acorde tools panel');
document.querySelectorAll('dialog').forEach((dialog) => { const heading = dialog.querySelector('h2'); if (!heading) return; heading.id ||= `${dialog.id}-title`; dialog.setAttribute('aria-labelledby', heading.id); });
function syncSelectionPlaybackControl() { const button = $('selection-play-button'); if (!button) return; button.disabled = !selectedRange; button.title = selectedRange ? `Play measures ${selectedRange[0] + 1}–${selectedRange[1] + 1}` : 'Select a measure range first'; }
function activeMeasures() { return currentScore?.parts?.[activePartIndex]?.staves?.[Number($('staff-select')?.value || 0)]?.measures || []; }
function sectionSelectionAvailable() {
  const measures = activeMeasures();
  return window.AcordeSectionNavigation?.supportsSections(currentScore, measures) === true;
}
function currentSectionRange() {
  const measures = activeMeasures();
  const selectedMeasure = selectedAddress?.measure ?? selectedRange?.[0];
  return window.AcordeSectionNavigation?.rangeForMeasure(currentScore, measures, selectedMeasure) || null;
}
async function selectCurrentSection() {
  const range = currentSectionRange();
  if (range) return selectMeasureRange(...range);
  const messages = { en: 'Select Section needs Acorde section-break data. Tracking: acorde#79.', ja: '「セクションを選択」にはAcordeのsection breakデータが必要です。追跡: acorde#79。', zh: '“选择段落”需要 Acorde 提供 section break 数据。跟踪：acorde#79。' };
  await uiAlert(messages[language] || messages.en);
}
function selectAllMeasures() {
  const measures = activeMeasures();
  if (!Array.isArray(measures) || measures.length === 0) return;
  selectedRange = [0, measures.length - 1];
  $('score')?.querySelectorAll('[data-acorde-kind="measure"]').forEach((measure) => measure.classList.toggle('acorde-range', Number(measure.dataset.measure) <= selectedRange[1]));
  syncSelectionPlaybackControl();
  renderNavigator();
  renderTimeline();
  refreshSelectionProperties();
}
function selectMeasureRange(start, end) {
  const score = $('score');
  if (!score) return;
  const activeSelector = `[data-acorde-kind="note"][data-part="${activePartIndex}"][data-staff="${Number($('staff-select')?.value || 0)}"][data-measure="${start}"]`;
  const note = score.querySelector(activeSelector) || score.querySelector(`[data-acorde-kind="note"][data-measure="${start}"]`);
  if (note) selectRenderedNote(note);
  selectedRange = [start, end];
  score.querySelectorAll('[data-acorde-kind="measure"]').forEach((measure) => {
    const index = Number(measure.dataset.measure);
    measure.classList.toggle('acorde-range', index >= start && index <= end);
  });
  syncSelectionPlaybackControl();
  renderNavigator();
  const target = note || score.querySelector(`[data-acorde-kind="measure"][data-measure="${start}"]`);
  target?.scrollIntoView({ block: 'center', inline: 'center' });
}
async function findOrGoToMeasure() {
  const measures = currentScore?.parts?.[activePartIndex]?.staves?.[Number($('staff-select')?.value || 0)]?.measures;
  if (!Array.isArray(measures) || measures.length === 0) return;
  const initial = selectedRange ? `${selectedRange[0] + 1}${selectedRange[1] === selectedRange[0] ? '' : `-${selectedRange[1] + 1}`}` : String((selectedAddress?.measure ?? 0) + 1);
  const labels = {
    en: 'Find / Go to — measure or range (for example 12 or 12-16)',
    ja: '検索 / 移動 — 小節番号または範囲（例: 12 または 12-16）',
    zh: '查找 / 跳转 — 小节号或范围（例如 12 或 12-16）',
  };
  const value = await uiPrompt(labels[language] || labels.en, initial);
  if (value === null) return;
  const range = window.AcordeMeasureNavigation?.parseMeasureRange(value, measures.length);
  if (!range) {
    const error = language === 'ja' ? `1〜${measures.length}の小節番号、または昇順の範囲を入力してください。` : language === 'zh' ? `请输入 1–${measures.length} 之间的小节号或升序范围。` : `Enter a measure number from 1 to ${measures.length}, or an ascending range.`;
    await uiAlert(error);
    return;
  }
  selectMeasureRange(...range);
}
function renderNavigator() {
  const panel = $('navigator-panel'); const measuresNode = $('navigator-measures'); const summary = $('navigator-summary'); const input = $('navigator-measure-input');
  if (!panel || !measuresNode || !summary || !input) return;
  const measures = activeMeasures();
  const selected = selectedRange?.[0] ?? selectedAddress?.measure ?? 0;
  input.max = String(Math.max(1, measures.length)); input.value = String(Math.min(Math.max(1, selected + 1), Math.max(1, measures.length)));
  if (!measures.length) { summary.textContent = 'Open a score to navigate measures.'; measuresNode.replaceChildren(); return; }
  summary.textContent = selectedRange ? `Measures ${selectedRange[0] + 1}–${selectedRange[1] + 1} of ${measures.length}` : `Measure ${selected + 1} of ${measures.length}`;
  const pages = window.AcordeMuseScoreShell.navigatorPages(measures.length, selected, 8);
  measuresNode.replaceChildren(...pages.map((page) => {
    const button = document.createElement('button'); button.type = 'button'; button.className = 'navigator-page'; button.classList.toggle('active', page.active); button.title = `Page ${page.page}, measures ${page.start + 1}–${page.end + 1}`; button.setAttribute('aria-label', button.title);
    const paper = document.createElement('span'); paper.className = 'navigator-page-paper'; paper.setAttribute('aria-hidden', 'true');
    const systems = Math.max(1, Math.ceil((page.end - page.start + 1) / 4));
    paper.replaceChildren(...Array.from({ length: systems }, () => Object.assign(document.createElement('span'), { className: 'navigator-system-line' })));
    const label = document.createElement('span'); label.className = 'navigator-page-label'; label.textContent = `${page.page} · ${page.start + 1}–${page.end + 1}`;
    button.append(paper, label); button.addEventListener('click', () => selectMeasureRange(page.start, page.start)); return button;
  }));
}

function renderTimeline() {
  const host = $('timeline-content'); if (!host) return;
  const rows = window.AcordeMuseScoreShell.timelineRows(currentScore);
  if (!rows.length) { host.replaceChildren(Object.assign(document.createElement('p'), { className: 'muted', textContent: 'Open a score to view its timeline.' })); return; }
  host.replaceChildren(...rows.map((row) => {
    const item = document.createElement('div'); item.className = 'timeline-row';
    const label = document.createElement('button'); label.type = 'button'; label.className = 'timeline-part'; label.textContent = row.label; label.addEventListener('click', () => { activePartIndex = row.partIndex; const selector = $('part-select'); if (selector) selector.value = String(row.partIndex); partViewOnly = true; applyPartView(); renderDocumentTabs(); });
    const measures = document.createElement('div'); measures.className = 'timeline-measures';
    measures.replaceChildren(...Array.from({ length: row.measureCount }, (_, index) => { const button = document.createElement('button'); button.type = 'button'; button.className = 'timeline-measure'; button.textContent = String(index + 1); button.classList.toggle('active', selectedRange ? index >= selectedRange[0] && index <= selectedRange[1] : selectedAddress?.part === row.partIndex && selectedAddress?.measure === index); button.addEventListener('click', () => { activePartIndex = row.partIndex; selectMeasureRange(index, index); }); return button; }));
    item.append(label, measures); return item;
  }));
}

function renderDocumentTabs() {
  const host = $('score-document-tabs'); if (!host) return;
  const parts = Array.isArray(currentScore?.parts) ? currentScore.parts : [];
  const definitions = [{ label: 'Full score', partIndex: null }, ...parts.map((part, index) => ({ label: String(part?.name || `Part ${index + 1}`), partIndex: index }))];
  host.replaceChildren(...definitions.map((definition) => {
    const button = document.createElement('button'); button.type = 'button'; button.className = 'score-document-tab'; button.textContent = definition.label;
    const active = definition.partIndex === null ? !partViewOnly : partViewOnly && definition.partIndex === activePartIndex;
    button.classList.toggle('active', active); button.setAttribute('aria-selected', String(active)); button.addEventListener('click', () => { partViewOnly = definition.partIndex !== null; if (definition.partIndex !== null) activePartIndex = definition.partIndex; const selector = $('part-select'); if (selector) selector.value = String(activePartIndex); applyPartView(); renderDocumentTabs(); });
    return button;
  }));
}
function installShortcutEditor() {
  const dialog = $('shortcuts-dialog'); const host = $('shortcut-editor'); if (!dialog || !host || host.dataset.bound === 'true') return;
  host.dataset.bound = 'true';
  host.addEventListener('keydown', async (event) => {
    const input = event.target.closest('.shortcut-binding-input');
    if (!input) return;
    event.preventDefault();
    const binding = window.AcordeCommandRegistry?.normalizeShortcutBinding({ key: event.key === ' ' ? 'Space' : event.key, code: event.code, modifier: event.metaKey || event.ctrlKey, shift: event.shiftKey });
    if (!binding) { input.closest('.shortcut-row')?.querySelector('.shortcut-message').replaceChildren(document.createTextNode('Use a letter, number, bracket, arrow, Enter, Escape, or Space.')); return; }
    const commandId = input.dataset.command;
    const conflict = window.AcordeCommandRegistry?.findShortcutConflict(commandId, binding, shortcutOverrides);
    if (conflict) { const label = window.AcordeCommandRegistry.resolveCommand(conflict)?.label || conflict; input.closest('.shortcut-row')?.querySelector('.shortcut-message').replaceChildren(document.createTextNode(`Already used by ${label}.`)); return; }
    saveShortcutOverrides({ ...shortcutOverrides, [commandId]: binding });
    input.focus();
  });
  $('shortcut-reset-all')?.addEventListener('click', () => saveShortcutOverrides({}));
}
function renderShortcutEditor() {
  const host = $('shortcut-editor'); if (!host) return;
  const platform = navigator.platform.includes('Mac') ? 'darwin' : 'default';
  const commands = (window.AcordeCommandRegistry?.COMMANDS || []).filter((definition) => definition.customizable);
  host.replaceChildren(...commands.map((definition) => {
    const row = document.createElement('div'); row.className = 'shortcut-row';
    const label = document.createElement('label'); label.textContent = definition.label;
    const input = document.createElement('input'); input.className = 'shortcut-binding-input'; input.readOnly = true; input.dataset.command = definition.id; input.value = window.AcordeCommandRegistry.shortcutLabel(window.AcordeCommandRegistry.shortcutsForCommand(definition, shortcutOverrides)[0], platform); input.setAttribute('aria-label', `${definition.label} shortcut; press a new key combination to reassign`);
    const reset = document.createElement('button'); reset.type = 'button'; reset.className = 'quiet shortcut-reset'; reset.textContent = 'Reset'; reset.addEventListener('click', () => { const next = { ...shortcutOverrides }; delete next[definition.id]; saveShortcutOverrides(next); });
    const message = document.createElement('small'); message.className = 'shortcut-message'; message.textContent = shortcutOverrides[definition.id] ? 'Custom' : 'Default';
    row.append(label, input, reset, message); return row;
  }));
}
const storedMixer = storedJson(MIXER_KEY);
let mixerState = window.AcordeMixerState.normalize(storedMixer || { soundfont: window.AcordeAudioProfile.fallback() });
let mixerSnapshot = '';
audioBackend.outputDeviceId = mixerState.outputDeviceId || null;
function saveMixer() { const serialized = JSON.stringify(mixerState); if (serialized === mixerSnapshot) return; storeValue(MIXER_KEY, serialized); mixerSnapshot = serialized; }
let accessibilityState = { reducedMotion: false, highContrast: false };
accessibilityState = { ...accessibilityState, ...storedJson(ACCESSIBILITY_KEY, {}) };
function applyAccessibilityPreferences() { document.documentElement.classList.toggle('reduced-motion', Boolean(accessibilityState.reducedMotion)); document.documentElement.classList.toggle('high-contrast', Boolean(accessibilityState.highContrast)); }
function saveAccessibilityPreferences() { storeJson(ACCESSIBILITY_KEY, accessibilityState); applyAccessibilityPreferences(); }
applyAccessibilityPreferences();
applyLanguage();

function renderNotes() {
  $('notes').innerHTML = notes.map((note) => `<button class="note" data-note-id="${note.id}" style="left:${note.left}%;top:${note.top}%" title="${note.label}"><span></span></button>`).join('');
  document.querySelectorAll('.note').forEach((el) => el.addEventListener('click', () => {
    document.querySelectorAll('.note').forEach((item) => item.classList.remove('selected'));
    el.classList.add('selected');
  }));
}
function commandHistoryText(command) { if (command.type === 'replace_score') return 'Accompaniment'; if (command.type === 'batch') return `${command.label || 'Batch'} (${command.commands.length} operations)`; const labels = { add_note: command.is_rest ? 'Add rest' : 'Add note', add_measure: 'Add measure', delete_measure: 'Delete measure', delete_note: 'Delete note', set_duration: 'Change duration', set_dynamic: 'Set dynamic', set_grace: 'Set grace note', set_lyric: 'Set lyric', set_chord_symbol: 'Set chord symbol', toggle_articulation: 'Toggle articulation', toggle_slur: 'Toggle slur', toggle_tie: 'Toggle tie' }; const target = command.measure_index === undefined ? '' : ` · measure ${command.measure_index + 1}`; return `${labels[command.type] || command.type}${target}`; }
function renderHistory() { const list = $('history-list'); if (!list) return; list.replaceChildren(...scoreCommands.map((command, index) => { const item = document.createElement('li'); item.textContent = `${index + 1}. ${commandHistoryText(command)}`; return item; })); $('history-summary').textContent = `${history.past.length} undoable · ${history.future.length} redoable · ${scoreCommands.length} applied`; }
let applicationMenuStateSnapshot = '';
function syncApplicationMenuState() {
  const leftRail = document.querySelector('.left-rail');
  const rightPanel = document.querySelector('.right-panel');
  const activeSidebar = document.querySelector('.sidebar-tabs [aria-selected="true"]')?.dataset.sidebar;
  const state = {
    hasScore: Boolean(currentScore),
    hasSelection: Boolean(currentScore && selectedAddress),
    canUndo: history.past.length > 0,
    canRedo: history.future.length > 0,
    palettesVisible: !leftRail || (!leftRail.classList.contains('hidden') && !$('sidebar-palettes')?.classList.contains('hidden')),
    propertiesVisible: !leftRail?.classList.contains('hidden') && activeSidebar === 'properties',
    instrumentsVisible: !leftRail?.classList.contains('hidden') && activeSidebar === 'instruments',
    historyVisible: Boolean($('history-dialog')?.open),
    mixerVisible: mixerIsVisible(),
    playbackControlsVisible: !document.querySelector('.musescore-playback')?.classList.contains('hidden'),
    noteInputVisible: !document.querySelector('.editor-toolbar')?.classList.contains('hidden'),
    statusBarVisible: !document.querySelector('.transport')?.classList.contains('hidden'),
    navigatorVisible: !document.querySelector('.navigator-panel')?.classList.contains('hidden'),
    timelineVisible: !$('timeline-panel')?.classList.contains('hidden'),
    pianoVisible: !$('piano-panel')?.classList.contains('hidden'),
    activeWorkspace: $('workspace-select')?.value || 'default',
    sectionSelectionAvailable: Boolean(selectedAddress && sectionSelectionAvailable()),
    shortcutOverrides,
  };
  const snapshot = JSON.stringify(state);
  if (workspacePersistenceReady) persistWorkspaceFromDom();
  if (snapshot === applicationMenuStateSnapshot) return;
  applicationMenuStateSnapshot = snapshot;
  window.acorde.setApplicationMenuState?.(state).catch(() => { applicationMenuStateSnapshot = ''; });
}
function updateHistory() { $('undo-button').disabled = history.past.length === 0; $('redo-button').disabled = history.future.length === 0; renderHistory(); syncApplicationMenuState(); }
const SELECTION_REQUIRED_IDS = ['lyric-button', 'chord-button', 'rehearsal-button', 'measure-tempo-button', 'navigation-button', 'volta-button', 'expression-button', 'cue-button', 'note-head-button', 'fingering-button', 'string-number-button', 'technique-button', 'arpeggio-button', 'trill-button', 'technique-text-button', 'stem-button', 'multi-rest-button', 'page-break-button', 'system-break-button'];
function refreshSelectionActions() { const disabled = !currentScore || !selectedAddress; SELECTION_REQUIRED_IDS.forEach((id) => { const element = $(id); if (!element) return; element.disabled = disabled; element.setAttribute('aria-disabled', String(disabled)); element.title = disabled ? 'Select a note or measure first' : ''; }); syncApplicationMenuState(); }
function updateSaveStatus(state) { const status = $('save-status'); const dot = document.querySelector('.status-dot'); if (!status) return; const labels = { saved: 'Saved', unsaved: 'Unsaved changes', saving: 'Saving…', error: 'Save failed', 'draft-error': 'Autosave failed' }; const label = labels[state] || labels.saved; status.textContent = label; status.setAttribute('aria-label', `Document save status: ${label}`); status.className = `muted save-status ${state}`; dot?.classList.toggle('unsaved', state === 'unsaved' || state === 'saving'); dot?.classList.toggle('error', state === 'error'); }
function persistAutosave() {
  autosaveTimer = null;
  if (!currentScore || !dirty) return;
  draftStore.save({ name: $('file-name')?.textContent?.trim() || 'score', score: currentScore }).catch(() => updateSaveStatus('draft-error'));
}
function markDirty() { dirty = true; document.title = '• Acorde Composer'; updateSaveStatus('unsaved'); refreshSelectionActions(); clearTimeout(autosaveTimer); autosaveTimer = setTimeout(persistAutosave, 150); }
function clearDirty() { dirty = false; document.title = 'Acorde Composer'; updateSaveStatus('saved'); clearTimeout(autosaveTimer); autosaveTimer = null; draftStore.clear().catch(() => {}); removeStoredValue(LEGACY_AUTOSAVE_KEY); }
async function saveCurrentDocument(saveAs = false) {
  if (!currentScore) return uiAlert('先に楽譜を開いてください。');
  if (openedLosses.length) {
    if (!await uiConfirm(`この楽譜には、保存すると失われる記譜があります: ${openedLosses.map((item) => item.loss_reason).join('、')}。元のファイルは残し、別のファイルとして保存しますか？`)) return null;
    saveAs = true;
  }
  updateSaveStatus('saving');
  try {
    const report = await window.acorde.serializeMusicxmlReport(currentScore);
    showDiagnostics(report);
    const visibleName = $('file-name')?.textContent?.trim() || 'score';
    const suggestedName = `${visibleName.replace(/\.[^.]+$/, '') || 'score'}.musicxml`;
    const saved = await window.acorde.saveDocument({ suggestedName, content: report.output, saveAs });
    if (!saved) { updateSaveStatus(dirty ? 'unsaved' : 'saved'); return null; }
    $('file-name').textContent = saved.split(/[\\/]/).pop();
    openedLosses = [];
    clearDirty();
    return saved;
  } catch (error) {
    updateSaveStatus('error');
    uiAlert(`MusicXMLを保存できませんでした: ${userFacingError(error)}`);
    return null;
  }
}
['undo-button', 'redo-button'].forEach((id) => { const button = $(id); button?.setAttribute('aria-label', id === 'undo-button' ? 'Undo' : 'Redo'); button?.setAttribute('title', id === 'undo-button' ? 'Undo' : 'Redo'); });
updateSaveStatus('saved');
window.addEventListener('beforeunload', (event) => { if (dirty) { persistAutosave(); event.preventDefault(); event.returnValue = ''; } if (midiInput) midiInput.onmidimessage = null; audioBackend.dispose(); });
function updateScoreHeader() { if (!currentScore) return; const title = currentScore.metadata?.title || 'Untitled score'; const tempo = currentScore.settings?.tempo_bpm || 120; const measures = currentScore.parts?.[0]?.staves?.[0]?.measures?.length || 0; const time = currentScore.settings?.time_signature || { numerator: 4, denominator: 4 }; const partName = currentScore.parts?.[activePartIndex]?.name || 'Piano'; $('project-title').textContent = title; $('project-summary').textContent = `${measures} measures`; $('tempo-display').textContent = `♩ = ${tempo}`; $('time-select').value = `${time.numerator}/${time.denominator}`; $('key-select').value = String(currentScore.settings?.key_signature?.fifths ?? 0); const paperTitle = document.querySelector('.score-header h1'); if (paperTitle) paperTitle.textContent = title; const paperTempo = document.querySelector('.score-header .tempo strong'); if (paperTempo) paperTempo.textContent = `♩ = ${tempo}`; const staffLabel = document.querySelector('.score-paper .staff-label'); if (staffLabel) staffLabel.textContent = partName; const projectCard = document.querySelector('.project-card strong'); if (projectCard) projectCard.textContent = title; }
function updateZoom() { $('score').style.setProperty('zoom', scoreZoom); $('zoom-value').textContent = `${Math.round(scoreZoom * 100)}%`; $('zoom-out-button').disabled = scoreZoom <= 0.75; $('zoom-in-button').disabled = scoreZoom >= 1.5; }
function renderOmrReviewQueue() {
  const panel = $('omr-panel');
  if (!panel) return;
  let review = $('omr-review');
  if (!review) {
    review = document.createElement('div');
    review.id = 'omr-review'; review.className = 'omr-review';
    review.innerHTML = '<div class="omr-review-header"><strong>Review queue</strong><select id="omr-review-filter" aria-label="OMR review status"><option value="review">Needs review</option><option value="accepted">Accepted</option><option value="rejected">Rejected</option><option value="corrected">Corrected</option><option value="all">All statuses</option></select></div><p id="omr-review-summary" class="muted">No provider proposal loaded</p><ol id="omr-review-list" class="omr-review-list" aria-label="OMR review items"></ol>';
    panel.append(review);
    $('omr-review-filter').addEventListener('change', renderOmrReviewQueue);
  }
  const list = $('omr-review-list');
  const summary = $('omr-review-summary');
  const status = $('omr-review-filter')?.value || 'review';
  const items = omrReviewItems.filter((item) => status === 'all' || item.status === status);
  summary.textContent = omrReviewProposal ? `${items.length} ${status === 'all' ? 'items' : `${status} items`} · proposal remains unapplied` : 'No provider proposal loaded';
  list.replaceChildren(...items.map((item) => {
    const row = document.createElement('li');
    row.className = 'omr-review-item';
    row.dataset.itemId = item.id;
    const confidence = item.confidence == null ? '—' : `${Math.round(item.confidence * 100)}%`;
    const box = item.sourceBox || {};
    const kind = document.createElement('strong'); kind.textContent = String(item.kind || 'unknown');
    const statusLabel = document.createElement('span'); statusLabel.textContent = `${confidence} · ${item.status}`;
    const boundsLabel = document.createElement('small'); boundsLabel.textContent = `bbox ${box.x},${box.y} ${box.width}×${box.height}`;
    row.append(kind, statusLabel, boundsLabel);
    const actions = document.createElement('div');
    actions.className = 'omr-review-actions';
    for (const action of ['accept', 'reject', 'correct']) {
      const button = document.createElement('button');
      button.type = 'button'; button.className = 'quiet'; button.textContent = action[0].toUpperCase() + action.slice(1);
      button.addEventListener('click', async () => {
        const value = action === 'correct' ? await uiPrompt('Correction value', item.proposal?.value || '') : null;
        const correction = action === 'correct' && value !== null ? { type: 'correction', value: value.trim() } : null;
        if (action === 'correct' && correction === null) return;
        const next = await window.acorde.transitionOmrItem(item, action, correction);
        if (!next) return;
        omrReviewItems = omrReviewItems.map((candidate) => candidate.id === next.id ? next : candidate);
        renderOmrReviewQueue();
      });
      actions.append(button);
    }
    row.append(actions);
    row.addEventListener('click', (event) => { if (event.target.closest('button')) return; document.querySelectorAll('.omr-review-item').forEach((candidate) => candidate.classList.remove('selected')); row.classList.add('selected'); row.setAttribute('aria-label', `Selected OMR ${item.kind} at ${box.x},${box.y}`); window.dispatchEvent(new CustomEvent('omr-navigation-target', { detail: { id: item.id, sourceBox: box } })); });
    return row;
  }));
}
async function loadOmrReviewProposal(proposal) {
  const result = await window.acorde.listOmrReviewItems(proposal, null);
  omrReviewProposal = result.usable ? proposal : null;
  omrReviewItems = result.usable ? result.items : [];
  renderOmrReviewQueue();
  return result;
}
function activeVoiceSlots() { return window.AcordeVoiceSelection.slots(currentScore, activePartIndex); }
function voiceCount() { return activeVoiceSlots().length; }
function sourceVoiceNumber(slot) { return window.AcordeVoiceSelection.sourceNumber(currentScore, activePartIndex, slot); }
function setActiveVoice(slot, allowEmpty = false) { activeVoiceIndex = allowEmpty ? window.AcordeVoiceSelection.resolveEditableSlot(currentScore, activePartIndex, slot) : window.AcordeVoiceSelection.resolveSlot(currentScore, activePartIndex, slot); const slots = [...new Set([...activeVoiceSlots(), activeVoiceIndex])].sort((left, right) => left - right); const ordinal = slots.indexOf(activeVoiceIndex) + 1; const source = sourceVoiceNumber(activeVoiceIndex); const selector = $('voice-select'); if (selector) { if (![...selector.options].some((option) => Number(option.value) === activeVoiceIndex)) selector.add(new Option(`Voice ${source}`, String(activeVoiceIndex))); selector.value = String(activeVoiceIndex); selector.title = `Voice ${source} (${ordinal} of ${slots.length}). Use [ / ] to switch.`; selector.setAttribute('aria-describedby', 'voice-status'); } const status = $('voice-status'); if (status) { status.setAttribute('role', 'status'); status.textContent = slots.length > 1 ? `Voice ${source} (${ordinal} / ${slots.length})` : `Voice ${source}`; } document.querySelectorAll('.voice-button').forEach((button) => { const active = Number(button.dataset.voice) === activeVoiceIndex; button.classList.toggle('active', active); button.setAttribute('aria-pressed', String(active)); }); document.documentElement.dataset.activeVoice = String(Math.max(1, Math.min(4, source))); const hint = document.querySelector('.score-hint'); if (hint) hint.dataset.activeVoice = String(source); }
function stepActiveVoice(direction) { setActiveVoice(window.AcordeVoiceSelection.stepSlot(currentScore, activePartIndex, activeVoiceIndex, direction)); }
function refreshVoiceSelector() { const selector = $('voice-select'); if (!selector) return; const slots = activeVoiceSlots(); selector.replaceChildren(...slots.map((slot) => { const option = document.createElement('option'); option.value = String(slot); option.textContent = `Voice ${sourceVoiceNumber(slot)}`; return option; })); setActiveVoice(activeVoiceIndex); }
function refreshStaffSelector() { const selector = $('staff-select'); if (!selector) return; const count = Math.max(1, currentScore?.parts?.[activePartIndex]?.staves?.length || 1); selector.replaceChildren(...Array.from({ length: count }, (_, index) => { const option = document.createElement('option'); option.value = index; option.textContent = `Staff ${index + 1}`; return option; })); selector.value = String(Math.min(Number(selector.value || 0), count - 1)); }
function applyPartView() { const button = $('part-view-button'); $('score').querySelectorAll('[data-acorde-kind="staff-group"]').forEach((group) => { group.hidden = partViewOnly && Number(group.dataset.part) !== activePartIndex; }); if (button) { button.textContent = partViewOnly ? 'Full Score' : 'Part View'; button.setAttribute('aria-pressed', String(partViewOnly)); } }
function openScoreSettings() { if (!currentScore) return; const part = currentScore.parts?.[activePartIndex] || {}; const staffIndex = Number($('staff-select')?.value || 0); const staff = part.staves?.[staffIndex] || {}; $('title-input').value = currentScore.metadata?.title || ''; $('composer-input').value = currentScore.metadata?.composer || ''; $('lyricist-input').value = currentScore.metadata?.lyricist || ''; $('copyright-input').value = currentScore.metadata?.copyright || ''; $('work-number-input').value = currentScore.metadata?.work_number || ''; $('movement-title-input').value = currentScore.metadata?.movement_title || ''; $('tempo-input').value = currentScore.settings?.tempo_bpm || 120; $('midi-channel-input').value = Number(part.midi_channel ?? 0) + 1; $('midi-program-input').value = Number(part.midi_program ?? 0) + 1; $('clef-select').value = staff.clef || 'Treble'; $('transpose-input').value = Number(staff.transpose_semitones || 0); $('reduced-motion').checked = Boolean(accessibilityState.reducedMotion); $('high-contrast').checked = Boolean(accessibilityState.highContrast); $('score-settings').showModal(); }
function installMetadataFields() { const tempo = $('tempo-input'); if (!tempo || $('lyricist-input')) return; for (const [id, labelText, maxLength] of [['lyricist-input', 'Lyricist', 120], ['copyright-input', 'Copyright', 200], ['work-number-input', 'Work number', 80], ['movement-title-input', 'Movement title', 120]]) { const label = document.createElement('label'); label.textContent = labelText; const input = document.createElement('input'); input.id = id; input.maxLength = maxLength; label.append(input); tempo.closest('label').before(label); } }
installMetadataFields();
const baseUpdateScoreHeader = updateScoreHeader;
updateScoreHeader = () => { baseUpdateScoreHeader(); if (currentScore) { const parts = currentScore.parts?.length || 0; const staffs = currentScore.parts?.reduce((sum, part) => sum + (part.staves?.length || 0), 0) || 0; $('project-summary').textContent = `${currentScore.parts?.[0]?.staves?.[0]?.measures?.length || 0} measures · ${parts} part${parts === 1 ? '' : 's'} · ${staffs} staff${staffs === 1 ? '' : 's'}`; } };
function installPartControls() { const meta = $('score-meta'); const add = document.createElement('button'); add.id = 'add-part-button'; add.className = 'quiet'; add.textContent = '＋ Part'; const remove = document.createElement('button'); remove.id = 'delete-part-button'; remove.className = 'quiet'; remove.textContent = '− Part'; const addStaff = document.createElement('button'); addStaff.id = 'add-staff-button'; addStaff.className = 'quiet'; addStaff.textContent = '＋ Staff'; const removeStaff = document.createElement('button'); removeStaff.id = 'delete-staff-button'; removeStaff.className = 'quiet'; removeStaff.textContent = '− Staff'; const rename = document.createElement('button'); rename.id = 'rename-part-button'; rename.className = 'quiet'; rename.textContent = 'Rename Part'; [add, remove, addStaff, removeStaff, rename].forEach((button) => meta.insertBefore(button, $('mixer-button'))); add.addEventListener('click', async () => { if (!currentScore) return; try { await applyCommand({ type: 'add_part', name: `Piano ${currentScore.parts.length + 1}`, short_name: '', clefs: ['Treble'], midi_channel: Math.min(15, currentScore.parts.length), midi_program: 0 }, 'AddPart'); } catch (error) { uiAlert(`パートを追加できませんでした: ${userFacingError(error)}`); } }); remove.addEventListener('click', async () => { if (!currentScore || currentScore.parts.length <= 1) return; try { await applyCommand({ type: 'delete_part', part_index: currentScore.parts.length - 1 }, 'DeletePart'); } catch (error) { uiAlert(`パートを削除できませんでした: ${userFacingError(error)}`); } }); addStaff.addEventListener('click', async () => { if (!currentScore) return; try { await applyCommand({ type: 'add_staff', part_index: 0, clef: 'Treble' }, 'AddStaff'); } catch (error) { uiAlert(`譜表を追加できませんでした: ${userFacingError(error)}`); } }); removeStaff.addEventListener('click', async () => { if (!currentScore || (currentScore.parts?.[0]?.staves?.length || 1) <= 1) return; try { await applyCommand({ type: 'delete_staff', part_index: 0, staff_index: currentScore.parts[0].staves.length - 1 }, 'DeleteStaff'); } catch (error) { uiAlert(`譜表を削除できませんでした: ${userFacingError(error)}`); } }); rename.addEventListener('click', async () => { if (!currentScore?.parts?.[0]) return; const name = await uiPrompt('Part name', currentScore.parts[0].name || 'Piano'); if (!name?.trim()) return; try { await applyCommand({ type: 'set_part_name', part_index: 0, name: name.trim(), short_name: '' }, 'SetPartName'); } catch (error) { uiAlert(`パート名を変更できませんでした: ${userFacingError(error)}`); } }); }
function installPartSelector() { const selector = document.createElement('select'); selector.id = 'part-select'; selector.setAttribute('aria-label', 'Active part'); $('score-meta').insertBefore(selector, $('mixer-button')); const refresh = () => { selector.replaceChildren(...(currentScore?.parts || []).map((part, index) => { const option = document.createElement('option'); option.value = index; option.textContent = part.name || `Part ${index + 1}`; return option; })); selector.value = String(Math.min(activePartIndex, Math.max(0, (currentScore?.parts?.length || 1) - 1))); activePartIndex = Number(selector.value); }; selector.addEventListener('change', () => { activePartIndex = Number(selector.value); }); refresh(); document.addEventListener('click', async (event) => { const target = event.target; if (!target.id || !['add-part-button', 'delete-part-button', 'add-staff-button', 'delete-staff-button', 'rename-part-button'].includes(target.id) || !currentScore) return; event.stopImmediatePropagation(); if (target.id === 'add-part-button') return applyCommand({ type: 'add_part', name: `Piano ${currentScore.parts.length + 1}`, short_name: '', clefs: ['Treble'], midi_channel: Math.min(15, currentScore.parts.length), midi_program: 0 }, 'AddPart').then(refresh).catch((error) => uiAlert(`パートを追加できませんでした: ${userFacingError(error)}`)); if (target.id === 'delete-part-button') { if (currentScore.parts.length <= 1) return; return applyCommand({ type: 'delete_part', part_index: activePartIndex }, 'DeletePart').then(() => { activePartIndex = Math.max(0, activePartIndex - 1); refresh(); }).catch((error) => uiAlert(`パートを削除できませんでした: ${userFacingError(error)}`)); } if (target.id === 'add-staff-button') return applyCommand({ type: 'add_staff', part_index: activePartIndex, clef: 'Treble' }, 'AddStaff').then(refresh).catch((error) => uiAlert(`譜表を追加できませんでした: ${userFacingError(error)}`)); if (target.id === 'delete-staff-button') { if ((currentScore.parts?.[activePartIndex]?.staves?.length || 1) <= 1) return; return applyCommand({ type: 'delete_staff', part_index: activePartIndex, staff_index: currentScore.parts[activePartIndex].staves.length - 1 }, 'DeleteStaff').then(refresh).catch((error) => uiAlert(`譜表を削除できませんでした: ${userFacingError(error)}`)); } const name = await uiPrompt('Part name', currentScore.parts[activePartIndex]?.name || `Part ${activePartIndex + 1}`); if (name?.trim()) applyCommand({ type: 'set_part_name', part_index: activePartIndex, name: name.trim(), short_name: '' }, 'SetPartName').then(refresh).catch((error) => uiAlert(`パート名を変更できませんでした: ${userFacingError(error)}`)); }, true); }
function installActivePartControls() {
  const meta = $('score-meta');
  const selector = document.createElement('select'); selector.id = 'part-select'; selector.setAttribute('aria-label', 'Active part');
  const actions = [['add-part-button', '＋ Part'], ['delete-part-button', '− Part'], ['add-staff-button', '＋ Staff'], ['delete-staff-button', '− Staff'], ['rename-part-button', 'Rename Part']].map(([id, label]) => { const button = document.createElement('button'); button.id = id; button.className = 'quiet'; button.type = 'button'; button.textContent = label; return button; });
  meta.insertBefore(selector, $('mixer-button'));
  actions.forEach((button) => meta.insertBefore(button, $('mixer-button')));
  const refresh = () => {
    const parts = currentScore?.parts || [];
    activePartIndex = Math.min(activePartIndex, Math.max(0, parts.length - 1));
    selector.replaceChildren(...parts.map((part, index) => { const option = document.createElement('option'); option.value = String(index); option.textContent = part.name || `Part ${index + 1}`; return option; }));
    selector.value = String(activePartIndex);
    selector.disabled = parts.length === 0;
    $('delete-part-button').disabled = parts.length <= 1;
    const staffCount = parts[activePartIndex]?.staves?.length || 0;
    $('delete-staff-button').disabled = staffCount <= 1;
  };
  const execute = async (command, label, message) => { try { await applyCommand(command, label); refresh(); } catch (error) { uiAlert(`${message}: ${userFacingError(error)}`); } };
  selector.addEventListener('change', () => { activePartIndex = Number(selector.value); refresh(); updateScoreHeader(); refreshStaffSelector(); applyPartView(); });
  $('add-part-button').addEventListener('click', () => { if (!currentScore) return; return execute({ type: 'add_part', name: `Piano ${currentScore.parts.length + 1}`, short_name: '', clefs: ['Treble'], midi_channel: Math.min(15, currentScore.parts.length), midi_program: 0 }, 'AddPart', 'パートを追加できませんでした'); });
  $('delete-part-button').addEventListener('click', () => { if (!currentScore || currentScore.parts.length <= 1) return; const target = activePartIndex; return execute({ type: 'delete_part', part_index: target }, 'DeletePart', 'パートを削除できませんでした').then(() => { activePartIndex = Math.max(0, Math.min(target, (currentScore?.parts?.length || 1) - 1)); refresh(); }); });
  $('add-staff-button').addEventListener('click', () => { if (!currentScore) return; return execute({ type: 'add_staff', part_index: activePartIndex, clef: 'Treble' }, 'AddStaff', '譜表を追加できませんでした'); });
  $('delete-staff-button').addEventListener('click', () => { const staffCount = currentScore?.parts?.[activePartIndex]?.staves?.length || 0; if (staffCount <= 1) return; return execute({ type: 'delete_staff', part_index: activePartIndex, staff_index: staffCount - 1 }, 'DeleteStaff', '譜表を削除できませんでした'); });
  $('rename-part-button').addEventListener('click', async () => { const part = currentScore?.parts?.[activePartIndex]; if (!part) return; const name = await uiPrompt('Part name', part.name || `Part ${activePartIndex + 1}`); if (name?.trim()) await execute({ type: 'set_part_name', part_index: activePartIndex, name: name.trim(), short_name: '' }, 'SetPartName', 'パート名を変更できませんでした'); });
  window.addEventListener('score-changed', refresh);
  refresh();
}
function installPartExport() { const button = document.createElement('button'); button.id = 'export-part-button'; button.className = 'quiet'; button.textContent = 'Export Part'; $('score-meta').insertBefore(button, $('mixer-button')); button.addEventListener('click', async () => { if (!currentScore) return; try { const part = await window.acorde.extractPart(currentScore, activePartIndex); const report = await window.acorde.serializeMusicxmlReport(part); showDiagnostics(report); const saved = await window.acorde.saveScore({ suggestedName: `${part.parts[0]?.name || 'part'}.musicxml`, content: report.output }); if (saved) $('file-name').textContent = saved.split('/').pop(); } catch (error) { uiAlert(`パートを書き出せませんでした: ${userFacingError(error)}`); } }); }
function installPartMidiExport() { const button = document.createElement('button'); button.id = 'export-part-midi-button'; button.className = 'quiet'; button.textContent = 'Part MIDI'; $('score-meta').insertBefore(button, $('mixer-button')); button.addEventListener('click', async () => { if (!currentScore) return; try { const part = await window.acorde.extractPart(currentScore, activePartIndex); const report = await window.acorde.serializeMidiReport(part); showDiagnostics(report); const saved = await window.acorde.saveMidi({ suggestedName: `${part.parts[0]?.name || 'part'}.mid`, data: report.output }); if (saved) $('file-name').textContent = saved.split('/').pop(); } catch (error) { uiAlert(`パートMIDIを書き出せませんでした: ${userFacingError(error)}`); } }); }
function installPresentationControls() { const actions = document.querySelector('.top-actions'); const preset = document.createElement('select'); preset.id = 'page-preset'; preset.setAttribute('aria-label', 'Page preset'); preset.innerHTML = '<option value="a4">A4</option><option value="letter">Letter</option><option value="a3">A3</option><option value="a3">A3</option><option value="compact">Compact (A5)</option>'; const orientation = document.createElement('select'); orientation.id = 'page-orientation'; orientation.setAttribute('aria-label', 'Page orientation'); orientation.innerHTML = '<option value="portrait">Portrait</option><option value="landscape">Landscape</option>'; const margin = document.createElement('select'); margin.id = 'page-margin'; margin.setAttribute('aria-label', 'Page margin'); margin.innerHTML = '<option value="standard">Standard margin</option><option value="narrow">Narrow margin</option><option value="wide">Wide margin</option>'; const svg = document.createElement('button'); svg.id = 'svg-save-button'; svg.className = 'quiet'; svg.textContent = 'Export SVG'; const pdf = document.createElement('button'); pdf.id = 'pdf-save-button'; pdf.className = 'quiet'; pdf.textContent = 'Export PDF'; const print = document.createElement('button'); print.id = 'print-button'; print.className = 'quiet'; print.textContent = 'Print'; actions.insertBefore(preset, $('midi-save-button')); actions.insertBefore(orientation, $('midi-save-button')); actions.insertBefore(margin, $('midi-save-button')); actions.insertBefore(svg, $('midi-save-button')); actions.insertBefore(pdf, $('midi-save-button')); actions.append(print); const exportIds = ['abc-save-button', 'page-preset', 'page-orientation', 'page-margin', 'svg-save-button', 'pdf-save-button', 'midi-save-button', 'print-button']; const exportMenu = document.createElement('details'); exportMenu.id = 'export-menu'; exportMenu.className = 'export-menu'; const exportSummary = document.createElement('summary'); exportSummary.textContent = 'Export'; exportMenu.append(exportSummary); const exportElements = exportIds.map((id) => $(id)).filter(Boolean); exportElements.forEach((element) => exportMenu.append(element)); actions.insertBefore(exportMenu, actions.firstChild); const presets = { a4: { width: 1200, staffSize: 10, measuresPerSystem: 4 }, letter: { width: 1200, staffSize: 10, measuresPerSystem: 4 }, compact: { width: 900, staffSize: 8, measuresPerSystem: 5 }, a3: { width: 1600, staffSize: 10, measuresPerSystem: 5 } }; const margins = { standard: 0.4, narrow: 0.2, wide: 0.7 }; const pageNames = { a4: 'A4', letter: 'Letter', compact: 'A5', a3: 'A3' }; const pageConfig = () => `${pageNames[preset.value]} ${orientation.value}, margin ${margins[margin.value]}in`; svg.addEventListener('click', async () => { if (!currentScore) return; try { const output = await window.acorde.renderSvg(currentScore, presets[preset.value].width, presets[preset.value]); const saved = await window.acorde.saveScore({ suggestedName: `score-${preset.value}.svg`, content: output }); if (saved) $('file-name').textContent = saved.split('/').pop(); } catch (error) { uiAlert(`SVGを書き出せませんでした: ${userFacingError(error)}`); } }); pdf.addEventListener('click', async () => { if (!currentScore) return; try { showDiagnostics({ format: 'pdf', diagnostics: [{ code: 'print.page-config', severity: 'Info', preserved_value: pageConfig() }] }); const saved = await window.acorde.savePdf({ score: currentScore, suggestedName: `score-${preset.value}.pdf`, pageSize: pageNames[preset.value], landscape: orientation.value === 'landscape', margin: margins[margin.value] }); if (saved) $('file-name').textContent = saved.split('/').pop(); } catch (error) { uiAlert(`PDFを書き出せませんでした: ${userFacingError(error)}`); } }); print.addEventListener('click', () => { showDiagnostics({ format: 'print', diagnostics: [{ code: 'print.page-config', severity: 'Info', preserved_value: pageConfig() }] }); const printStyle = document.getElementById('print-page-config') || document.head.appendChild(Object.assign(document.createElement('style'), { id: 'print-page-config' })); printStyle.textContent = `@media print { @page { size: ${pageNames[preset.value]} ${orientation.value}; margin: ${margins[margin.value]}in; } }`; window.print(); }); }
function installRenderDiagnostics() { $('svg-save-button').addEventListener('click', async (event) => { event.stopImmediatePropagation(); if (!currentScore) return; const presets = { a4: { width: 1200, staffSize: 10, measuresPerSystem: 4 }, letter: { width: 1200, staffSize: 10, measuresPerSystem: 4 }, compact: { width: 900, staffSize: 8, measuresPerSystem: 5 }, a3: { width: 1600, staffSize: 10, measuresPerSystem: 5 } }; const preset = $('page-preset').value; try { const metadata = await window.acorde.renderSvgMetadata(currentScore, presets[preset].width, presets[preset]); const output = await window.acorde.renderSvg(currentScore, presets[preset].width, presets[preset]); showSvgGeometryDiagnostics(output, metadata); const saved = await window.acorde.saveScore({ suggestedName: `score-${preset}.svg`, content: output }); if (saved) $('file-name').textContent = saved.split('/').pop(); } catch (error) { uiAlert(`SVGを書き出せませんでした: ${userFacingError(error)}`); } }, true); }
function selectRenderedNote(note, extendRange = false) {
  contextTarget = null;
  $('score').querySelectorAll('.acorde-selected').forEach((item) => item.classList.remove('acorde-selected'));
  note.classList.add('acorde-selected');
  note.focus({ preventScroll: true });
  const address = ['part', 'staff', 'measure', 'voice', 'note'].reduce((value, key) => ({ ...value, [key]: Number(note.dataset[key]) }), {});
  if (extendRange && selectedAddress && selectedAddress.part === address.part && selectedAddress.staff === address.staff) {
    selectedRange = [Math.min(selectedAddress.measure, address.measure), Math.max(selectedAddress.measure, address.measure)];
    $('score').querySelectorAll('[data-acorde-kind="measure"]').forEach((measure) => measure.classList.toggle('acorde-range', Number(measure.dataset.measure) >= selectedRange[0] && Number(measure.dataset.measure) <= selectedRange[1]));
  } else if (!extendRange) selectedRange = null;
  selectedAddress = address;
  refreshSelectionActions();
  activeVoiceIndex = address.voice;
  const voiceSelector = $('voice-select');
  if (voiceSelector) { refreshVoiceSelector(); voiceSelector.value = String(activeVoiceIndex); }
  const staffSelector = $('staff-select');
  if (staffSelector) { staffSelector.value = String(address.staff); }
  const item = currentScore?.parts?.[address.part]?.staves?.[address.staff]?.measures?.[address.measure]?.voices?.[address.voice]?.[address.note];
  if (item) { $('duration-select').value = String(item.duration || 'quarter').toLowerCase(); $('dot-toggle').checked = Number(item.dot_count || 0) > 0; $('tuplet-select').value = item.tuplet ? `${item.tuplet.actual_notes}:${item.tuplet.normal_notes}` : ''; syncNoteInputToolbar(); $('dynamic-select').value = item.dynamic || ''; $('grace-select').value = item.is_grace ? (item.grace_slash ? 'acciaccatura' : 'appoggiatura') : ''; }
  selectionPlayButton.disabled = !selectedRange;
  selectionPlayButton.title = selectedRange ? `Play measures ${selectedRange[0] + 1}–${selectedRange[1] + 1}` : 'Select a measure range first';
  renderNavigator();
  refreshSelectionProperties();
}
function currentRenderOptions() {
  const scorePaper = document.querySelector('.score-paper');
  const available = scorePaper?.clientWidth ? scorePaper.clientWidth - 32 : 900;
  return window.AcordeRenderPolicy.options(available, layoutDensity);
}
async function renderCurrentScore() {
  const options = currentRenderOptions();
  return window.acorde.renderCurrent(options.width, options);
}
function showScoreContextMenuForTarget(target) {
  if (!target || !currentScore) return;
  const kind = target.dataset.acordeKind;
  if (kind === 'note' || kind === 'rest') {
    selectRenderedNote(target);
    contextTarget = { kind, ...['part', 'staff', 'measure', 'voice', 'note'].reduce((value, key) => ({ ...value, [key]: Number(target.dataset[key]) }), {}) };
  } else {
    const part = Number(target.dataset.part);
    const staff = Number(target.dataset.staff);
    const measure = Number(target.dataset.measure);
    selectedRange = [measure, measure];
    $('score').querySelectorAll('[data-acorde-kind="measure"]').forEach((item) => item.classList.toggle('acorde-range', Number(item.dataset.measure) === measure));
    contextTarget = { kind, part, staff, measure, ...(kind === 'measure-text' ? { textIndex: Number(target.dataset.textIndex) } : {}) };
    syncSelectionPlaybackControl();
  }
  const measureCount = currentScore.parts?.[contextTarget.part]?.staves?.[contextTarget.staff]?.measures?.length || 0;
  window.acorde.showScoreContextMenu?.({ hasScore: true, kind, canDelete: kind !== 'measure' || measureCount > 1, shortcutOverrides });
}
function installMeasureHitAreas() {
  const svg = $('score').querySelector('svg');
  const scoreRoot = svg?.querySelector('.acorde-score');
  if (!scoreRoot || !currentScore) return;
  const measuresPerSystem = currentRenderOptions().measuresPerSystem;
  const markers = [...svg.querySelectorAll('[data-acorde-kind="measure"]:not(.acorde-measure-hit-area)')];
  // Read every staff box before inserting anything: a getBBox after a DOM write
  // forces a new layout, which made each edit of a long score take seconds.
  const staffBounds = new Map([...svg.querySelectorAll('[data-acorde-kind="staff-group"]')].map((group) => [`${group.dataset.part}:${group.dataset.staff}:${group.dataset.row}`, group.getBBox?.()]));
  const hitAreas = markers.map((marker) => {
    const part = Number(marker.dataset.part); const staff = Number(marker.dataset.staff); const measure = Number(marker.dataset.measure);
    const measureCount = currentScore.parts?.[part]?.staves?.[staff]?.measures?.length || 0;
    const row = Math.floor(measure / measuresPerSystem);
    const area = window.AcordeRenderPolicy.measureHitArea(measure, measureCount, measuresPerSystem, staffBounds.get(`${part}:${staff}:${row}`));
    if (!area) return null;
    const hitArea = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
    hitArea.setAttribute('class', 'acorde-measure-hit-area'); hitArea.setAttribute('data-acorde-kind', 'measure'); hitArea.setAttribute('data-part', String(part)); hitArea.setAttribute('data-staff', String(staff)); hitArea.setAttribute('data-measure', String(measure));
    hitArea.setAttribute('x', String(area.x)); hitArea.setAttribute('y', String(area.y)); hitArea.setAttribute('width', String(area.width)); hitArea.setAttribute('height', String(area.height)); hitArea.setAttribute('fill', 'transparent'); hitArea.setAttribute('pointer-events', 'all');
    return hitArea;
  });
  const fragment = document.createDocumentFragment();
  fragment.append(...hitAreas.filter(Boolean).reverse());
  scoreRoot.insertBefore(fragment, scoreRoot.firstChild);
}
function sanitizedScoreSvg(svg) {
  const parsed = new DOMParser().parseFromString(String(svg), 'image/svg+xml');
  const root = parsed.documentElement;
  if (root.localName !== 'svg' || parsed.querySelector('parsererror')) throw new Error('Rendered score is not valid SVG');
  root.querySelectorAll('script, foreignObject, iframe, object, embed, audio, video, image, a, animate, animateMotion, animateTransform, set').forEach((element) => element.remove());
  root.querySelectorAll('*').forEach((element) => [...element.attributes].forEach((attribute) => {
    const name = attribute.name.toLowerCase(); const value = attribute.value.trim();
    if (name.startsWith('on') || ((name === 'href' || name === 'xlink:href') && !value.startsWith('#'))) element.removeAttribute(attribute.name);
  }));
  return document.importNode(root, true);
}
function updateRenderedScore(svg) {
  updateEngineIndicator('ready');
  $('score').replaceChildren(sanitizedScoreSvg(svg));
  const interactiveSvg = $('score').querySelector('svg');
  if (interactiveSvg) { interactiveSvg.setAttribute('role', 'group'); interactiveSvg.setAttribute('aria-label', interactiveSvg.querySelector('title')?.textContent || 'Editable score'); }
  installMeasureHitAreas();
  playbackNoteByAddress.clear();
  highlightedPlaybackNote = null;
  highlightedPlaybackAddress = null;
  refreshSelectionActions();
  applyPartView();
  renderNavigator();
  renderTimeline();
  renderDocumentTabs();
  $('score').querySelectorAll('[data-acorde-kind="note"]').forEach((note) => {
    playbackNoteByAddress.set(note.dataset.noteAddr, note);
    note.setAttribute('tabindex', '0');
    note.setAttribute('role', 'button');
    note.setAttribute('aria-label', `Score note, measure ${Number(note.dataset.measure) + 1}, voice ${Number(note.dataset.voice) + 1}, note ${Number(note.dataset.note) + 1}`);
    note.addEventListener('click', async (event) => {
      const address = ['part', 'staff', 'measure', 'voice', 'note'].reduce((value, key) => ({ ...value, [key]: Number(note.dataset[key]) }), {});
      window.dispatchEvent(new CustomEvent('score-note-click', { detail: address }));
      if (toolMode === 'tie') {
        try { await applyCommand({ type: 'toggle_tie', part_index: address.part, staff_index: address.staff, measure_index: address.measure, voice: address.voice, note_index: address.note }, 'ToggleTie'); } catch (error) { uiAlert(`タイを変更できませんでした: ${userFacingError(error)}`); }
        return;
      }
      if (toolMode === 'slur') {
        if (!slurStart) { slurStart = address; selectRenderedNote(note); return; }
        try { await applyCommand({ type: 'toggle_slur', start: slurStart, end: address }, 'ToggleSlur'); slurStart = null; } catch (error) { uiAlert(`スラーを変更できませんでした: ${userFacingError(error)}`); }
        return;
      }
      if (toolMode === 'hairpin') {
        if (!hairpinStart) { hairpinStart = address; selectRenderedNote(note); return; }
        if (hairpinStart.part !== address.part || hairpinStart.staff !== address.staff || hairpinStart.measure !== address.measure || hairpinStart.voice !== address.voice || hairpinStart.note >= address.note) { hairpinStart = address; selectRenderedNote(note); return; }
        try { await applyCommand({ type: 'add_hairpin', part_index: address.part, staff_index: address.staff, measure_index: address.measure, voice: address.voice, start_note_idx: hairpinStart.note, end_note_idx: address.note, kind: $('hairpin-kind').value }, 'AddHairpin'); hairpinStart = null; } catch (error) { uiAlert(`ヘアピンを変更できませんでした: ${userFacingError(error)}`); }
        return;
      }
      if (toolMode === 'ottava') {
        if (!ottavaStart) { ottavaStart = address; selectRenderedNote(note); return; }
        if (ottavaStart.part !== address.part || ottavaStart.staff !== address.staff || ottavaStart.measure !== address.measure || ottavaStart.voice !== address.voice || ottavaStart.note >= address.note) { ottavaStart = address; selectRenderedNote(note); return; }
        const start = ottavaStart; const selectedKind = $('ottava-kind').value; const clearing = selectedKind === 'clear';
        try { await applyCommand({ type: 'batch', label: clearing ? 'ClearOttava' : 'SetOttava', commands: [{ type: 'set_ottava', part_index: start.part, staff_index: start.staff, measure_index: start.measure, voice: start.voice, note_index: start.note, ottava_start: clearing ? null : selectedKind, ottava_end: false }, { type: 'set_ottava', part_index: address.part, staff_index: address.staff, measure_index: address.measure, voice: address.voice, note_index: address.note, ottava_start: null, ottava_end: clearing ? false : true }] }, clearing ? 'ClearOttava' : 'SetOttava'); ottavaStart = null; } catch (error) { uiAlert(`オッターヴァを変更できませんでした: ${userFacingError(error)}`); }
        return;
      }
      if (toolMode === 'pedal') {
        if (!pedalStart) { pedalStart = address; selectRenderedNote(note); return; }
        if (pedalStart.part !== address.part || pedalStart.staff !== address.staff || pedalStart.measure !== address.measure || pedalStart.voice !== address.voice || pedalStart.note >= address.note) { pedalStart = address; selectRenderedNote(note); return; }
        try { await applyCommand({ type: 'add_pedal', part_index: address.part, staff_index: address.staff, measure_index: address.measure, voice: address.voice, start_note_idx: pedalStart.note, end_note_idx: address.note }, 'AddPedal'); pedalStart = null; } catch (error) { uiAlert(`ペダルを変更できませんでした: ${userFacingError(error)}`); }
        return;
      }
      selectRenderedNote(note, event.shiftKey);
    });
    note.addEventListener('keydown', (event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); selectRenderedNote(note, event.shiftKey); } else if (event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10')) { event.preventDefault(); showScoreContextMenuForTarget(note); } });
  });
  const addAtMeasure = async (measure, event) => {
    if (toolMode === 'select') return;
    event.stopPropagation();
    if (!currentScore) return;
    const part = Number(measure.dataset.part); const staff = Number(measure.dataset.staff); const measureIndex = Number(measure.dataset.measure);
    const voices = currentScore.parts?.[part]?.staves?.[staff]?.measures?.[measureIndex]?.voices || [];
    const voiceIndex = Math.min(activeVoiceIndex, Math.max(0, voices.length - 1));
    const voice = voices[voiceIndex] || [];
    const isRest = toolMode === 'rest';
    const bounds = measure.getBoundingClientRect();
    const ratio = bounds.width ? Math.max(0, Math.min(1, (event.clientX - bounds.left) / bounds.width)) : 0;
    const position = Math.round(ratio * voice.length);
    const tuple = $('tuplet-select').value ? $('tuplet-select').value.split(':').map(Number) : null;
    const command = { type: 'add_note', part_index: part, staff_index: staff, measure_index: measureIndex, voice: voiceIndex, position, pitch: isRest ? null : { step: 'C', octave: 4, alter: 0 }, duration: engineDuration($('duration-select').value), dot_count: $('dot-toggle').checked ? 1 : 0, is_rest: isRest, tuplet: tuple ? { actual_notes: tuple[0], normal_notes: tuple[1] } : null };
    try { await applyCommand(command, isRest ? 'AddRest' : 'AddNote'); } catch (error) { uiAlert(`入力できませんでした: ${userFacingError(error)}`); }
  };
  const measureHitAreas = [...$('score').querySelectorAll('.acorde-measure-hit-area')];
  measureHitAreas.forEach((measure) => { measure.setAttribute('tabindex', '0'); measure.setAttribute('role', 'button'); measure.setAttribute('aria-label', `Measure ${Number(measure.dataset.measure) + 1}`); measure.addEventListener('keydown', (event) => { if (event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10')) { event.preventDefault(); showScoreContextMenuForTarget(measure); } }); measure.addEventListener('click', (event) => addAtMeasure(measure, event)); });
  interactiveSvg?.addEventListener('click', (event) => {
    if (toolMode === 'select' || event.target.closest?.('[data-acorde-kind="note"], [data-acorde-kind="rest"], .acorde-measure-hit-area')) return;
    const measure = measureHitAreas.find((candidate) => { const bounds = candidate.getBoundingClientRect(); return event.clientX >= bounds.left && event.clientX <= bounds.right && event.clientY >= bounds.top && event.clientY <= bounds.bottom; });
    if (measure) void addAtMeasure(measure, event);
  });
  $('score').querySelectorAll('[data-acorde-kind="measure-text"]').forEach((text) => { text.setAttribute('tabindex', '0'); text.setAttribute('role', 'button'); text.addEventListener('keydown', (event) => { if (event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10')) { event.preventDefault(); showScoreContextMenuForTarget(text); } }); });
  const scoreElement = $('score');
  if (scoreElement.dataset.contextMenuBound !== 'true') scoreElement.addEventListener('contextmenu', (event) => {
    const target = event.target.closest?.('[data-acorde-kind="note"], [data-acorde-kind="rest"], [data-acorde-kind="measure-text"], [data-acorde-kind="measure"]');
    if (!target || !currentScore) return;
    event.preventDefault();
    event.stopPropagation();
    showScoreContextMenuForTarget(target);
  });
  scoreElement.dataset.contextMenuBound = 'true';
  syncSelectionPlaybackControl();
  window.dispatchEvent(new Event('score-changed'));
}
function commitRenderedScore(svg) { return renderCoordinator.commit(svg, updateRenderedScore); }
async function renderAndUpdateCurrentScore() { return renderCoordinator.render(renderCurrentScore, updateRenderedScore); }
function showDiagnostics(report) { lastDiagnosticsReport = report || null; const diagnostics = Array.isArray(report?.diagnostics) ? report.diagnostics : []; const losses = diagnostics.filter((item) => item?.loss_reason).length; const host = $('diagnostics'); host.classList.toggle('hidden', diagnostics.length === 0); host.setAttribute('role', diagnostics.length ? 'status' : 'none'); const exportButton = $('diagnostics-export'); host.replaceChildren(); if (diagnostics.length) { const heading = document.createElement('strong'); heading.textContent = `${String(report?.format || 'score')} · ${diagnostics.length} diagnostic${diagnostics.length > 1 ? 's' : ''}${losses ? ` · ${losses} loss` : ''}`; const detail = document.createElement('span'); detail.textContent = window.AcordeFidelity.summarizeDiagnostics(diagnostics).map(({ item, count }) => `[${item.severity || 'Info'}] ${item.code || 'unknown'}${count > 1 ? ` ×${count}` : ''}: ${item.loss_reason || `preserved ${item.preserved_value || 'value'}`}${count === 1 && item.source_location ? ` (${item.source_location})` : ''}`).join(' · '); host.append(heading, detail); } if (exportButton) { exportButton.classList.toggle('hidden', diagnostics.length === 0); host.append(exportButton); } }
const baseShowDiagnostics = showDiagnostics; showDiagnostics = (report) => { if (report?.format === 'pdf' || report?.format === 'print') { const config = report.diagnostics?.find((item) => item.code === 'print.page-config')?.preserved_value || ''; const match = config.match(/^(A4|Letter|A5)\s+(portrait|landscape),\s+margin\s+([0-9.]+)in/); if (match) { const geometry = window.AcordePrintGeometry.calculate(match[1], match[2], Number(match[3])); report = { ...report, diagnostics: [...(report.diagnostics || []), { code: 'print.page-geometry', severity: geometry.valid ? 'Info' : 'Warning', ...(geometry.valid ? { preserved_value: `page ${Math.round(geometry.width_points)} × ${Math.round(geometry.height_points)}pt; printable ${Math.round(geometry.content_width_points)} × ${Math.round(geometry.content_height_points)}pt` } : { loss_reason: 'page margins leave no printable area' }) }] }; } } baseShowDiagnostics(report); };
function showSvgGeometryDiagnostics(svg, metadata) { const root = svg.match(/<svg\b[^>]*>/i)?.[0] || ''; const width = root.match(/\bwidth="([^"]+)"/i)?.[1] || 'unknown'; const height = root.match(/\bheight="([^"]+)"/i)?.[1] || 'unknown'; const viewBox = root.match(/\bviewBox="([^"]+)"/i)?.[1] || 'unknown'; const viewBoxValues = viewBox === 'unknown' ? [] : viewBox.trim().split(/[ ,]+/).map(Number); const validViewBox = viewBoxValues.length === 4 && viewBoxValues.every(Number.isFinite) && viewBoxValues[2] > 0 && viewBoxValues[3] > 0; const dimension = (value) => { const match = value.match(/^([0-9]+(?:\.[0-9]+)?)(?:px)?$/i); return match ? Number(match[1]) : null; }; const widthValue = dimension(width); const heightValue = dimension(height); const validDimensions = widthValue != null && heightValue != null && widthValue > 0 && heightValue > 0; const complete = width !== 'unknown' && height !== 'unknown' && viewBox !== 'unknown'; const valid = complete && validDimensions && validViewBox; const geometryMessage = valid ? `output ${width} × ${height}; viewBox ${viewBox}` : complete ? 'SVG root geometry is present but invalid; width, height, and viewBox must contain positive numeric values' : 'SVG root geometry is incomplete; width, height, and viewBox could not all be read'; showDiagnostics({ format: 'svg', diagnostics: [{ code: 'render.svg-geometry', severity: valid ? 'Info' : 'Warning', ...(valid ? { preserved_value: geometryMessage } : { loss_reason: geometryMessage }) }, { code: 'render.vector-glyphs', severity: 'Info', preserved_value: `embedded vector glyphs; ${metadata.note_count} notes, ${metadata.measure_count} measures` }, { code: 'render.accessible-text', severity: 'Info', preserved_value: metadata.accessible_text }] }); }
function addComposerAbcExportWarnings(report, score) {
  const next = { ...report, diagnostics: [...(report?.diagnostics || [])] };
  const measures = (score?.parts || []).flatMap((part) => (part.staves || []).flatMap((staff) => staff.measures || []));
  const notes = measures.flatMap((measure) => measure.voices || []).flat();
  const hasUnrepresentableVoices = (score?.parts || []).some((part) => (part.staves || []).length > 1 || (part.staves || []).some((staff) => (staff.measures || []).some((measure) => (measure.voices || []).length > 1)));
  const hasUnrepresentableAnnotations = notes.some((note) => note.articulations?.length || note.dynamic || note.tie_start || note.tie_end || note.tuplet || note.chord_symbol || note.is_grace || note.ottava_start || note.ottava_end || note.lyric || note.pedal_start || note.pedal_end || note.slur_start || note.slur_end || note.arpeggiate || note.technique_text || note.fingering != null || note.string_number != null || (note.note_head && note.note_head !== 'Normal') || note.is_cue || note.trill_line_start || note.trill_line_end);
  const hasUnrepresentableSpanners = notes.some((note) => note.glissando_start || note.glissando_end || note.cross_staff);
  const hasStyledText = measures.some((measure) => measure.texts?.length);
  const hasUnrepresentableMeasureData = measures.some((measure) => measure.navigation || measure.volta || measure.expression_text || measure.rehearsal_mark || measure.tempo || measure.time_sig || measure.key_sig || (measure.barline_left && measure.barline_left !== 'Normal') || (measure.barline_right && measure.barline_right !== 'Normal')) || ['lyricist', 'copyright', 'work_number', 'movement_title'].some((field) => score?.metadata?.[field]);
  if (hasUnrepresentableVoices) next.diagnostics.push({ code: 'composer.abc-lossy-voices', severity: 'Warning', loss_reason: 'ABC export preserves only the first staff and voice of each part' });
  if (hasUnrepresentableAnnotations || hasUnrepresentableMeasureData) next.diagnostics.push({ code: 'composer.abc-lossy-notation', severity: 'Warning', loss_reason: 'ABC export preserves basic pitch, duration, rest, and chord tones; other notation annotations may be omitted' });
  if (hasUnrepresentableSpanners) next.diagnostics.push({ code: 'composer.abc-lossy-spanners', severity: 'Warning', loss_reason: 'ABC export cannot preserve glissando or cross-staff placement' });
  if (hasStyledText) next.diagnostics.push({ code: 'composer.abc-lossy-text-styles', severity: 'Warning', loss_reason: 'ABC export cannot preserve MusicXML text styles and measure-level styled text' });
  return next;
}
function renderAiPreview() { const list = $('command-preview'); list.replaceChildren(...aiProposal.commands.map((command) => { const item = document.createElement('li'); const pitch = command.pitch; item.textContent = `${command.is_rest ? 'Add rest' : `Add ${pitch.step}${pitch.octave}`} · ${command.duration} · measure ${command.measure_index + 1}, voice ${command.voice + 1}`; return item; })); $('suggestion-count').textContent = `${aiProposal.commands.length} operations · review before apply`; }
async function applyCommand(command, label = 'Composer') {
  currentScore = await window.acorde.applyCommand(command, label);
  markDirty();
  updateScoreHeader();
  await renderAndUpdateCurrentScore();
  history.past.push(command); history.future.length = 0; scoreCommands.push(command); updateHistory();
}

renderNotes();
installActivePartControls();
function installPartGroupControl() { const button = document.createElement('button'); button.id = 'part-group-button'; button.className = 'quiet'; button.textContent = 'Part group'; $('score-meta').insertBefore(button, $('mixer-button')); button.addEventListener('click', async () => { if (!currentScore || currentScore.parts.length < 2) return uiAlert('Part groupには2つ以上のpartが必要です。'); const first = Number(await uiPrompt(`First part (1-${currentScore.parts.length})`, '1')); const last = Number(await uiPrompt(`Last part (${first || 1}-${currentScore.parts.length})`, String(currentScore.parts.length))); if (!Number.isInteger(first) || !Number.isInteger(last) || first < 1 || last < first || last > currentScore.parts.length) return; const symbol = await uiPrompt('Group symbol: Bracket, Brace, Line', 'Bracket'); if (symbol === null) return; const normalized = symbol.trim().toLowerCase(); const groupSymbol = normalized === 'brace' ? 'Brace' : normalized === 'line' ? 'Line' : normalized === 'bracket' ? 'Bracket' : null; if (!groupSymbol) return uiAlert('Group symbolは Bracket / Brace / Line のいずれかです。'); try { await applyCommand({ type: 'set_part_group', group: { first_part: first - 1, last_part: last - 1, symbol: groupSymbol, barlines_connect: true } }, 'SetPartGroup'); } catch (error) { uiAlert(`パートグループを変更できませんでした: ${userFacingError(error)}`); } }); }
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
partViewButton.addEventListener('click', () => { partViewOnly = !partViewOnly; applyPartView(); });
installPartExport();
installPartMidiExport();
function installAbcExport() { const button = document.createElement('button'); button.id = 'abc-save-button'; button.className = 'quiet'; button.textContent = 'Export ABC'; const actions = document.querySelector('.top-actions'); actions.insertBefore(button, $('midi-save-button')); button.addEventListener('click', async () => { if (!currentScore) return; try { const report = addComposerAbcExportWarnings(await window.acorde.serializeAbcReport(currentScore), currentScore); showDiagnostics(report); const saved = await window.acorde.saveScore({ suggestedName: 'morning-sketch.abc', content: report.output }); if (saved) $('file-name').textContent = saved.split(/[\\/]/).pop(); } catch (error) { uiAlert(`ABCを書き出せませんでした: ${userFacingError(error)}`); } }); }
installAbcExport();
installPresentationControls();
function installPrintSettingsPersistence() { const defaults = { preset: 'a4', orientation: 'portrait', margin: 'standard' }; const saved = { ...defaults, ...storedJson(PRINT_SETTINGS_KEY, {}) }; const preset = $('page-preset'); const orientation = $('page-orientation'); const margin = $('page-margin'); if (!preset || !orientation || !margin) return; const hasOption = (select, value) => Array.from(select.options).some((option) => option.value === value); if (hasOption(preset, saved.preset)) preset.value = saved.preset; if (hasOption(orientation, saved.orientation)) orientation.value = saved.orientation; if (hasOption(margin, saved.margin)) margin.value = saved.margin; const persist = () => storeJson(PRINT_SETTINGS_KEY, { preset: preset.value, orientation: orientation.value, margin: margin.value }); [preset, orientation, margin].forEach((control) => control.addEventListener('change', persist)); persist(); }
installPrintSettingsPersistence();
function copySelectValue(fromId, toId) {
  const from = $(fromId); const to = $(toId);
  if (from && to && Array.from(to.options).some((option) => option.value === from.value)) to.value = from.value;
}
function openPageSettings() {
  copySelectValue('page-preset', 'page-layout-preset');
  copySelectValue('page-orientation', 'page-layout-orientation');
  copySelectValue('page-margin', 'page-layout-margin');
  $('page-layout-dialog')?.showModal();
  $('page-layout-preset')?.focus();
}
function applyPageSettings() {
  [['page-layout-preset', 'page-preset'], ['page-layout-orientation', 'page-orientation'], ['page-layout-margin', 'page-margin']].forEach(([fromId, toId]) => {
    const from = $(fromId); const to = $(toId);
    if (!from || !to || to.value === from.value) return;
    to.value = from.value;
    to.dispatchEvent(new Event('change', { bubbles: true }));
  });
  $('page-layout-dialog')?.close();
}
async function applyLayoutDensity(nextDensity) {
  const normalized = window.AcordeRenderPolicy?.normalizeDensity(nextDensity) || 'adaptive';
  const previous = layoutDensity;
  if (normalized === previous) return;
  layoutDensity = normalized;
  try {
    storeValue(LAYOUT_DENSITY_KEY, layoutDensity);
    if (currentScore) await renderAndUpdateCurrentScore();
  } catch (error) {
    layoutDensity = previous;
    storeValue(LAYOUT_DENSITY_KEY, previous);
    await uiAlert(`Layout density could not be applied: ${userFacingError(error)}`);
  }
}
function openLayoutDensity() {
  const select = $('layout-density-select');
  if (select) select.value = layoutDensity;
  $('layout-density-dialog')?.showModal();
  select?.focus();
}
$('page-layout-apply')?.addEventListener('click', applyPageSettings);
$('layout-density-apply')?.addEventListener('click', async () => {
  await applyLayoutDensity($('layout-density-select')?.value);
  $('layout-density-dialog')?.close();
});
function installPdfRenderDiagnostics() { $('pdf-save-button').addEventListener('click', async () => { if (!currentScore) return; const presets = { a4: { width: 1200, staffSize: 10, measuresPerSystem: 4 }, letter: { width: 1200, staffSize: 10, measuresPerSystem: 4 }, compact: { width: 900, staffSize: 8, measuresPerSystem: 5 }, a3: { width: 1600, staffSize: 10, measuresPerSystem: 5 } }; try { const metadata = await window.acorde.renderSvgMetadata(currentScore, presets[$('page-preset').value].width, presets[$('page-preset').value]); const svg = await window.acorde.renderSvg(currentScore, presets[$('page-preset').value].width, presets[$('page-preset').value]); const bounds = window.AcordePrintGeometry.analyzeSvgBounds(svg); const report = lastDiagnosticsReport || { format: 'pdf', diagnostics: [] }; const diagnostics = (report.diagnostics || []).filter((item) => !['render.vector-glyphs', 'render.accessible-text', 'render.clipping'].includes(item.code)); showDiagnostics({ ...report, format: 'pdf', diagnostics: [...diagnostics, { code: 'render.vector-glyphs', severity: 'Info', preserved_value: `embedded vector glyphs; ${metadata.note_count} notes, ${metadata.measure_count} measures` }, { code: 'render.accessible-text', severity: 'Info', preserved_value: metadata.accessible_text }, { code: 'render.clipping', severity: bounds.valid ? 'Info' : 'Warning', ...(bounds.valid ? { preserved_value: bounds.reason } : { loss_reason: bounds.reason }) }] }); } catch {} }); }
const baseShowSvgGeometryDiagnostics = showSvgGeometryDiagnostics; showSvgGeometryDiagnostics = (svg, metadata) => { baseShowSvgGeometryDiagnostics(svg, metadata); const bounds = window.AcordePrintGeometry.analyzeSvgBounds(svg); const report = lastDiagnosticsReport || { format: 'svg', diagnostics: [] }; showDiagnostics({ ...report, format: 'svg', diagnostics: [...(report.diagnostics || []), { code: 'render.clipping', severity: bounds.valid ? 'Info' : 'Warning', ...(bounds.valid ? { preserved_value: bounds.reason } : { loss_reason: bounds.reason }) }] }); };
function installSingleSvgExport() {
  const previous = $('svg-save-button'); if (!previous) return;
  const button = previous.cloneNode(true); previous.replaceWith(button);
  button.addEventListener('click', async () => {
    if (!currentScore) return;
    const presets = { a4: { width: 1200, staffSize: 10, measuresPerSystem: 4 }, letter: { width: 1200, staffSize: 10, measuresPerSystem: 4 }, compact: { width: 900, staffSize: 8, measuresPerSystem: 5 }, a3: { width: 1600, staffSize: 10, measuresPerSystem: 5 } };
    const preset = $('page-preset').value;
    try {
      const metadata = await window.acorde.renderSvgMetadata(currentScore, presets[preset].width, presets[preset]);
      const output = await window.acorde.renderSvg(currentScore, presets[preset].width, presets[preset]);
      showSvgGeometryDiagnostics(output, metadata);
      const saved = await window.acorde.saveScore({ suggestedName: `score-${preset}.svg`, content: output });
      if (saved) $('file-name').textContent = saved.split('/').pop();
    } catch (error) { uiAlert(`SVGを書き出せませんでした: ${userFacingError(error)}`); }
  });
}
installSingleSvgExport();
installPdfRenderDiagnostics();
function syncEditorAfterScoreChange() {
  if (currentScore) mixerState = window.AcordeMixerState.normalize(mixerState, currentScore.parts?.length || 0);
  if (currentScore) saveMixer();
  const selector = $('part-select');
  if (selector && currentScore) {
    const previous = activePartIndex;
    selector.replaceChildren(...currentScore.parts.map((part, index) => { const option = document.createElement('option'); option.value = index; option.textContent = part.name || `Part ${index + 1}`; return option; }));
    activePartIndex = Math.min(previous, Math.max(0, currentScore.parts.length - 1));
    selector.value = String(activePartIndex);
  }
  refreshVoiceSelector();
  refreshStaffSelector();
  applyPartView();
  refreshSelectionProperties();
}
window.addEventListener('score-changed', syncEditorAfterScoreChange);
updateZoom();
let recoverableDrafts = [];
async function offerRecovery() {
  const legacy = storedJson(LEGACY_AUTOSAVE_KEY);
  recoverableDrafts = await draftStore.list().catch(() => []);
  if (legacy?.score) recoverableDrafts.push({ session: null, name: 'score', savedAt: legacy.savedAt, score: legacy.score });
  if (!recoverableDrafts.length || currentScore) return;
  $('recovery-version').replaceChildren(...recoverableDrafts.map((draft, index) => new Option(`${draft.name} — ${new Date(draft.savedAt).toLocaleString()}`, String(index))));
  $('recovery').classList.remove('hidden'); $('first-use-guide').classList.add('hidden');
}
offerRecovery();
function revealQuickStartAfterRecovery() { if (storedValue('acorde-composer.quick-start-dismissed') !== '1') $('first-use-guide')?.classList.remove('hidden'); }
function userFacingError(error) { const message = String(error?.message || error || 'Unknown error'); if (message.includes('acorde engine stopped')) { updateEngineIndicator('unavailable'); return 'acorde engineを起動できませんでした。ページを再読み込みしてもう一度お試しください。'; } return message; }
function updateEngineIndicator(state) { const badge = document.querySelector('.engine-badge'); if (!badge) return; const label = badge.querySelector('small'); const pulse = badge.querySelector('.pulse'); const labels = { checking: 'Checking… · v3.4.0', ready: 'Ready · v3.4.0', unavailable: 'Unavailable · reload page' }; badge.setAttribute('role', 'status'); badge.setAttribute('aria-label', 'acorde engine status'); badge.setAttribute('aria-live', 'polite'); if (label) label.textContent = labels[state] || labels.checking; badge.dataset.state = state; pulse?.classList.toggle('error', state === 'unavailable'); }
function pitchFromMidi(midi) {
  const names = [['C', 0], ['C', 1], ['D', 0], ['D', 1], ['E', 0], ['F', 0], ['F', 1], ['G', 0], ['G', 1], ['A', 0], ['A', 1], ['B', 0]];
  const [step, alter] = names[Math.max(0, Math.min(127, midi)) % 12];
  return { step, octave: Math.floor(midi / 12) - 1, alter };
}
async function transposeSelected(semitones) {
  if (!currentScore || !selectedAddress) return;
  const { part, staff, measure, voice, note } = selectedAddress;
  const item = currentScore.parts?.[part]?.staves?.[staff]?.measures?.[measure]?.voices?.[voice]?.[note];
  if (!item || item.is_rest || !item.pitches?.[0]) return;
  const pitch = item.pitches[0];
  const base = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }[pitch.step];
  const midi = (pitch.octave + 1) * 12 + base + pitch.alter + semitones;
  try { await applyCommand({ type: 'add_pitch', part_index: part, staff_index: staff, measure_index: measure, voice, note_index: note, pitch: pitchFromMidi(midi) }, 'TransposeNote'); } catch (error) { uiAlert(`音高を変更できませんでした: ${userFacingError(error)}`); }
}
async function openTransposeDialog() {
  const prompts = {
    en: 'Transpose selected note by semitones (-48 to 48)',
    ja: '選択した音符を半音単位で移調（-48〜48）',
    zh: '按半音移调所选音符（-48 到 48）',
  };
  if (!selectedNoteData()?.pitch) return uiAlert(language === 'ja' ? '移調する音符を選択してください。' : language === 'zh' ? '请选择要移调的音符。' : 'Select a note to transpose.');
  const value = await uiPrompt(prompts[language] || prompts.en, '1');
  if (value === null) return;
  const semitones = Number(value);
  if (!Number.isInteger(semitones) || semitones === 0 || semitones < -48 || semitones > 48) return uiAlert(language === 'ja' ? '0以外の-48〜48の整数を入力してください。' : language === 'zh' ? '请输入 -48 到 48 之间且不为 0 的整数。' : 'Enter a non-zero integer from -48 to 48.');
  await transposeSelected(semitones);
}
function navigateSelection(direction, edge = null, extendRange = false) {
  const rendered = [...$('score').querySelectorAll('[data-acorde-kind="note"]')];
  if (!rendered.length) return;
  const current = selectedAddress ? rendered.findIndex((note) => Number(note.dataset.part) === selectedAddress.part && Number(note.dataset.staff) === selectedAddress.staff && Number(note.dataset.measure) === selectedAddress.measure && Number(note.dataset.voice) === selectedAddress.voice && Number(note.dataset.note) === selectedAddress.note) : -1;
  const next = edge === 'first' ? 0 : edge === 'last' ? rendered.length - 1 : Math.max(0, Math.min(rendered.length - 1, (current < 0 ? (direction > 0 ? -1 : rendered.length) : current) + direction));
  selectRenderedNote(rendered[next], extendRange);
}
document.addEventListener('keydown', (event) => { if (event.target.matches('textarea, input, select') || event.metaKey || event.ctrlKey || event.altKey) return; if (event.key === 'ArrowUp') { event.preventDefault(); transposeSelected(1); } if (event.key === 'ArrowDown') { event.preventDefault(); transposeSelected(-1); } if (event.key === 'ArrowLeft') { event.preventDefault(); navigateSelection(-1, null, event.shiftKey); } if (event.key === 'ArrowRight') { event.preventDefault(); navigateSelection(1, null, event.shiftKey); } if (event.key === 'Home') { event.preventDefault(); navigateSelection(0, 'first', event.shiftKey); } if (event.key === 'End') { event.preventDefault(); navigateSelection(0, 'last', event.shiftKey); } });
async function deleteSelected() {
  if (!currentScore) return;
  if (contextTarget?.kind === 'measure-text') {
    const { part, staff, measure, textIndex } = contextTarget;
    try { await applyCommand({ type: 'set_measure_text', part_index: part, staff_index: staff, measure_index: measure, text_index: textIndex, text: null }, 'DeleteMeasureText'); contextTarget = null; } catch (error) { uiAlert(`テキストを削除できませんでした: ${userFacingError(error)}`); }
    return;
  }
  if (contextTarget?.kind === 'measure') {
    const measureCount = currentScore.parts?.[contextTarget.part]?.staves?.[contextTarget.staff]?.measures?.length || 0;
    if (measureCount <= 1) return;
    try { await applyCommand({ type: 'delete_measure', measure_index: contextTarget.measure }, 'DeleteMeasure'); selectedAddress = null; selectedRange = null; contextTarget = null; refreshSelectionActions(); } catch (error) { uiAlert(`小節を削除できませんでした: ${userFacingError(error)}`); }
    return;
  }
  if (!selectedAddress) return;
  const { part, staff, measure, voice, note } = selectedAddress;
  const item = currentScore.parts?.[part]?.staves?.[staff]?.measures?.[measure]?.voices?.[voice]?.[note];
  if (!item) return;
  try { await applyCommand({ type: 'delete_note', note_id: item.id, part_index: part, staff_index: staff, measure_index: measure, voice }, 'DeleteNote'); selectedAddress = null; refreshSelectionActions(); } catch (error) { uiAlert(`削除できませんでした: ${userFacingError(error)}`); }
}
function selectedNoteData() {
  if (!currentScore || !selectedAddress) return null;
  const { part, staff, measure, voice, note } = selectedAddress;
  const item = currentScore.parts?.[part]?.staves?.[staff]?.measures?.[measure]?.voices?.[voice]?.[note];
  if (!item) return null;
  return { pitch: item.is_rest ? null : item.pitches?.[0] || null, duration: String(item.duration || 'Quarter').toLowerCase(), dot_count: item.dot_count || 0, is_rest: Boolean(item.is_rest) };
}
async function copySelected() {
  if (contextTarget?.kind === 'measure-text') {
    const { part, staff, measure, textIndex } = contextTarget;
    const text = currentScore?.parts?.[part]?.staves?.[staff]?.measures?.[measure]?.texts?.[textIndex];
    if (!text) return;
    await window.acorde.clipboardWrite(JSON.stringify({ format: 'acorde-composer-measure-text', version: 1, text }));
    $('score').setAttribute('aria-label', 'Measure text copied');
    return;
  }
  const note = selectedNoteData();
  if (!note) return;
  await window.acorde.clipboardWrite(JSON.stringify({ format: 'acorde-composer-note', version: 1, note }));
  $('score').setAttribute('aria-label', 'Note copied');
}
async function pasteNote() {
  if (!currentScore) return;
  let payload;
  try { payload = JSON.parse(await window.acorde.clipboardRead()); } catch { return; }
  if (payload?.version !== 1) return;
  const contextAddress = contextTarget ? { part: contextTarget.part, staff: contextTarget.staff, measure: contextTarget.measure, voice: 0, note: -1 } : null;
  if (payload.format === 'acorde-composer-measure-text' && payload.text && contextAddress) {
    const texts = currentScore.parts?.[contextAddress.part]?.staves?.[contextAddress.staff]?.measures?.[contextAddress.measure]?.texts || [];
    try { await applyCommand({ type: 'set_measure_text', part_index: contextAddress.part, staff_index: contextAddress.staff, measure_index: contextAddress.measure, text_index: texts.length, text: payload.text }, 'PasteMeasureText'); } catch (error) { uiAlert(`テキストを貼り付けできませんでした: ${userFacingError(error)}`); }
    return;
  }
  if (payload?.format !== 'acorde-composer-note' || !payload.note) return;
  const target = selectedAddress || contextAddress || { part: 0, staff: 0, measure: 0, voice: 0, note: -1 };
  const voice = currentScore.parts?.[target.part]?.staves?.[target.staff]?.measures?.[target.measure]?.voices?.[target.voice];
  if (!voice) return;
  const note = payload.note;
  const command = { type: 'add_note', part_index: target.part, staff_index: target.staff, measure_index: target.measure, voice: target.voice, position: Math.min(voice.length, target.note + 1), pitch: note.is_rest ? null : note.pitch, duration: note.duration, dot_count: Number(note.dot_count) || 0, is_rest: Boolean(note.is_rest) };
  try { await applyCommand(command, 'PasteNote'); } catch (error) { uiAlert(`貼り付けできませんでした: ${userFacingError(error)}`); }
}
document.addEventListener('pointerdown', (event) => { if (event.button === 0) contextTarget = null; });
document.addEventListener('keydown', (event) => { if (event.target.matches('.shortcut-binding-input') || (event.target.matches('textarea, input, select') && !/^F(?:8|9|10)$/.test(event.key))) return; const platform = navigator.platform.includes('Mac') ? 'darwin' : 'default'; const command = window.AcordeCommandRegistry?.commandForKeyboardEvent(event, platform, shortcutOverrides); if (!command) return; event.preventDefault(); dispatchApplicationMenuCommand(command); });
$('generate-button').addEventListener('click', () => { renderAiPreview(); $('suggestion').classList.remove('hidden'); $('generate-button').textContent = '✦ Regenerate suggestions'; });
document.querySelectorAll('.chip').forEach((chip) => chip.addEventListener('click', () => { $('prompt').value = chip.textContent; $('suggestion').classList.remove('hidden'); }));
$('apply-button').addEventListener('click', async () => { if (!currentScore) return uiAlert('先にMusicXMLを開いてください。'); try { await applyCommand(aiProposal, 'ApplyAI'); $('apply-button').textContent = 'Applied ✓'; $('apply-button').disabled = true; $('reject-button').disabled = true; } catch (error) { uiAlert(`提案を適用できませんでした: ${userFacingError(error)}`); } });
$('reject-button').addEventListener('click', () => { $('suggestion').classList.add('hidden'); $('apply-button').disabled = false; $('apply-button').textContent = 'Apply reviewed changes'; });
$('undo-button').addEventListener('click', async () => { try { currentScore = await window.acorde.undo(); await renderAndUpdateCurrentScore(); history.future.push(history.past.pop()); scoreCommands.pop(); $('apply-button').textContent = 'Preview & apply'; $('apply-button').disabled = false; updateHistory(); } catch (error) { uiAlert(`元に戻せませんでした: ${userFacingError(error)}`); } });
$('redo-button').addEventListener('click', async () => { try { currentScore = await window.acorde.redo(); await renderAndUpdateCurrentScore(); history.past.push(history.future.pop()); scoreCommands.push(history.past.at(-1)); updateHistory(); } catch (error) { uiAlert(`やり直せませんでした: ${userFacingError(error)}`); } });
$('duration-select').addEventListener('change', async () => { if (!currentScore || !selectedAddress) return; const { part, staff, measure, voice, note } = selectedAddress; try { await applyCommand({ type: 'set_duration', part_index: part, staff_index: staff, measure_index: measure, voice, note_index: note, duration: engineDuration($('duration-select').value), dot_count: $('dot-toggle').checked ? 1 : 0 }, 'SetDuration'); } catch (error) { uiAlert(`音価を変更できませんでした: ${userFacingError(error)}`); } });
$('dot-toggle').addEventListener('change', async () => { if (!currentScore || !selectedAddress) return; const { part, staff, measure, voice, note } = selectedAddress; try { await applyCommand({ type: 'set_duration', part_index: part, staff_index: staff, measure_index: measure, voice, note_index: note, duration: engineDuration($('duration-select').value), dot_count: $('dot-toggle').checked ? 1 : 0 }, 'SetDot'); } catch (error) { uiAlert(`付点を変更できませんでした: ${userFacingError(error)}`); } });
const TUPLET_MENU_PRESETS = Object.freeze({ 2: '2:3', 3: '3:2', 4: '4:3', 5: '5:4', 6: '6:4', 7: '7:4', 8: '8:6', 9: '9:8' });
async function applyTupletValue(value) {
  if (!currentScore || !selectedAddress || value === '') return;
  const { part, staff, measure, voice, note } = selectedAddress;
  const tuplet = value === 'clear' ? null : (() => { const [actual_notes, normal_notes] = value.split(':').map(Number); return { actual_notes, normal_notes }; })();
  try { await applyCommand({ type: 'set_tuplet', part_index: part, staff_index: staff, measure_index: measure, voice_index: voice, note_index: note, tuplet }, 'SetTuplet'); } catch (error) { uiAlert(`連符を変更できませんでした: ${userFacingError(error)}`); } finally { $('tuplet-select').value = tuplet && [...$('tuplet-select').options].some((option) => option.value === value) ? value : ''; syncNoteInputToolbar(); }
}
$('tuplet-select').addEventListener('change', () => applyTupletValue($('tuplet-select').value));
$('dynamic-select').addEventListener('change', async () => { if (!currentScore || !selectedAddress || $('dynamic-select').value === '') return; const { part, staff, measure, voice, note } = selectedAddress; const value = $('dynamic-select').value; try { await applyCommand({ type: 'set_dynamic', part_index: part, staff_index: staff, measure_index: measure, voice, note_index: note, dynamic: value === 'clear' ? null : value }, 'SetDynamic'); } catch (error) { uiAlert(`強弱記号を変更できませんでした: ${userFacingError(error)}`); } finally { $('dynamic-select').value = value === 'clear' ? '' : value; } });
$('grace-select').addEventListener('change', async () => { if (!currentScore || !selectedAddress || $('grace-select').value === '') return; const { part, staff, measure, voice, note } = selectedAddress; const value = $('grace-select').value; try { await applyCommand({ type: 'set_grace', part_index: part, staff_index: staff, measure_index: measure, voice, note_index: note, is_grace: value !== 'clear', slash: value === 'acciaccatura' }, 'SetGrace'); } catch (error) { uiAlert(`装飾音を変更できませんでした: ${userFacingError(error)}`); } finally { $('grace-select').value = value === 'clear' ? '' : value; } });
$('lyric-button').addEventListener('click', async () => { if (!currentScore || !selectedAddress) return; const { part, staff, measure, voice, note } = selectedAddress; const item = currentScore.parts?.[part]?.staves?.[staff]?.measures?.[measure]?.voices?.[voice]?.[note]; const text = await uiPrompt('Lyric syllable', item?.lyric?.text || ''); if (text === null) return; try { await applyCommand({ type: 'set_lyric', part_index: part, staff_index: staff, measure_index: measure, voice, note_index: note, lyric: text.trim() ? { text: text.trim(), syllabic: 'single' } : null }, 'SetLyric'); } catch (error) { uiAlert(`歌詞を変更できませんでした: ${userFacingError(error)}`); } });
$('chord-button').addEventListener('click', async () => { if (!currentScore || !selectedAddress) return; const { part, staff, measure, voice, note } = selectedAddress; const item = currentScore.parts?.[part]?.staves?.[staff]?.measures?.[measure]?.voices?.[voice]?.[note]; const value = await uiPrompt('Chord symbol (e.g. C, Am7, F#)', item?.chord_symbol?.root || ''); if (value === null) return; const match = value.trim().match(/^([A-Ga-g])([#b]?)(.*)$/); if (value.trim() && !match) return uiAlert('コード記号は C / Am7 / F# の形式で入力してください。'); const root = match ? `${match[1].toUpperCase()}${match[2]}` : ''; const suffix = match ? match[3].toLowerCase() : ''; const kind = suffix === 'm' ? 'minor' : suffix === 'maj7' ? 'major-seventh' : suffix === 'm7' ? 'minor-seventh' : suffix === '7' ? 'dominant' : suffix === 'dim' ? 'diminished' : suffix === 'sus2' ? 'suspended-second' : suffix === 'sus4' ? 'suspended-fourth' : suffix === '6' ? 'major-sixth' : 'major'; try { await applyCommand({ type: 'set_chord_symbol', part_index: part, staff_index: staff, measure_index: measure, voice, note_index: note, chord: root ? { root, kind, bass: null } : null }, 'SetChordSymbol'); } catch (error) { uiAlert(`コード記号を変更できませんでした: ${userFacingError(error)}`); } });
$('rehearsal-button').addEventListener('click', async () => { if (!currentScore || !selectedAddress) return; const measure = selectedAddress.measure; const current = currentScore.parts?.[selectedAddress.part]?.staves?.[selectedAddress.staff]?.measures?.[measure]?.rehearsal || ''; const text = await uiPrompt(`Rehearsal mark for measure ${measure + 1}`, current); if (text === null) return; try { await applyCommand({ type: 'set_rehearsal_mark', measure_index: measure, text: text.trim() || null }, 'SetRehearsalMark'); } catch (error) { uiAlert(`リハーサルマークを変更できませんでした: ${userFacingError(error)}`); } });
$('measure-tempo-button').addEventListener('click', async () => { if (!currentScore || !selectedAddress) return; const measure = selectedAddress.measure; const current = currentScore.parts?.[selectedAddress.part]?.staves?.[selectedAddress.staff]?.measures?.[measure]?.tempo || ''; const value = await uiPrompt(`Tempo BPM for measure ${measure + 1} (blank clears override)`, current ? String(current) : ''); if (value === null) return; const bpm = value.trim() ? Number(value) : null; if (bpm !== null && (!Number.isInteger(bpm) || bpm < 1 || bpm > 400)) return uiAlert('テンポは1〜400の整数で入力してください。'); try { await applyCommand({ type: 'set_tempo_at_measure', measure_index: measure, bpm }, 'SetTempoAtMeasure'); } catch (error) { uiAlert(`小節テンポを変更できませんでした: ${userFacingError(error)}`); } });
$('accidental-select').addEventListener('change', async () => { if (!currentScore || !selectedAddress || $('accidental-select').value === '') return; const { part, staff, measure, voice, note } = selectedAddress; const item = currentScore.parts?.[part]?.staves?.[staff]?.measures?.[measure]?.voices?.[voice]?.[note]; const pitch = item?.pitches?.[0]; if (!pitch || item.is_rest) { $('accidental-select').value = ''; return; } try { await applyCommand({ type: 'add_pitch', part_index: part, staff_index: staff, measure_index: measure, voice, note_index: note, pitch: { ...pitch, alter: Number($('accidental-select').value) } }, 'SetAccidental'); } catch (error) { uiAlert(`臨時記号を変更できませんでした: ${userFacingError(error)}`); } finally { $('accidental-select').value = ''; } });
const extendedArticulations = [['Mordent', 'Mordent'], ['InvertedMordent', 'Inverted mordent'], ['Turn', 'Turn'], ['InvertedTurn', 'Inverted turn'], ['Shake', 'Shake'], ['{"Tremolo":1}', 'Tremolo'], ['BreathMark', 'Breath mark'], ['Caesura', 'Caesura']]; extendedArticulations.forEach(([value, label]) => { if ([...$('articulation-select').options].some((option) => option.value === value)) return; $('articulation-select').append(new Option(label, value)); });
$('articulation-select').addEventListener('change', async () => { if (!currentScore || !selectedAddress || !$('articulation-select').value) return; const { part, staff, measure, voice, note } = selectedAddress; let articulation = $('articulation-select').value; try { articulation = JSON.parse(articulation); } catch {} try { await applyCommand({ type: 'toggle_articulation', part_index: part, staff_index: staff, measure_index: measure, voice, note_index: note, articulation }, 'ToggleArticulation'); } catch (error) { uiAlert(`アーティキュレーションを変更できませんでした: ${userFacingError(error)}`); } finally { $('articulation-select').value = ''; } });
let highlightedPlaybackNote = null;
let highlightedPlaybackAddress = null;
function highlightPlayback(address) { if (address === highlightedPlaybackAddress) return; highlightedPlaybackNote?.classList.remove('acorde-playing'); highlightedPlaybackAddress = address || null; highlightedPlaybackNote = address ? playbackNoteByAddress.get(address) || null : null; highlightedPlaybackNote?.classList.add('acorde-playing'); }
const selectionPlayButton = document.createElement('button'); selectionPlayButton.id = 'selection-play-button'; selectionPlayButton.className = 'transport-button small'; selectionPlayButton.textContent = 'Selection'; selectionPlayButton.title = 'Select a measure range first'; selectionPlayButton.disabled = true; $('play-button').after(selectionPlayButton);
const shortcutList = document.querySelector('#shortcuts-dialog dl'); if (shortcutList) { const entries = [['H', 'Hairpin tool'], ['Space', 'Play / stop']]; entries.forEach(([termText, descriptionText]) => { if ([...shortcutList.querySelectorAll('dt')].some((item) => item.textContent === termText)) return; const term = document.createElement('dt'); term.textContent = termText; const description = document.createElement('dd'); description.textContent = descriptionText; shortcutList.append(term, description); }); }
installShortcutEditor(); renderShortcutEditor();
function updatePlaybackFrame(start) { if (!$('play-button').classList.contains('playing')) return; const elapsed = Math.max(0, audioContext.currentTime - start); while (playbackEventCursor + 1 < scheduledEvents.length && scheduledEvents[playbackEventCursor + 1].time_secs <= elapsed) playbackEventCursor += 1; const active = scheduledEvents[playbackEventCursor]?.time_secs <= elapsed ? scheduledEvents[playbackEventCursor] : null; highlightPlayback(active?.address); const total = playbackDuration || 0; $('timecode').textContent = `${String(Math.floor(elapsed / 60)).padStart(2, '0')}:${String(Math.floor(elapsed % 60)).padStart(2, '0')} / ${String(Math.floor(total / 60)).padStart(2, '0')}:${String(Math.floor(total % 60)).padStart(2, '0')}`; setPlaybackTime(elapsed + playbackOffset); document.querySelector('.transport-progress').style.width = `${Math.min(100, total ? elapsed / total * 100 : 0)}%`; playbackFrame = requestAnimationFrame(() => updatePlaybackFrame(start)); }
async function prepareSoundfontEvents(events) { const soundfont = mixerState.soundfont; if (!soundfont.path || !soundfont.preset) return { events, diagnostics: [] }; try { const prepared = await window.acorde.prepareSoundfontPlaybackFile({ filePath: soundfont.path, providerVersion: 'acorde-soundfont/3.4.0', bank: soundfont.preset.bank, program: soundfont.preset.program, channels: soundfont.channels, events }); const samples = prepared?.samples && typeof prepared.samples === 'object' ? prepared.samples : {}; const hydrated = Array.isArray(prepared?.events) ? prepared.events.map((event) => event?.soundfont_sample_key && samples[event.soundfont_sample_key] ? { ...event, decoded_sample: samples[event.soundfont_sample_key] } : event) : events; return { events: hydrated, diagnostics: Array.isArray(prepared?.diagnostics) ? prepared.diagnostics : [] }; } catch (error) { return { events, diagnostics: [`soundfont-playback-fallback:${userFacingError(error)}`] }; } }
function stopPlayback() { onPlaybackEnd = null; $('practice-button')?.classList.remove('active'); audioBackend.stopAll(); if (playbackTimer) clearTimeout(playbackTimer); if (positionTimer) clearInterval(positionTimer); if (playbackFrame) cancelAnimationFrame(playbackFrame); playbackTimer = null; positionTimer = null; playbackFrame = null; scheduledEvents = []; playbackEventCursor = 0; playbackDuration = 0; highlightPlayback(null); $('position-label').textContent = 'Measure — · Beat —'; $('position-label').removeAttribute('title'); resetPlaybackCounters(); document.querySelector('.transport-progress').classList.remove('running'); document.querySelector('.transport-progress').style.width = '0'; $('play-button').classList.remove('playing'); setPlayButtonState(false); }
async function startPlayback(offset = 0, selection = null, tempoOverride = null) { if (!currentScore) return; stopPlayback(); audioContext = await audioBackend.resume(); audioBackend.setMasterControls(mixerState.master); const bpm = tempoOverride || Number($('bpm-select').value) || null; const lastMeasure = currentScore.parts[0].staves[0].measures.length - 1; const loopRegion = loopEnabled && !selection ? (selectedRange || [0, lastMeasure]) : null; const allEvents = (await window.acorde.playbackEvents(currentScore, { bpm, loopRegion })).filter((item) => mixerState.metronome || !item.is_metronome); const rangeEvents = selection ? allEvents.filter((item) => { const measure = Number(item.address?.split(':')[2]); return Number.isInteger(measure) && measure >= selection[0] && measure <= selection[1]; }) : allEvents; const baseTime = selection && rangeEvents.length ? Math.min(...rangeEvents.map((item) => item.time_secs)) : 0; const normalizedEvents = rangeEvents.map((item) => ({ ...item, time_secs: Math.max(0, item.time_secs - baseTime) })); const fullDuration = normalizedEvents.reduce((max, item) => Math.max(max, item.time_secs + item.duration_secs), 0); scheduledEvents = normalizedEvents.filter((item) => item.time_secs + item.duration_secs > offset).map((item) => ({ ...item, time_secs: Math.max(0, item.time_secs - offset) })); playbackDuration = Math.max(0, fullDuration - offset); const soundfontPrepared = await prepareSoundfontEvents(scheduledEvents); if (soundfontPrepared.diagnostics.length) showDiagnostics({ format: 'soundfont', diagnostics: soundfontPrepared.diagnostics.map((loss_reason) => ({ code: 'soundfont.playback', severity: /^(soundfont-playback-fallback|decode-failed:|missing-zone:)/.test(loss_reason) ? 'Warning' : 'Info', loss_reason })) }); const start = audioContext.currentTime + 0.05; const byPart = new Map(); soundfontPrepared.events.forEach((item) => { const partIndex = item.is_metronome ? -1 : item.part_index; if (!byPart.has(partIndex)) byPart.set(partIndex, []); byPart.get(partIndex).push(item); }); const hasChannelSolo = Object.values(mixerState.channels).some((channel) => channel?.solo); byPart.forEach((events, partIndex) => { const channel = partIndex < 0 ? {} : { ...(mixerState.channels[partIndex] || {}) }; if (mixerState.soloPiano && partIndex > 0) channel.mute = true; if (hasChannelSolo && partIndex >= 0 && !mixerState.channels[partIndex]?.solo) channel.mute = true; audioBackend.schedule(events, start, channel, partIndex); }); $('play-button').classList.add('playing'); setPlayButtonState(true); document.querySelector('.transport-progress').classList.add('running'); positionTimer = setInterval(async () => { const elapsed = Math.max(0, audioContext.currentTime - start); const position = await window.acorde.playbackPosition(elapsed + offset + baseTime, bpm); if (position) { $('position-label').textContent = `Measure ${position.measure_index + 1} · Beat ${position.beat.toFixed(2)}`; setPlaybackMeasureBeat(position); $('position-label').title = `Playback position from acorde: measure ${position.measure_index + 1}, beat ${position.beat.toFixed(2)}`; } }, 100); updatePlaybackFrame(start); playbackTimer = setTimeout(() => { const next = onPlaybackEnd; stopPlayback(); next?.(); }, (playbackDuration + 0.2) * 1000); }
const guardedStartPlayback = startPlayback;
let playbackStartInFlight = false;
let playbackOffset = 0; let playbackSelection = null; let playbackStartedAt = null;
startPlayback = async (...args) => {
  if (playbackStartInFlight) return;
  const measures = currentScore?.parts?.[0]?.staves?.[0]?.measures;
  if (!Array.isArray(measures) || measures.length === 0) return;
  playbackStartInFlight = true;
  playbackOffset = Math.max(0, Number(args[0]) || 0); playbackSelection = args[1] || null;
  try { const result = await guardedStartPlayback(...args); playbackStartedAt = audioContext?.currentTime ?? null; return result; } finally { playbackStartInFlight = false; }
};
$('play-button').addEventListener('click', async () => { if ($('play-button').classList.contains('playing')) stopPlayback(); else { try { await startPlayback(); } catch (error) { stopPlayback(); uiAlert(`再生できませんでした: ${userFacingError(error)}`); } } });
const playButton = $('play-button'); playButton?.setAttribute('aria-label', 'Play or stop score'); const loopButton = $('loop-button'); loopButton?.setAttribute('aria-label', 'Toggle loop playback');
$('loop-button').addEventListener('click', () => { loopEnabled = !loopEnabled; $('loop-button').classList.toggle('active', loopEnabled); $('loop-button').title = loopEnabled && selectedRange ? `Loop measures ${selectedRange[0] + 1}–${selectedRange[1] + 1}` : 'Loop'; });
selectionPlayButton.addEventListener('click', async () => { if (!selectedRange) return; try { await startPlayback(0, selectedRange); } catch (error) { stopPlayback(); uiAlert(`選択範囲を再生できませんでした: ${userFacingError(error)}`); } });
$('transport-track').addEventListener('click', async (event) => { if (!currentScore || !playbackDuration) return; const rect = event.currentTarget.getBoundingClientRect(); const offset = playbackDuration * Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width)); try { await startPlayback(offset); } catch (error) { stopPlayback(); uiAlert(`シークできませんでした: ${userFacingError(error)}`); } });
const panelTabs = [...document.querySelectorAll('.panel-tab:not([data-panel="properties"])')]; panelTabs.forEach((tab, index) => { tab.setAttribute('role', 'tab'); tab.setAttribute('aria-controls', `${tab.dataset.panel}-panel`); tab.setAttribute('aria-keyshortcuts', 'ArrowLeft ArrowRight Home End'); tab.setAttribute('aria-selected', String(tab.classList.contains('active'))); tab.tabIndex = tab.classList.contains('active') ? 0 : -1; tab.addEventListener('click', () => { panelTabs.forEach((item) => { item.classList.remove('active'); item.setAttribute('aria-selected', 'false'); item.tabIndex = -1; }); tab.classList.add('active'); tab.setAttribute('aria-selected', 'true'); tab.tabIndex = 0; ['ai', 'omr'].forEach((name) => $(`${name}-panel`)?.classList.toggle('hidden', tab.dataset.panel !== name)); syncApplicationMenuState(); }); tab.addEventListener('keydown', (event) => { if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return; event.preventDefault(); const next = event.key === 'Home' ? 0 : event.key === 'End' ? panelTabs.length - 1 : (index + (event.key === 'ArrowRight' ? 1 : -1) + panelTabs.length) % panelTabs.length; panelTabs[next].focus(); panelTabs[next].click(); }); });
const panelTabList = document.querySelector('.panel-tabs'); if (panelTabList) panelTabList.setAttribute('role', 'tablist'); panelTabs.forEach((tab) => { const panel = $(tab.getAttribute('aria-controls')); tab.id = `${tab.dataset.panel}-tab`; if (panel) { panel.setAttribute('role', 'tabpanel'); panel.setAttribute('aria-labelledby', tab.id); panel.tabIndex = 0; } });
$('undo-button').addEventListener('click', () => markDirty());
$('redo-button').addEventListener('click', () => markDirty());
selectTool('select');
function applyOpenedScoreResult(result) { resetArrangement(); openedLosses = result.losses || []; currentScore = result.score; selectedAddress = null; selectedRange = null; history.past.length = 0; history.future.length = 0; scoreCommands.length = 0; updateHistory(); updateScoreHeader(); $('file-name').textContent = result.filePath.split(/[\\/]/).pop(); showDiagnostics(result.report); commitRenderedScore(result.svg); clearDirty(); }
async function openRecentScoreAt(index, confirmDiscard = true) { if (!Number.isInteger(index) || index < 0) return; if (confirmDiscard && dirty && !await uiConfirm('Discard unsaved changes and open a recent score?')) return; try { applyOpenedScoreResult(await window.acorde.openRecentScore(index)); } catch (error) { uiAlert(`最近使った楽譜を開けませんでした: ${userFacingError(error)}`); } }
$('open-button').addEventListener('click', async () => { if (dirty && !await uiConfirm('Discard unsaved changes and open another score?')) return; try { const result = await window.acorde.openScore(); if (result) applyOpenedScoreResult(result); } catch (error) { uiAlert(`楽譜を読み込めませんでした: ${userFacingError(error)}`); } });
$('recent-files-button').addEventListener('click', async () => { if (dirty && !await uiConfirm('Discard unsaved changes and open a recent score?')) return; try { const items = await window.acorde.recentFiles(); if (!items.length) return uiAlert('最近使ったファイルはありません。'); const choice = await uiPrompt(items.map((item, index) => `${index + 1}. ${item.name}`).join('\n'), '1'); const index = Number(choice) - 1; if (!Number.isInteger(index) || index < 0 || index >= items.length) return; await openRecentScoreAt(index, false); } catch (error) { uiAlert(`最近使った楽譜を開けませんでした: ${userFacingError(error)}`); } });
$('save-button').addEventListener('click', () => saveCurrentDocument(false));
$('midi-save-button').addEventListener('click', async () => { if (!currentScore) return uiAlert('先に楽譜を開いてください。'); try { const report = await window.acorde.serializeMidiReport(currentScore); showDiagnostics(report); const saved = await window.acorde.saveMidi({ suggestedName: 'morning-sketch.mid', data: report.output }); if (saved) $('file-name').textContent = saved.split('/').pop(); } catch (error) { uiAlert(`MIDIを書き出せませんでした: ${userFacingError(error)}`); } });
$('recover-button').addEventListener('click', async () => { try { openedLosses = []; const draft = recoverableDrafts[Number($('recovery-version').value) || 0]; if (!draft?.score) throw new Error('Saved draft is unavailable'); currentScore = await window.acorde.loadScore(draft.score); resetArrangement(); window.acorde.detachDocument(); selectedAddress = null; selectedRange = null; updateScoreHeader(); await renderAndUpdateCurrentScore(); $('file-name').textContent = 'Recovered draft'; history.past.length = 0; history.future.length = 0; scoreCommands.length = 0; updateHistory(); $('recovery').classList.add('hidden'); revealQuickStartAfterRecovery(); markDirty(); persistAutosave(); draftStore.discard([draft.session]).catch(() => {}); removeStoredValue(LEGACY_AUTOSAVE_KEY); } catch (error) { uiAlert(`下書きを復旧できませんでした: ${userFacingError(error)}`); } });
$('discard-recovery').addEventListener('click', () => { removeStoredValue(LEGACY_AUTOSAVE_KEY); draftStore.discard(recoverableDrafts.map((draft) => draft.session)).catch(() => {}); $('recovery').classList.add('hidden'); revealQuickStartAfterRecovery(); });
$('omr-button').addEventListener('click', async () => { try { const input = await window.acorde.chooseOmrInput(); if (!input) return; $('drop-zone').classList.add('processing'); $('drop-zone').querySelector('strong').textContent = input.usable ? `${input.inputFormat.toUpperCase()} ready for review` : `OMR input unavailable (${input.reason})`; $('drop-zone').querySelector('span').textContent = input.usable ? `${input.path} · connect an approved OMR provider to create a draft` : 'Choose a bounded PNG, JPG, or PDF file'; renderOmrReviewQueue(); } catch (error) { $('drop-zone').querySelector('strong').textContent = `OMR input unavailable (${userFacingError(error)})`; } });
$('omr-review-filter')?.addEventListener('change', renderOmrReviewQueue);
window.addEventListener('omr-proposal-ready', async (event) => { if (!event.detail) return; try { const result = await loadOmrReviewProposal(event.detail); if (!result.usable) $('omr-review-summary').textContent = `Proposal unavailable: ${result.diagnostics.join(', ')}`; } catch (error) { $('omr-review-summary').textContent = `Review queue unavailable: ${userFacingError(error)}`; } });
$('new-button').addEventListener('click', async () => { if (dirty && !await uiConfirm('Discard unsaved changes and create a new score?')) return; try { const result = await window.acorde.newScore(); openedLosses = []; resetArrangement(); currentScore = result.score; selectedAddress = null; selectedRange = null; history.past.length = 0; history.future.length = 0; scoreCommands.length = 0; updateHistory(); updateScoreHeader(); showDiagnostics(result.report); commitRenderedScore(result.svg); $('file-name').textContent = 'Untitled score'; clearDirty(); } catch (error) { uiAlert(`新規譜面を作成できませんでした: ${userFacingError(error)}`); } });
$('zoom-out-button').addEventListener('click', () => { scoreZoom = Math.max(0.75, scoreZoom - 0.1); updateZoom(); });
$('zoom-in-button').addEventListener('click', () => { scoreZoom = Math.min(1.5, scoreZoom + 0.1); updateZoom(); });
$('zoom-value').setAttribute('aria-live', 'polite');
$('voice-select').addEventListener('change', () => { setActiveVoice($('voice-select').value); });
function refreshSoundfontPresetSelect() { const select = $('soundfont-preset-select'); if (!select) return; select.replaceChildren(new Option('No preset selected', ''), ...(mixerState.soundfont.presets || []).map((preset) => new Option(`${preset.bank}:${preset.program} ${preset.name || 'Unnamed'}`, `${preset.bank}:${preset.program}`))); select.value = mixerState.soundfont.preset ? `${mixerState.soundfont.preset.bank}:${mixerState.soundfont.preset.program}` : ''; select.disabled = !mixerState.soundfont.path || !(mixerState.soundfont.presets || []).length; }
async function refreshSoundfontStatus() { if (!mixerState.soundfont.path) { $('soundfont-path').textContent = 'Oscillator fallback (SoundFont provider not loaded)'; refreshSoundfontPresetSelect(); return; } const status = await window.acorde.validateSoundfont(mixerState.soundfont.path); if (!status.exists) { $('soundfont-path').textContent = `${status.path} (${status.reason}; oscillator fallback)`; refreshSoundfontPresetSelect(); return; } try { const selected = mixerState.soundfont.preset || {}; const metadata = await window.acorde.inspectSoundfontFile(mixerState.soundfont.path, 'acorde-soundfont/3.4.0', selected.bank, selected.program); const presets = Array.isArray(metadata.presets) ? metadata.presets : []; const resolvedPreset = metadata.preset || presets.find((preset) => preset.bank === selected.bank && preset.program === selected.program) || presets[0] || null; mixerState.soundfont = { ...mixerState.soundfont, version: metadata.provider_version, checksum: String(metadata.checksum), presetCount: metadata.preset_count, presets, preset: resolvedPreset }; refreshSoundfontPresetSelect(); saveMixer(); const diagnosticText = Array.isArray(metadata.diagnostics) && metadata.diagnostics.length ? `; ${metadata.diagnostics.join(', ')}` : ''; $('soundfont-path').textContent = `${status.path} (${metadata.format.toUpperCase()}, ${metadata.preset_count} presets; ${mixerState.soundfont.channels === 2 ? 'stereo' : 'mono'} decode${diagnosticText})`; } catch (error) { $('soundfont-path').textContent = `${status.path} (metadata unavailable: ${userFacingError(error)}; oscillator fallback)`; refreshSoundfontPresetSelect(); } }
async function refreshAudioOutputs() { const selector = $('audio-output-select'); if (!selector || !navigator.mediaDevices?.enumerateDevices) return; try { const devices = window.AcordeAudioOutput.normalizeDevices(await navigator.mediaDevices.enumerateDevices()); const resolvedId = window.AcordeAudioOutput.resolveOutputDeviceId(mixerState.outputDeviceId, devices); if (resolvedId !== mixerState.outputDeviceId) { mixerState.outputDeviceId = resolvedId; audioBackend.outputDeviceId = resolvedId; saveMixer(); } selector.replaceChildren(new Option('Default system output', ''), ...devices.map((device) => new Option(device.label || `Audio output ${device.deviceId}`, device.deviceId))); selector.value = resolvedId || ''; } catch { selector.replaceChildren(new Option('Default system output', '')); selector.value = ''; } }
function mixerRange(label, channel, min, max, value) { const control = document.createElement('label'); control.textContent = `${label} `; const input = document.createElement('input'); input.dataset.channel = channel; input.type = 'range'; input.min = String(min); input.max = String(max); input.step = '0.01'; input.value = String(value); control.append(input); return control; }
function mixerToggle(label, channel, checked) { const control = document.createElement('label'); control.className = 'check-row'; const input = document.createElement('input'); input.dataset.channel = channel; input.type = 'checkbox'; input.checked = Boolean(checked); control.append(input, ` ${label}`); return control; }
function mixerChannelRow(part, index, state) { const row = document.createElement('div'); row.className = 'channel-row'; row.dataset.partIndex = index; const title = document.createElement('strong'); title.textContent = String(part?.name || `Part ${index + 1}`); const reset = document.createElement('button'); reset.type = 'button'; reset.dataset.channel = 'reset'; reset.className = 'quiet'; reset.textContent = 'Reset'; row.append(title, mixerRange('Vol', 'volume', 0, 1, state.volume ?? 1), mixerRange('Pan', 'pan', -1, 1, state.pan ?? 0), mixerToggle('Mute', 'mute', state.mute), mixerToggle('Solo', 'solo', state.solo), reset); reset.addEventListener('click', () => { mixerState.channels[index] = { volume: 1, pan: 0, mute: false, solo: false }; row.querySelector('[data-channel="volume"]').value = '1'; row.querySelector('[data-channel="pan"]').value = '0'; row.querySelector('[data-channel="mute"]').checked = false; row.querySelector('[data-channel="solo"]').checked = false; saveMixer(); if (audioContext) applyLiveMixerControls(); }); return row; }
function openMixer(visible = true) { const dialog = $('mixer-settings'); if (!visible) { if (dialog.open) dialog.close(); syncApplicationMenuState(); return; } $('master-volume').value = mixerState.master.volume; $('master-pan').value = mixerState.master.pan; $('master-mute').checked = mixerState.master.mute; $('master-solo').checked = mixerState.soloPiano; $('metronome-toggle').checked = mixerState.metronome; const channels = $('part-channels'); channels.replaceChildren(...(currentScore?.parts || []).map((part, index) => { const state = mixerState.channels[index] || { volume: 1, pan: 0, mute: false, solo: false }; mixerState.channels[index] = state; return mixerChannelRow(part, index, state); })); refreshSoundfontStatus(); if (!dialog.open) dialog.show(); syncApplicationMenuState(); }
const openMixerBase = openMixer;
openMixer = (visible = true) => { if (visible) $('soundfont-channels-select').value = String(mixerState.soundfont.channels); return openMixerBase(visible); };
$('mixer-button').addEventListener('click', () => openMixer(!$('mixer-settings').open));
$('mixer-button').addEventListener('click', refreshAudioOutputs);
$('mixer-button').addEventListener('click', () => { if (!audioDeviceChangeBound && navigator.mediaDevices?.addEventListener) { navigator.mediaDevices.addEventListener('devicechange', refreshAudioOutputs); audioDeviceChangeBound = true; } });
$('audio-output-select').addEventListener('change', async () => { mixerState.outputDeviceId = $('audio-output-select').value || null; audioBackend.outputDeviceId = mixerState.outputDeviceId; try { if (audioContext) await audioBackend.setOutputDevice(mixerState.outputDeviceId); } catch { mixerState.outputDeviceId = null; audioBackend.outputDeviceId = null; $('audio-output-select').value = ''; } saveMixer(); });
function applyLiveMixerControls() { const hasChannelSolo = Object.values(mixerState.channels).some((channel) => channel?.solo); Object.entries(mixerState.channels).forEach(([index, state]) => { if (audioContext) audioBackend.setChannelControls(Number(index), { ...state, mute: state.mute || (hasChannelSolo && !state.solo) || (mixerState.soloPiano && Number(index) > 0) }); }); if (audioContext) audioBackend.setMasterControls(mixerState.master); }
$('mixer-apply').addEventListener('click', () => { mixerState.master.volume = Number($('master-volume').value); mixerState.master.pan = Number($('master-pan').value); mixerState.master.mute = $('master-mute').checked; mixerState.soloPiano = $('master-solo').checked; mixerState.metronome = $('metronome-toggle').checked; syncMetronomeButton(); document.querySelectorAll('.channel-row').forEach((row) => { const index = Number(row.dataset.partIndex); mixerState.channels[index] = { volume: Number(row.querySelector('[data-channel="volume"]').value), pan: Number(row.querySelector('[data-channel="pan"]').value), mute: row.querySelector('[data-channel="mute"]').checked, solo: row.querySelector('[data-channel="solo"]').checked }; }); applyLiveMixerControls(); saveMixer(); });
$('soundfont-button').addEventListener('click', async () => { const path = await window.acorde.chooseSoundfont(); if (!path) return; mixerState.soundfont = window.AcordeAudioProfile.soundfont(path); $('soundfont-path').textContent = `${path} (analyzing with acorde-soundfont...)`; saveMixer(); await refreshSoundfontStatus(); });
$('soundfont-preset-select').addEventListener('change', () => { const [bank, program] = $('soundfont-preset-select').value.split(':').map(Number); mixerState.soundfont.preset = Number.isInteger(bank) && Number.isInteger(program) ? (mixerState.soundfont.presets || []).find((preset) => preset.bank === bank && preset.program === program) || null : null; saveMixer(); });
$('soundfont-channels-select').addEventListener('change', () => { mixerState.soundfont.channels = Number($('soundfont-channels-select').value) === 2 ? 2 : 1; saveMixer(); });
$('mixer-close').addEventListener('click', () => openMixer(false));
$('settings-button').addEventListener('click', openScoreSettings);
$('score-apply').addEventListener('click', applyScoreSettingsFromButton);
$('preferences-button').addEventListener('click', () => { $('language-select').value = language; $('preferences-dialog').showModal(); });
$('language-select').addEventListener('change', (event) => saveLanguagePreference(event.target.value));
$('history-button').addEventListener('click', () => { const dialog = $('history-dialog'); if (dialog.open) dialog.close(); else { renderHistory(); dialog.show(); } syncApplicationMenuState(); });
$('mixer-settings').addEventListener('close', syncApplicationMenuState);
$('history-dialog').addEventListener('close', syncApplicationMenuState);
 $('diagnostics-export').addEventListener('click', async () => { if (!lastDiagnosticsReport) return; try { const saved = await window.acorde.saveSupportBundle({ suggestedName: 'acorde-support-bundle.json', diagnostics: [lastDiagnosticsReport] }); if (saved) $('file-name').textContent = saved.split(/[\\/]/).pop(); } catch (error) { uiAlert(`support bundleを書き出せませんでした: ${userFacingError(error)}`); } });
$('shortcuts-button').addEventListener('click', () => { renderShortcutEditor(); $('shortcuts-dialog').showModal(); });
$('template-button').addEventListener('click', () => $('template-dialog').showModal());
$('template-form').addEventListener('submit', async (event) => { event.preventDefault(); if (event.submitter?.value === 'cancel') { $('template-dialog').close(); return; } if (dirty && !await uiConfirm('Discard unsaved changes and create a new score?')) return; try { const result = await window.acorde.newScore($('template-select').value, newScoreTemplateOptions()); openedLosses = []; resetArrangement(); currentScore = result.score; selectedAddress = null; selectedRange = null; activePartIndex = 0; activeVoiceIndex = 0; history.past.length = 0; history.future.length = 0; scoreCommands.length = 0; updateHistory(); updateScoreHeader(); showDiagnostics(result.report); commitRenderedScore(result.svg); $('file-name').textContent = 'Untitled score'; $('template-dialog').close(); clearDirty(); await applyNewScoreSetup(); } catch (error) { uiAlert(`テンプレートから新規譜面を作成できませんでした: ${userFacingError(error)}`); } });
$('time-select').addEventListener('change', async () => { if (!currentScore) return; const [numerator, denominator] = $('time-select').value.split('/').map(Number); try { await applyCommand({ type: 'set_time_signature', numerator, denominator }, 'SetTimeSignature'); } catch (error) { uiAlert(`拍子を変更できませんでした: ${userFacingError(error)}`); updateScoreHeader(); } });
$('key-select').addEventListener('change', async () => { if (!currentScore) return; try { await applyCommand({ type: 'set_key_signature', fifths: Number($('key-select').value) }, 'SetKeySignature'); } catch (error) { uiAlert(`調号を変更できませんでした: ${userFacingError(error)}`); updateScoreHeader(); } });
$('add-measure-button').addEventListener('click', async () => { if (!currentScore) return; try { await applyCommand({ type: 'add_measure', after_index: currentScore.parts[0].staves[0].measures.length - 1 }, 'AddMeasure'); } catch (error) { uiAlert(`小節を追加できませんでした: ${userFacingError(error)}`); } });
$('delete-measure-button').addEventListener('click', async () => { if (!currentScore) return; const count = currentScore.parts[0].staves[0].measures.length; if (count <= 1) return; try { await applyCommand({ type: 'delete_measure', measure_index: count - 1 }, 'DeleteMeasure'); } catch (error) { uiAlert(`小節を削除できませんでした: ${userFacingError(error)}`); } });
$('score-settings-form').addEventListener('submit', async (event) => { event.preventDefault(); if (event.submitter?.value === 'cancel') { $('score-settings').close(); return; } accessibilityState.reducedMotion = $('reduced-motion').checked; accessibilityState.highContrast = $('high-contrast').checked; saveAccessibilityPreferences(); if (!currentScore) return; const bpm = Number($('tempo-input').value); const midiChannel = Number($('midi-channel-input').value) - 1; const midiProgram = Number($('midi-program-input').value) - 1; const semitones = Number($('transpose-input').value); const staffIndex = Number($('staff-select')?.value || 0); if (!Number.isInteger(bpm) || bpm < 1 || bpm > 400 || !Number.isInteger(midiChannel) || midiChannel < 0 || midiChannel > 15 || !Number.isInteger(midiProgram) || midiProgram < 0 || midiProgram > 127 || !Number.isInteger(semitones) || semitones < -48 || semitones > 48) return; try { await applyCommand({ type: 'batch', commands: [{ type: 'set_metadata', title: $('title-input').value.trim() || null, composer: $('composer-input').value.trim() || null, lyricist: $('lyricist-input').value.trim() || null, copyright: $('copyright-input').value.trim() || null, work_number: $('work-number-input').value.trim() || null, movement_title: $('movement-title-input').value.trim() || null }, { type: 'set_tempo', bpm }, { type: 'set_midi_instrument', part_index: activePartIndex, midi_channel: midiChannel, midi_program: midiProgram }, { type: 'set_clef', part_index: activePartIndex, staff_index: staffIndex, clef: $('clef-select').value }, { type: 'set_transpose', part_index: activePartIndex, staff_index: staffIndex, semitones }], label: 'UpdateScoreSettings' }, 'UpdateScoreSettings'); $('score-settings').close(); } catch (error) { uiAlert(`スコア設定を変更できませんでした: ${userFacingError(error)}`); } });
async function applyScoreSettingsFromButton(event) {
  event.preventDefault();
  accessibilityState.reducedMotion = $('reduced-motion').checked;
  accessibilityState.highContrast = $('high-contrast').checked;
  saveAccessibilityPreferences();
  if (!currentScore) return;
  const bpm = Number($('tempo-input').value);
  const midiChannel = Number($('midi-channel-input').value) - 1;
  const midiProgram = Number($('midi-program-input').value) - 1;
  const semitones = Number($('transpose-input').value);
  const staffIndex = Number($('staff-select')?.value || 0);
  if (!Number.isInteger(bpm) || bpm < 1 || bpm > 400 || !Number.isInteger(midiChannel) || midiChannel < 0 || midiChannel > 15 || !Number.isInteger(midiProgram) || midiProgram < 0 || midiProgram > 127 || !Number.isInteger(semitones) || semitones < -48 || semitones > 48) return;
  try {
    await applyCommand({ type: 'batch', commands: [{ type: 'set_metadata', title: $('title-input').value.trim() || null, composer: $('composer-input').value.trim() || null, lyricist: $('lyricist-input').value.trim() || null, copyright: $('copyright-input').value.trim() || null, work_number: $('work-number-input').value.trim() || null, movement_title: $('movement-title-input').value.trim() || null }, { type: 'set_tempo', bpm }, { type: 'set_midi_instrument', part_index: activePartIndex, midi_channel: midiChannel, midi_program: midiProgram }, { type: 'set_clef', part_index: activePartIndex, staff_index: staffIndex, clef: $('clef-select').value }, { type: 'set_transpose', part_index: activePartIndex, staff_index: staffIndex, semitones }], label: 'UpdateScoreSettings' }, 'UpdateScoreSettings');
    $('score-settings').close();
  } catch (error) { uiAlert(`スコア設定を変更できませんでした: ${userFacingError(error)}`); }
}
function selectTool(mode) { toolMode = mode; slurStart = null; hairpinStart = null; ottavaStart = null; pedalStart = null; const shortcuts = { 'select-tool': 'Escape', 'note-tool': 'N', 'rest-tool': 'R', 'slur-tool': 'S L', 'tie-tool': 'T', 'hairpin-tool': 'H' }; ['select-tool', 'note-tool', 'rest-tool', 'slur-tool', 'tie-tool', 'hairpin-tool'].forEach((id) => { $(id)?.classList.toggle('active', id === `${mode}-tool`); $(id)?.setAttribute('aria-pressed', String(id === `${mode}-tool`)); if (shortcuts[id]) $(id)?.setAttribute('aria-keyshortcuts', shortcuts[id]); }); $('score').classList.toggle('note-entry-mode', mode !== 'select'); }
$('select-tool').addEventListener('click', () => selectTool('select'));
$('note-tool').addEventListener('click', () => selectTool(toolMode === 'note' ? 'select' : 'note'));
$('rest-tool').addEventListener('click', () => selectTool('rest'));
$('slur-tool').addEventListener('click', () => selectTool('slur'));
$('tie-tool').addEventListener('click', () => selectTool('tie'));
const hairpinTool = document.createElement('button'); hairpinTool.id = 'hairpin-tool'; hairpinTool.className = 'tool'; hairpinTool.textContent = '< Hairpin'; const hairpinKind = document.createElement('select'); hairpinKind.id = 'hairpin-kind'; hairpinKind.setAttribute('aria-label', 'Hairpin type'); hairpinKind.innerHTML = '<option value="Crescendo">Crescendo</option><option value="Decrescendo">Diminuendo</option>'; $('tie-tool').after(hairpinKind, hairpinTool); hairpinTool.addEventListener('click', () => selectTool('hairpin'));
function groupAdvancedNotationControls() { const first = $('tuplet-select'); const parent = first?.parentElement; if (!first || !parent || parent.querySelector('.advanced-tools')) return; const wrapper = document.createElement('details'); wrapper.className = 'advanced-tools'; wrapper.setAttribute('aria-label', 'Advanced notation'); const summary = document.createElement('summary'); summary.textContent = 'Advanced'; wrapper.append(summary); parent.insertBefore(wrapper, first); ['tuplet-select', 'dynamic-select', 'grace-select', 'accidental-select', 'articulation-select'].forEach((id) => wrapper.appendChild($(id))); }
groupAdvancedNotationControls();
function installRepeatControls() { const start = document.createElement('button'); start.id = 'repeat-start-button'; start.className = 'quiet'; start.textContent = 'Repeat Start'; const end = document.createElement('button'); end.id = 'repeat-end-button'; end.className = 'quiet'; end.textContent = 'Repeat End'; $('score-meta').insertBefore(start, $('mixer-button')); $('score-meta').insertBefore(end, $('mixer-button')); const apply = async (side, barline) => { if (!currentScore || !selectedAddress) return; const measure = currentScore.parts?.[selectedAddress.part]?.staves?.[selectedAddress.staff]?.measures?.[selectedAddress.measure]; const current = side === 'left' ? measure?.barline_left : measure?.barline_right; const next = current === barline ? 'Normal' : barline; try { await applyCommand({ type: 'set_barline', measure_index: selectedAddress.measure, side, barline: next }, next === 'Normal' ? 'ClearBarline' : 'SetBarline'); } catch (error) { uiAlert(`反復記号を変更できませんでした: ${userFacingError(error)}`); } }; start.addEventListener('click', () => apply('left', 'RepeatStart')); end.addEventListener('click', () => apply('right', 'RepeatEnd')); }
installRepeatControls();
function installNavigationControls() { const navigation = document.createElement('button'); navigation.id = 'navigation-button'; navigation.className = 'quiet'; navigation.textContent = 'Navigation'; const volta = document.createElement('button'); volta.id = 'volta-button'; volta.className = 'quiet'; volta.textContent = 'Volta'; $('score-meta').insertBefore(navigation, $('mixer-button')); $('score-meta').insertBefore(volta, $('mixer-button')); navigation.addEventListener('click', async () => { if (!currentScore || !selectedAddress) return; const measure = selectedAddress.measure; const current = currentScore.parts?.[selectedAddress.part]?.staves?.[selectedAddress.staff]?.measures?.[measure]?.navigation || ''; const value = await uiPrompt('Navigation mark (Segno, Coda, Fine, DaCapo...)', current); if (value === null) return; const allowed = ['Segno', 'Coda', 'Fine', 'DaCapo', 'DaCapoAlFine', 'DaCapoAlCoda', 'DalSegno', 'DalSegnoAlFine', 'DalSegnoAlCoda', 'ToCoda']; if (value.trim() && !allowed.includes(value.trim())) return uiAlert(`Navigation markは ${allowed.join(', ')} のいずれかです。`); try { await applyCommand({ type: 'set_navigation_mark', measure_index: measure, mark: value.trim() || null }, 'SetNavigationMark'); } catch (error) { uiAlert(`ナビゲーション記号を変更できませんでした: ${userFacingError(error)}`); } }); volta.addEventListener('click', async () => { if (!currentScore || !selectedAddress) return; const measure = selectedAddress.measure; const current = currentScore.parts?.[selectedAddress.part]?.staves?.[selectedAddress.staff]?.measures?.[measure]?.volta; const value = await uiPrompt('Volta ending number (blank clears, e.g. 1 or 2)', current?.number ? String(current.number) : ''); if (value === null) return; const number = value.trim() ? Number(value) : null; if (number !== null && (!Number.isInteger(number) || number < 1 || number > 8)) return uiAlert('Volta numberは1〜8の整数で入力してください。'); try { await applyCommand({ type: 'set_volta', measure_index: measure, volta: number === null ? null : { number, kind: 'begin_end' } }, 'SetVolta'); } catch (error) { uiAlert(`Voltaを変更できませんでした: ${userFacingError(error)}`); } }); }
installNavigationControls();
function installExpressionControls() { const expression = document.createElement('button'); expression.id = 'expression-button'; expression.className = 'quiet'; expression.textContent = 'Expression'; const cue = document.createElement('button'); cue.id = 'cue-button'; cue.className = 'quiet'; cue.textContent = 'Cue'; $('score-meta').insertBefore(expression, $('mixer-button')); $('score-meta').insertBefore(cue, $('mixer-button')); expression.addEventListener('click', async () => { if (!currentScore || !selectedAddress) return; const measure = selectedAddress.measure; const current = currentScore.parts?.[selectedAddress.part]?.staves?.[selectedAddress.staff]?.measures?.[measure]?.expression_text || ''; const text = await uiPrompt(`Expression for measure ${measure + 1}`, current); if (text === null) return; try { await applyCommand({ type: 'set_expression_text', measure_index: measure, text: text.trim() || null }, 'SetExpressionText'); } catch (error) { uiAlert(`表現記号を変更できませんでした: ${userFacingError(error)}`); } }); cue.addEventListener('click', async () => { if (!currentScore || !selectedAddress) return; const { part, staff, measure, voice, note } = selectedAddress; const item = currentScore.parts?.[part]?.staves?.[staff]?.measures?.[measure]?.voices?.[voice]?.[note]; if (!item) return; try { await applyCommand({ type: 'set_cue', part_index: part, staff_index: staff, measure_index: measure, voice, note_index: note, is_cue: !item.is_cue }, 'SetCue'); } catch (error) { uiAlert(`キュー音符を変更できませんでした: ${userFacingError(error)}`); } }); }
installExpressionControls();
async function openTextStyleEditor(initialStyle = null) {
  if (!currentScore || !selectedAddress) return;
  const style = initialStyle || await uiPrompt('Text style: Expression, Technique, RehearsalMark, or Generic', 'Expression');
  if (style === null) return;
  const normalized = style.trim().toLowerCase();
  const styleName = normalized === 'expression' ? 'Expression' : normalized === 'technique' ? 'Technique' : normalized === 'rehearsalmark' || normalized === 'rehearsal mark' ? 'RehearsalMark' : normalized === 'generic' ? 'Generic' : null;
  if (!styleName) return uiAlert('Text styleは Expression / Technique / RehearsalMark / Generic のいずれかです。');
  const { part, staff, measure, voice, note } = selectedAddress;
  const measureData = currentScore.parts?.[part]?.staves?.[staff]?.measures?.[measure];
  const genericIndex = styleName === 'Generic' ? (measureData?.texts || []).findIndex((item) => item?.style === 'Generic') : -1;
  const current = styleName === 'Technique' ? measureData?.voices?.[voice]?.[note]?.technique_text || '' : styleName === 'RehearsalMark' ? measureData?.rehearsal_mark || '' : styleName === 'Generic' ? (genericIndex >= 0 ? measureData.texts[genericIndex]?.text || '' : '') : measureData?.expression_text || '';
  const text = await uiPrompt(`${styleName} text (blank clears)`, current); if (text === null) return;
  try {
    const command = styleName === 'Technique' ? { type: 'set_technique_text', part_index: part, staff_index: staff, measure_index: measure, voice, note_index: note, text: text.trim() || null } : styleName === 'RehearsalMark' ? { type: 'set_rehearsal_mark', measure_index: measure, text: text.trim() || null } : styleName === 'Generic' ? { type: 'set_measure_text', part_index: part, staff_index: staff, measure_index: measure, text_index: genericIndex >= 0 ? genericIndex : (measureData?.texts || []).length, text: text.trim() ? { style: 'Generic', text: text.trim() } : null } : { type: 'set_expression_text', measure_index: measure, text: text.trim() || null };
    await applyCommand(command, `SetTextStyle:${styleName}`);
  } catch (error) { uiAlert(`Text styleを変更できませんでした: ${userFacingError(error)}`); }
}
function installTextStyleEditor() {
  const button = document.createElement('button'); button.id = 'text-style-button'; button.className = 'quiet'; button.textContent = 'Text style'; $('score-meta').insertBefore(button, $('mixer-button'));
  button.addEventListener('click', () => openTextStyleEditor());
}
installTextStyleEditor();
function installNoteAppearanceControls() { const head = document.createElement('button'); head.id = 'note-head-button'; head.className = 'quiet'; head.textContent = 'Notehead'; const fingering = document.createElement('button'); fingering.id = 'fingering-button'; fingering.className = 'quiet'; fingering.textContent = 'Fingering'; $('score-meta').insertBefore(head, $('mixer-button')); $('score-meta').insertBefore(fingering, $('mixer-button')); head.addEventListener('click', async () => { if (!currentScore || !selectedAddress) return; const { part, staff, measure, voice, note } = selectedAddress; const value = await uiPrompt('Notehead: Normal, Diamond, X, Triangle', 'Normal'); if (value === null) return; const normalized = value.trim().toLowerCase(); const noteHead = normalized === 'diamond' ? 'Diamond' : normalized === 'x' ? 'X' : normalized === 'triangle' ? 'Triangle' : normalized === 'normal' ? 'Normal' : null; if (!noteHead) return uiAlert('Noteheadは Normal / Diamond / X / Triangle のいずれかです。'); try { await applyCommand({ type: 'set_note_head', part_index: part, staff_index: staff, measure_index: measure, voice, note_index: note, note_head: noteHead }, 'SetNoteHead'); } catch (error) { uiAlert(`符頭を変更できませんでした: ${userFacingError(error)}`); } }); fingering.addEventListener('click', async () => { if (!currentScore || !selectedAddress) return; const { part, staff, measure, voice, note } = selectedAddress; const item = currentScore.parts?.[part]?.staves?.[staff]?.measures?.[measure]?.voices?.[voice]?.[note]; const value = await uiPrompt('Fingering: blank clears, 0-5', item?.fingering == null ? '' : String(item.fingering)); if (value === null) return; const fingeringValue = value.trim() ? Number(value) : null; if (fingeringValue !== null && (!Number.isInteger(fingeringValue) || fingeringValue < 0 || fingeringValue > 5)) return uiAlert('Fingeringは0〜5の整数です。'); try { await applyCommand({ type: 'set_fingering', part_index: part, staff_index: staff, measure_index: measure, voice, note_index: note, fingering: fingeringValue }, 'SetFingering'); } catch (error) { uiAlert(`運指を変更できませんでした: ${userFacingError(error)}`); } }); }
installNoteAppearanceControls();
function installGuitarControls() { const stringButton = document.createElement('button'); stringButton.id = 'string-number-button'; stringButton.className = 'quiet'; stringButton.textContent = 'String'; const techniqueButton = document.createElement('button'); techniqueButton.id = 'technique-button'; techniqueButton.className = 'quiet'; techniqueButton.textContent = 'Technique'; $('score-meta').insertBefore(stringButton, $('mixer-button')); $('score-meta').insertBefore(techniqueButton, $('mixer-button')); stringButton.addEventListener('click', async () => { if (!currentScore || !selectedAddress) return; const { part, staff, measure, voice, note } = selectedAddress; const item = currentScore.parts?.[part]?.staves?.[staff]?.measures?.[measure]?.voices?.[voice]?.[note]; const value = await uiPrompt('String number: blank clears, 1-12', item?.string_number == null ? '' : String(item.string_number)); if (value === null) return; const stringNumber = value.trim() ? Number(value) : null; if (stringNumber !== null && (!Number.isInteger(stringNumber) || stringNumber < 1 || stringNumber > 12)) return uiAlert('String numberは1〜12の整数です。'); try { await applyCommand({ type: 'set_string_number', part_index: part, staff_index: staff, measure_index: measure, voice, note_index: note, string_number: stringNumber }, 'SetStringNumber'); } catch (error) { uiAlert(`弦番号を変更できませんでした: ${userFacingError(error)}`); } }); techniqueButton.addEventListener('click', async () => { if (!currentScore || !selectedAddress) return; const { part, staff, measure, voice, note } = selectedAddress; const value = await uiPrompt('Technique: Bend, Slide, HammerOn, PullOff (blank clears)', ''); if (value === null) return; const normalized = value.trim().toLowerCase(); const technique = normalized ? ({ bend: 'Bend', slide: 'Slide', hammeron: 'HammerOn', 'hammer-on': 'HammerOn', pulloff: 'PullOff', 'pull-off': 'PullOff' }[normalized] || null) : null; if (value.trim() && !technique) return uiAlert('Techniqueは Bend / Slide / HammerOn / PullOff のいずれかです。'); try { await applyCommand({ type: 'set_guitar_technique', part_index: part, staff_index: staff, measure_index: measure, voice, note_index: note, technique }, 'SetGuitarTechnique'); } catch (error) { uiAlert(`奏法を変更できませんでした: ${userFacingError(error)}`); } }); }
installGuitarControls();
function installOrnamentControls() { const arpeggio = document.createElement('button'); arpeggio.id = 'arpeggio-button'; arpeggio.className = 'quiet'; arpeggio.textContent = 'Arpeggio'; const trill = document.createElement('button'); trill.id = 'trill-button'; trill.className = 'quiet'; trill.textContent = 'Trill line'; $('score-meta').insertBefore(arpeggio, $('mixer-button')); $('score-meta').insertBefore(trill, $('mixer-button')); arpeggio.addEventListener('click', async () => { if (!currentScore || !selectedAddress) return; const { part, staff, measure, voice, note } = selectedAddress; const value = await uiPrompt('Arpeggio: up, down, or blank to clear', 'up'); if (value === null) return; const direction = value.trim() ? value.trim().toLowerCase() === 'up' ? true : value.trim().toLowerCase() === 'down' ? false : undefined : null; if (direction === undefined) return uiAlert('Arpeggioは up / down のいずれかです。'); try { await applyCommand({ type: 'set_arpeggio', part_index: part, staff_index: staff, measure_index: measure, voice_index: voice, note_index: note, direction }, 'SetArpeggio'); } catch (error) { uiAlert(`アルペジオを変更できませんでした: ${userFacingError(error)}`); } }); let start = null; trill.addEventListener('click', () => { start = selectedAddress; if (start) uiAlert('Trill line: 終了音符をクリックしてください。'); }); window.addEventListener('score-note-click', async (event) => { if (!start || !event.detail || !currentScore) return; const end = event.detail; try { await applyCommand({ type: 'toggle_trill_line', start, end }, 'ToggleTrillLine'); } catch (error) { uiAlert(`トリルラインを変更できませんでした: ${userFacingError(error)}`); } finally { start = null; } }); }
installOrnamentControls();
function installAdvancedNotationControls() {
  const glissando = document.createElement('button'); glissando.id = 'glissando-button'; glissando.className = 'quiet'; glissando.textContent = 'Glissando';
  const crossStaff = document.createElement('button'); crossStaff.id = 'cross-staff-button'; crossStaff.className = 'quiet'; crossStaff.textContent = 'Cross-staff';
  $('score-meta').insertBefore(glissando, $('mixer-button')); $('score-meta').insertBefore(crossStaff, $('mixer-button'));
  let start = null;
  glissando.addEventListener('click', () => { if (!selectedAddress) return; start = selectedAddress; uiAlert('Glissando: 終了音符をクリックしてください。'); });
  window.addEventListener('score-note-click', async (event) => {
    if (!start || !event.detail || !currentScore) return;
    const end = event.detail;
    if (start.part !== end.part || start.staff !== end.staff || start.measure !== end.measure || start.voice !== end.voice || start.note >= end.note) { start = end; return; }
    try {
      await applyCommand({ type: 'batch', label: 'SetGlissando', commands: [
        { type: 'set_glissando', part_index: start.part, staff_index: start.staff, measure_index: start.measure, voice: start.voice, note_index: start.note, start: true, end: false },
        { type: 'set_glissando', part_index: end.part, staff_index: end.staff, measure_index: end.measure, voice: end.voice, note_index: end.note, start: false, end: true },
      ] }, 'SetGlissando');
    } catch (error) { uiAlert(`グリッサンドを変更できませんでした: ${userFacingError(error)}`); } finally { start = null; }
  });
  crossStaff.addEventListener('click', async () => {
    if (!currentScore || !selectedAddress) return;
    const staffCount = currentScore.parts?.[selectedAddress.part]?.staves?.length || 1;
    if (staffCount < 2) return uiAlert('Cross-staffには2つ以上の譜表が必要です。');
    const current = currentScore.parts[selectedAddress.part].staves[selectedAddress.staff].measures[selectedAddress.measure].voices[selectedAddress.voice][selectedAddress.note]?.cross_staff?.target_staff;
    const value = await uiPrompt(`Cross-staff target (1-${staffCount}, blank clears)`, current == null ? '' : String(current + 1));
    if (value === null) return;
    const target = value.trim() ? Number(value) - 1 : null;
    if (target !== null && (!Number.isInteger(target) || target < 0 || target >= staffCount || target === selectedAddress.staff)) return uiAlert('Cross-staff targetは別の譜表番号を指定してください。');
    try { await applyCommand({ type: 'set_cross_staff', part_index: selectedAddress.part, staff_index: selectedAddress.staff, measure_index: selectedAddress.measure, voice: selectedAddress.voice, note_index: selectedAddress.note, placement: target === null ? null : { target_staff: target, target_voice: null } }, 'SetCrossStaff'); } catch (error) { uiAlert(`Cross-staffを変更できませんでした: ${userFacingError(error)}`); }
  });
}
installAdvancedNotationControls();
function installTechniqueTextControl() { const button = document.createElement('button'); button.id = 'technique-text-button'; button.className = 'quiet'; button.textContent = 'Technique text'; $('score-meta').insertBefore(button, $('mixer-button')); button.addEventListener('click', async () => { if (!currentScore || !selectedAddress) return; const { part, staff, measure, voice, note } = selectedAddress; const item = currentScore.parts?.[part]?.staves?.[staff]?.measures?.[measure]?.voices?.[voice]?.[note]; const value = await uiPrompt('Technique text (pizz., arco, con sord.; blank clears)', item?.technique_text || ''); if (value === null) return; try { await applyCommand({ type: 'set_technique_text', part_index: part, staff_index: staff, measure_index: measure, voice, note_index: note, text: value.trim() || null }, 'SetTechniqueText'); } catch (error) { uiAlert(`奏法テキストを変更できませんでした: ${userFacingError(error)}`); } }); }
installTechniqueTextControl();
function installOttavaControl() { const button = document.createElement('button'); button.id = 'ottava-button'; button.className = 'quiet'; button.textContent = 'Ottava'; const kind = document.createElement('select'); kind.id = 'ottava-kind'; kind.setAttribute('aria-label', 'Ottava type'); kind.innerHTML = '<option value="Va8">8va</option><option value="Vb8">8vb</option><option value="Ma15">15ma</option><option value="Mb15">15mb</option><option value="clear">Clear ottava</option>'; $('score-meta').insertBefore(kind, $('mixer-button')); $('score-meta').insertBefore(button, $('mixer-button')); button.addEventListener('click', () => { if (!currentScore) return; selectTool('ottava'); button.classList.add('active'); }); }
installOttavaControl();
function installStemControl() { const button = document.createElement('button'); button.id = 'stem-button'; button.className = 'quiet'; button.textContent = 'Stem'; $('score-meta').insertBefore(button, $('mixer-button')); button.addEventListener('click', async () => { if (!currentScore || !selectedAddress) return; const { part, staff, measure, voice, note } = selectedAddress; const item = currentScore.parts?.[part]?.staves?.[staff]?.measures?.[measure]?.voices?.[voice]?.[note]; const value = await uiPrompt('Stem direction: auto, up, or down', item?.stem_up === true ? 'up' : item?.stem_up === false ? 'down' : 'auto'); if (value === null) return; const stemUp = value.trim().toLowerCase() === 'auto' ? null : value.trim().toLowerCase() === 'up' ? true : value.trim().toLowerCase() === 'down' ? false : undefined; if (stemUp === undefined) return uiAlert('Stem directionは auto / up / down のいずれかです。'); try { await applyCommand({ type: 'set_stem', part_index: part, staff_index: staff, measure_index: measure, voice_index: voice, note_index: note, stem_up: stemUp }, 'SetStem'); } catch (error) { uiAlert(`stem方向を変更できませんでした: ${userFacingError(error)}`); } }); }
installStemControl();
function installPedalControl() { const button = document.createElement('button'); button.id = 'pedal-button'; button.className = 'quiet'; button.textContent = 'Pedal'; $('score-meta').insertBefore(button, $('mixer-button')); button.addEventListener('click', () => { if (!currentScore) return; selectTool('pedal'); button.classList.add('active'); }); }
installPedalControl();
function installLayoutControls() { const multiRest = document.createElement('button'); multiRest.id = 'multi-rest-button'; multiRest.className = 'quiet'; multiRest.textContent = 'Multi-rest'; const pageBreak = document.createElement('button'); pageBreak.id = 'page-break-button'; pageBreak.className = 'quiet'; pageBreak.textContent = 'Page break'; const systemBreak = document.createElement('button'); systemBreak.id = 'system-break-button'; systemBreak.className = 'quiet'; systemBreak.textContent = 'System break'; $('score-meta').insertBefore(multiRest, $('mixer-button')); $('score-meta').insertBefore(pageBreak, $('mixer-button')); $('score-meta').insertBefore(systemBreak, $('mixer-button')); const measureAtSelection = () => selectedAddress?.measure; multiRest.addEventListener('click', async () => { const measure = measureAtSelection(); if (!currentScore || measure === undefined) return; const current = currentScore.parts?.[0]?.staves?.[0]?.measures?.[measure]?.multi_rest_count; const value = await uiPrompt('Multi-rest count (blank clears, 2-99)', current ? String(current) : ''); if (value === null) return; const count = value.trim() ? Number(value) : null; if (count !== null && (!Number.isInteger(count) || count < 2 || count > 99)) return uiAlert('Multi-rest countは2〜99の整数です。'); try { await applyCommand({ type: 'set_multi_rest', measure_index: measure, count }, 'SetMultiRest'); } catch (error) { uiAlert(`マルチレストを変更できませんでした: ${userFacingError(error)}`); } }); const toggleBreak = (type, button) => async () => { const measure = measureAtSelection(); if (!currentScore || measure === undefined) return; const current = currentScore.parts?.[0]?.staves?.[0]?.measures?.[measure]?.[type]; try { await applyCommand({ type: type === 'page_break' ? 'set_page_break' : 'set_system_break', measure_index: measure, value: !current }, type === 'page_break' ? 'SetPageBreak' : 'SetSystemBreak'); button.classList.toggle('active', !current); } catch (error) { uiAlert(`レイアウト区切りを変更できませんでした: ${userFacingError(error)}`); } }; pageBreak.addEventListener('click', toggleBreak('page_break', pageBreak)); systemBreak.addEventListener('click', toggleBreak('system_break', systemBreak)); }
installLayoutControls();
function installMidiInputControl() { const button = document.createElement('button'); button.id = 'midi-input-button'; button.className = 'quiet'; button.textContent = 'MIDI input'; const selector = document.createElement('select'); selector.id = 'midi-input-select'; selector.setAttribute('aria-label', 'MIDI input device'); const status = document.createElement('span'); status.id = 'midi-input-status'; status.className = 'muted'; status.textContent = 'MIDI off'; $('score-meta').insertBefore(selector, $('mixer-button')); $('score-meta').insertBefore(button, $('mixer-button')); $('score-meta').insertBefore(status, $('mixer-button')); selector.addEventListener('change', () => { mixerState.midiInputId = selector.value; saveMixer(); if (!midiAccess || !midiInput) return; const next = [...midiAccess.inputs.values()].find((input) => input.id === selector.value); if (!next) return; midiInput.onmidimessage = null; midiInput = next; midiInput.onmidimessage = handleMessage; button.textContent = 'Disconnect MIDI'; status.textContent = `MIDI: ${next.name || 'connected'}`; }); let midiAccess = null; const refreshInputs = () => { if (!midiAccess) return; const previous = selector.value; const inputs = [...midiAccess.inputs.values()]; selector.replaceChildren(...inputs.map((input) => { const option = document.createElement('option'); option.value = input.id; option.textContent = input.name || `MIDI input ${input.id}`; return option; })); const preferred = mixerState.midiInputId; if (inputs.some((input) => input.id === preferred)) selector.value = preferred; else if (inputs.some((input) => input.id === previous)) selector.value = previous; selector.disabled = inputs.length === 0; }; const handleMessage = async ({ data }) => { const [command, midi, velocity] = data || []; if ((command & 0xf0) !== 0x90 || !velocity || !currentScore) return; const part = currentScore.parts?.[activePartIndex]; const staffIndex = Number($('staff-select')?.value || 0); const staff = part?.staves?.[staffIndex]; const measureIndex = selectedAddress?.part === activePartIndex && selectedAddress?.staff === staffIndex ? selectedAddress.measure : 0; const voiceIndex = selectedAddress?.part === activePartIndex && selectedAddress?.staff === staffIndex ? selectedAddress.voice : activeVoiceIndex; const voice = staff?.measures?.[measureIndex]?.voices?.[voiceIndex]; if (!voice) return; const position = selectedAddress?.part === activePartIndex && selectedAddress?.staff === staffIndex && selectedAddress.measure === measureIndex && selectedAddress.voice === voiceIndex ? selectedAddress.note : voice.length; try { await applyCommand({ type: 'add_note', part_index: activePartIndex, staff_index: staffIndex, measure_index: measureIndex, voice: voiceIndex, position, pitch: pitchFromMidi(midi), duration: 'quarter', dot_count: 0, is_rest: false }, 'MidiInputNote'); } catch (error) { status.textContent = `MIDI error: ${userFacingError(error)}`; } }; const handleStateChange = ({ port }) => { refreshInputs(); if (port === midiInput && port.state === 'disconnected') { midiInput = null; button.textContent = 'MIDI input'; status.textContent = 'MIDI disconnected'; } }; button.addEventListener('click', async () => { if (midiInput) { midiInput.onmidimessage = null; midiInput = null; button.textContent = 'MIDI input'; status.textContent = 'MIDI off'; return; } if (!navigator.requestMIDIAccess) { status.textContent = 'Web MIDI unavailable'; return; } try { midiAccess = await navigator.requestMIDIAccess(); midiAccess.onstatechange = handleStateChange; refreshInputs(); const input = [...midiAccess.inputs.values()].find((candidate) => candidate.id === selector.value) || [...midiAccess.inputs.values()][0]; if (!input) { status.textContent = 'No MIDI input'; return; } selector.value = input.id; mixerState.midiInputId = input.id; saveMixer(); midiInput = input; midiInput.onmidimessage = handleMessage; button.textContent = 'Disconnect MIDI'; status.textContent = `MIDI: ${input.name || 'connected'}`; } catch (error) { status.textContent = `MIDI denied: ${userFacingError(error)}`; } }); }
installMidiInputControl();
function groupScoreMetaControls() {
  const meta = $('score-meta');
  if (!meta || meta.querySelector('.meta-groups')) return;
  const groups = {
    Score: ['time-select', 'key-select', 'add-measure-button', 'delete-measure-button'],
    Notation: ['lyric-button', 'chord-button', 'rehearsal-button', 'measure-tempo-button', 'repeat-start-button', 'repeat-end-button', 'navigation-button', 'volta-button', 'expression-button', 'text-style-button', 'cue-button', 'note-head-button', 'fingering-button', 'string-number-button', 'technique-button', 'arpeggio-button', 'trill-button', 'glissando-button', 'cross-staff-button', 'technique-text-button', 'ottava-kind', 'ottava-button', 'stem-button'],
    Parts: ['part-select', 'staff-select', 'part-view-button', 'add-part-button', 'delete-part-button', 'add-staff-button', 'delete-staff-button', 'rename-part-button', 'export-part-button', 'export-part-midi-button', 'part-group-button'],
    Layout: ['multi-rest-button', 'page-break-button', 'system-break-button'],
    Playback: ['pedal-button', 'midi-input-select', 'midi-input-button', 'midi-input-status']
  };
  const grouped = new Set(Object.values(groups).flat());
  const container = document.createElement('div'); container.className = 'meta-groups';
  Object.entries(groups).forEach(([label, ids]) => { const elements = ids.map((id) => $(id)).filter(Boolean); if (!elements.length) return; const details = document.createElement('details'); details.className = `meta-group meta-group-${label.toLowerCase()}`; if (label === 'Score') details.open = true; const summary = document.createElement('summary'); summary.textContent = label; details.append(summary, ...elements); container.append(details); });
  const extra = [...meta.children].filter((element) => !grouped.has(element.id) && !['project-title', 'project-summary', 'tempo-display', 'settings-button'].includes(element.id));
  if (extra.length) { const details = document.createElement('details'); details.className = 'meta-group meta-group-more'; const summary = document.createElement('summary'); summary.textContent = 'More'; details.append(summary, ...extra); container.append(details); }
  const settings = $('settings-button'); meta.append(container); if (settings) meta.append(settings);
}
groupScoreMetaControls();
function activatePaletteItem(item) {
  if (item.command) return dispatchApplicationMenuCommand(item.command);
  const target = $(item.target);
  if (!target || target.disabled) return;
  if (item.target === 'clef-select') {
    if (!currentScore) return;
    return applyCommand({ type: 'set_clef', part_index: activePartIndex, staff_index: Number($('staff-select')?.value || 0), clef: item.value }, 'SetClef').catch((error) => uiAlert(`Clef could not be changed: ${userFacingError(error)}`));
  }
  if ('value' in item && 'value' in target) {
    target.value = item.value;
    target.dispatchEvent(new Event('change', { bubbles: true }));
    return;
  }
  target.click();
}
function refreshSelectionProperties() {
  const workspace = window.AcordeMuseScoreWorkspace;
  const snapshot = workspace?.selectionSnapshot(currentScore, selectedAddress) || { selected: false };
  const summary = $('selection-properties-summary');
  if (summary) summary.textContent = snapshot.selected ? snapshot.label : (LANGUAGE_COPY[language]?.propertyHelp || 'Select a note or rest to edit its properties.');
  const status = $('selection-status'); if (status) status.textContent = selectedRange ? `Measures ${selectedRange[0] + 1}–${selectedRange[1] + 1}` : snapshot.selected ? snapshot.label : 'No selection';
  const editor = $('selection-properties-editor');
  if (!editor) return;
  editor.querySelectorAll('input, select, button').forEach((control) => { control.disabled = !snapshot.selected; });
  if (!snapshot.selected) return;
  $('property-duration').value = snapshot.duration;
  $('property-dot').checked = snapshot.dotted;
  $('property-dynamic').value = snapshot.dynamic;
  $('property-stem').value = snapshot.stem;
  $('property-fingering').value = snapshot.fingering;
  $('property-string-number').value = snapshot.stringNumber;
}
async function applySelectionProperty(property, value) {
  const workspace = window.AcordeMuseScoreWorkspace;
  const snapshot = workspace?.selectionSnapshot(currentScore, selectedAddress);
  if (!snapshot?.selected) return;
  if (property === 'fingering' && value !== '' && (!Number.isInteger(Number(value)) || Number(value) < 0 || Number(value) > 5)) return uiAlert('Fingering must be an integer from 0 to 5.');
  if (property === 'string-number' && value !== '' && (!Number.isInteger(Number(value)) || Number(value) < 1 || Number(value) > 12)) return uiAlert('String number must be an integer from 1 to 12.');
  const normalized = property === 'duration' ? engineDuration(value) : property === 'dot' ? Boolean(value) : value;
  const command = workspace.propertyCommand(property, normalized, selectedAddress, { ...snapshot, duration: engineDuration(snapshot.duration) });
  if (!command) return;
  try { await applyCommand(command, `Properties:${property}`); } catch (error) { uiAlert(`Property could not be changed: ${userFacingError(error)}`); }
}
function installSelectionAwareProperties(panel) {
  panel.className = 'sidebar-panel sidebar-properties hidden';
  panel.innerHTML = '<div class="sidebar-panel-heading"><strong>Properties</strong><span>F8</span></div><p id="selection-properties-summary" class="sidebar-help">Select a note or rest to edit its properties.</p><section id="selection-properties-editor" class="property-section"><h2>Selection</h2><label>Duration<select id="property-duration"><option value="sixtyfourth">64th</option><option value="thirtysecond">32nd</option><option value="sixteenth">16th</option><option value="eighth">Eighth</option><option value="quarter">Quarter</option><option value="half">Half</option><option value="whole">Whole</option></select></label><label class="check-row"><input id="property-dot" type="checkbox" /> Dotted</label><label>Dynamic<select id="property-dynamic"><option value="">None</option><option value="P">p</option><option value="Mp">mp</option><option value="Mf">mf</option><option value="F">f</option><option value="Sfz">sfz</option></select></label><label>Stem<select id="property-stem"><option value="auto">Auto</option><option value="up">Up</option><option value="down">Down</option></select></label><label>Fingering<input id="property-fingering" type="number" min="0" max="5" /></label><label>String number<input id="property-string-number" type="number" min="1" max="12" /></label></section><section class="property-section property-score"><h2>Score</h2><div id="property-score-controls"></div><button id="property-score-settings" class="quiet">Score properties…</button><button id="property-page-settings" class="quiet">Page settings…</button><button id="property-text-style" class="quiet">Text style…</button><button id="property-history" class="quiet">Edit history</button></section>';
  const bindings = { 'property-duration': 'duration', 'property-dynamic': 'dynamic', 'property-stem': 'stem', 'property-fingering': 'fingering', 'property-string-number': 'string-number' };
  Object.entries(bindings).forEach(([id, property]) => $(id).addEventListener('change', () => applySelectionProperty(property, $(id).value)));
  $('property-dot').addEventListener('change', () => applySelectionProperty('dot', $('property-dot').checked));
  [['property-score-settings', 'settings-button'], ['property-page-settings', 'page-layout-apply'], ['property-text-style', 'text-style-button'], ['property-history', 'history-button']].forEach(([source, target]) => $(source)?.addEventListener('click', () => target === 'page-layout-apply' ? openPageSettings() : $(target)?.click()));
  refreshSelectionProperties();
}
function mixerIsVisible() { return Boolean($('mixer-settings')?.open); }
function setApplicationMode(value) {
  const mode = window.AcordeMuseScoreShell?.normalizeMode(value) || 'score';
  document.documentElement.dataset.composerMode = mode;
  document.querySelector('.workspace')?.classList.toggle('hidden', mode !== 'score');
  $('composer-home')?.classList.toggle('hidden', mode !== 'home');
  $('composer-publish')?.classList.toggle('hidden', mode !== 'publish');
  document.querySelectorAll('.composer-mode-button').forEach((button) => {
    const active = button.dataset.mode === mode;
    button.classList.toggle('active', active);
    button.setAttribute('aria-selected', String(active));
    button.tabIndex = active ? 0 : -1;
  });
  if (mode === 'home') refreshHomeRecentScores();
  if (mode === 'publish') {
    const name = $('publish-document-name'); if (name) name.textContent = $('file-name')?.textContent || 'Untitled score';
    const status = $('publish-document-status'); if (status) status.textContent = $('save-status')?.textContent || 'Saved';
  }
  if (workspacePersistenceReady) persistWorkspaceFromDom();
}
async function refreshHomeRecentScores() {
  const host = $('home-recent-list'); if (!host) return;
  host.replaceChildren(Object.assign(document.createElement('p'), { className: 'muted', textContent: 'Loading recent scores…' }));
  try {
    const items = await window.acorde.recentFiles();
    if (!items.length) { host.replaceChildren(Object.assign(document.createElement('p'), { className: 'muted', textContent: 'No recent scores.' })); return; }
    host.replaceChildren(...items.slice(0, 8).map((item, index) => {
      const button = document.createElement('button'); button.type = 'button'; button.className = 'home-recent-item';
      const title = document.createElement('strong'); title.textContent = String(item.name || `Score ${index + 1}`);
      const detail = document.createElement('span'); detail.textContent = item.openedAt ? new Date(item.openedAt).toLocaleString(language) : 'Local score';
      button.append(title, detail); button.addEventListener('click', async () => { await openRecentScoreAt(index); setApplicationMode('score'); }); return button;
    }));
  } catch { host.replaceChildren(Object.assign(document.createElement('p'), { className: 'muted', textContent: 'Recent scores are unavailable.' })); }
}
function applyToolbarVisibility(value) {
  const toolbar = window.AcordeWorkspaceState?.normalizeToolbar(value) || {};
  Object.entries(window.AcordeMuseScoreShell?.TOOLBAR_TARGETS || {}).forEach(([name, ids]) => ids.forEach((id) => $(id)?.classList.toggle('toolbar-item-hidden', toolbar[name] === false)));
  document.querySelectorAll('#toolbar-config-list input').forEach((input) => { input.checked = toolbar[input.value] !== false; });
}
function applyComposerTheme(value) {
  const theme = ['light', 'dark', 'high-contrast'].includes(value) ? value : 'light';
  document.documentElement.dataset.theme = theme;
  const selector = $('theme-select'); if (selector) selector.value = theme;
}
function refreshWorkspaceOptions(selected = $('workspace-select')?.value) {
  const select = $('workspace-select'); if (!select) return;
  select.querySelectorAll('option[data-custom]').forEach((option) => option.remove());
  Object.keys(customWorkspaces).sort((a, b) => a.localeCompare(b)).forEach((name) => { const option = new Option(name, `custom:${name}`); option.dataset.custom = 'true'; select.append(option); });
  if ([...select.options].some((option) => option.value === selected)) select.value = selected;
}
async function saveCurrentWorkspace() {
  const raw = await uiPrompt('Workspace name', 'My workspace');
  const name = window.AcordeMuseScoreShell?.normalizeWorkspaceName(raw); if (!name) return;
  customWorkspaces[name] = { ...captureWorkspaceState(), activeWorkspace: `custom:${name}` };
  storeJson(CUSTOM_WORKSPACES_KEY, customWorkspaces); refreshWorkspaceOptions(`custom:${name}`); persistWorkspaceFromDom();
}
function selectWorkspace(value) {
  if (String(value).startsWith('custom:')) { const name = String(value).slice(7); if (customWorkspaces[name]) applyWorkspaceState({ ...customWorkspaces[name], activeWorkspace: value }); return; }
  applyWorkspaceState(window.AcordeWorkspaceState.preset(value));
}
function toggleUtilityPanel(id, visible) {
  const panel = $(id); if (!panel) return;
  panel.classList.toggle('hidden', visible === undefined ? !panel.classList.contains('hidden') : !visible);
  if (id === 'timeline-panel' && !panel.classList.contains('hidden')) renderTimeline();
  syncApplicationMenuState();
}
function installFocusCycle() {
  document.addEventListener('keydown', (event) => {
    if (event.key !== 'F6' || event.metaKey || event.ctrlKey || event.altKey) return;
    event.preventDefault();
    const targets = {
      'mode-tabs': document.querySelector('.composer-mode-button.active'),
      'score-actions': document.querySelector('.musescore-score-actions button'),
      'playback-toolbar': document.querySelector('.musescore-playback button'),
      'note-input-toolbar': [...document.querySelectorAll('.editor-toolbar :is(button,select,input)')].find((element) => !element.disabled && element.getClientRects().length > 0) || null,
      'left-sidebar': document.querySelector('.sidebar-tabs [aria-selected="true"]'),
      'score-view': document.querySelector('#score [data-acorde-kind="note"], #score [data-acorde-kind="measure"], #score'),
      'right-dock': document.querySelector('#mixer-settings[open] input, .right-panel:not(.hidden) button'),
      'status-bar': document.querySelector('.transport :is(button,select,input)'),
    };
    const available = Object.keys(targets).filter((name) => targets[name]);
    const current = Object.entries(targets).find(([, element]) => element?.contains?.(document.activeElement) || element === document.activeElement)?.[0];
    const next = window.AcordeMuseScoreShell?.nextFocusRegion(current, available, event.shiftKey) || available[0];
    targets[next]?.focus();
  });
}
function installMuseScoreWorkspaceLayout() {
  const topbar = document.querySelector('.topbar'); const topActions = document.querySelector('.top-actions'); const editor = document.querySelector('.editor'); const toolbar = document.querySelector('.editor-toolbar'); const scoreMeta = $('score-meta'); const transport = document.querySelector('.transport');
  if (!topbar || !topActions || !editor || !toolbar || !scoreMeta || !transport || document.querySelector('.musescore-score-actions')) return;
  const modeTabs = document.createElement('div'); modeTabs.className = 'composer-mode-tabs'; modeTabs.setAttribute('role', 'tablist'); modeTabs.setAttribute('aria-label', 'Application mode');
  ['home', 'score', 'publish'].forEach((mode) => { const button = document.createElement('button'); button.type = 'button'; button.className = 'composer-mode-button'; button.dataset.mode = mode; button.setAttribute('role', 'tab'); button.textContent = mode[0].toUpperCase() + mode.slice(1); button.addEventListener('click', () => setApplicationMode(mode)); modeTabs.append(button); });
  topbar.insertBefore(modeTabs, topActions);
  editor.insertBefore(toolbar, scoreMeta);
  const scoreActions = document.createElement('div'); scoreActions.className = 'musescore-score-actions'; scoreActions.setAttribute('aria-label', 'Score panels');
  const partsButton = document.createElement('button'); partsButton.id = 'parts-button'; partsButton.className = 'quiet'; partsButton.textContent = 'Parts'; partsButton.addEventListener('click', () => { document.querySelector('.left-rail')?.classList.remove('hidden'); window.activateComposerSidebar?.('instruments'); }); scoreActions.append(partsButton);
  [['part-view-button', 'Part view'], ['mixer-button', 'Mixer']].forEach(([id, label]) => { const button = $(id); if (!button) return; button.dataset.shortLabel = label; scoreActions.append(button); });
  const playback = document.createElement('div'); playback.className = 'musescore-playback'; playback.setAttribute('aria-label', 'Playback toolbar'); installPlaybackToolbar(playback);
  topbar.insertBefore(scoreActions, topActions); topbar.insertBefore(playback, topActions);
  topActions.classList.add('command-sources');

  const home = document.createElement('section'); home.id = 'composer-home'; home.className = 'composer-mode-page hidden'; home.innerHTML = '<div class="mode-page-inner"><p class="mode-eyebrow">Acorde Composer</p><h1 id="home-title">Create and open scores</h1><p id="home-lead" class="mode-lead">Start from a template or continue a local score.</p><div class="mode-card-grid"><button type="button" data-action="template-button"><strong id="home-new-title">New score</strong><span>Choose a score template</span></button><button type="button" data-action="open-button"><strong id="home-open-title">Open score</strong><span>MusicXML, MXL, MIDI, or ABC</span></button><button type="button" data-mode-target="score"><strong id="home-continue-title">Continue editing</strong><span>Return to the current score</span></button></div><section class="home-recent"><div class="home-section-heading"><div><p class="mode-eyebrow">Recent</p><h2 id="home-recent-title">Recent scores</h2></div><button id="home-browse-button" type="button" class="quiet" data-action="open-button">Open other…</button></div><div id="home-recent-list" class="home-recent-list" aria-live="polite"></div></section></div>';
  const publish = document.createElement('section'); publish.id = 'composer-publish'; publish.className = 'composer-mode-page hidden'; publish.innerHTML = '<div class="mode-page-inner"><p class="mode-eyebrow">Publish</p><div class="publish-heading"><div><h1 id="publish-title">Export the current score</h1><p id="publish-lead" class="mode-lead">Create notation, exchange, and playback files from one place.</p></div><div class="publish-document"><strong id="publish-document-name">Untitled score</strong><span id="publish-document-status">Saved</span></div></div><div class="publish-actions"><button id="publish-print-button" type="button" class="quiet" data-action="print-button">Print…</button><button id="publish-export-button" type="button" class="primary" data-export-format="">Export…</button></div><div class="publish-grid"><button type="button" data-export-format="pdf"><strong>PDF</strong><span>Print-ready document</span></button><button type="button" data-export-format="svg"><strong>SVG</strong><span>Scalable score image</span></button><button type="button" data-export-format="musicxml"><strong>MusicXML</strong><span>Editable score exchange</span></button><button type="button" data-export-format="midi"><strong>MIDI</strong><span>Playback and DAW exchange</span></button><button type="button" data-export-format="abc"><strong>ABC</strong><span>Plain-text notation</span></button><button type="button" data-action="print-button"><strong>Print</strong><span>System print dialog</span></button></div><button id="publish-back-button" type="button" class="quiet" data-mode-target="score">Back to score</button></div>';
  document.body.insertBefore(home, document.querySelector('.workspace')); document.body.insertBefore(publish, document.querySelector('.workspace'));
  publish.querySelectorAll('[data-export-format]').forEach((button) => button.addEventListener('click', () => openExportDialog(button.dataset.exportFormat || null)));
  [home, publish].forEach((page) => { page.querySelectorAll('[data-action]').forEach((button) => button.addEventListener('click', () => $(button.dataset.action)?.click())); page.querySelectorAll('[data-mode-target]').forEach((button) => button.addEventListener('click', () => setApplicationMode(button.dataset.modeTarget))); });

  const documentTabs = document.createElement('div'); documentTabs.id = 'score-document-tabs'; documentTabs.className = 'score-document-tabs'; documentTabs.setAttribute('role', 'tablist'); documentTabs.setAttribute('aria-label', 'Score and parts'); const tabsRow = document.createElement('div'); tabsRow.className = 'score-tabs-row'; editor.insertBefore(tabsRow, toolbar); tabsRow.append(documentTabs); renderDocumentTabs();
  const tabSummary = document.createElement('section'); tabSummary.id = 'score-tab-summary'; tabSummary.className = 'score-tab-summary'; tabSummary.setAttribute('aria-label', 'Score summary'); ['project-title', 'project-summary', 'tempo-display'].forEach((id) => { const element = $(id); if (element) tabSummary.append(element); }); tabsRow.append(tabSummary);

  const primaryTools = toolbar.querySelector('.tool-group');
  const duration = $('duration-select');
  [['sixtyfourth', '64th'], ['thirtysecond', '32nd'], ['sixteenth', '16th']].reverse().forEach(([value, label]) => { if (![...duration.options].some((option) => option.value === value)) duration.prepend(new Option(label, value)); });
  const toolbarGroups = {};
  // MuseScore Studio order: note input | durations, dot, rest | accidentals | tie, slur | articulations | tuplet, flip | voices.
  [['input', 'Input'], ['duration', 'Duration'], ['accidentals', 'Accidentals'], ['lines', 'Ties and slurs'], ['articulations', 'Articulations'], ['rhythm', 'Rhythm'], ['voices', 'Voices']].forEach(([name, label]) => { const group = document.createElement('div'); group.className = 'note-input-group'; group.dataset.group = name; group.setAttribute('role', 'group'); group.setAttribute('aria-label', label); toolbarGroups[name] = group; primaryTools.append(group); });
  const noteInputButtons = buildNoteInputButtons();
  if ($('note-tool')) toolbarGroups.input.append($('note-tool'));
  toolbarGroups.duration.append(...noteInputButtons.duration); if ($('rest-tool')) toolbarGroups.duration.append($('rest-tool'));
  toolbarGroups.accidentals.append(...noteInputButtons.accidentals);
  ['tie-tool', 'slur-tool'].forEach((id) => { const control = $(id); if (control) toolbarGroups.lines.append(control); });
  toolbarGroups.articulations.append(...noteInputButtons.articulations);
  toolbarGroups.rhythm.append(...noteInputButtons.rhythm);
  const voiceButtons = document.createElement('div'); voiceButtons.id = 'voice-buttons'; voiceButtons.className = 'voice-buttons'; voiceButtons.setAttribute('aria-label', 'Voice selection');
  [1, 2, 3, 4].forEach((number) => { const button = document.createElement('button'); button.type = 'button'; button.id = `voice-button-${number}`; button.className = `tool voice-button voice-${number}`; button.dataset.voice = String(number - 1); button.textContent = String(number); button.title = `Voice ${number}`; button.setAttribute('aria-label', `Voice ${number}`); button.addEventListener('click', () => setActiveVoice(number - 1, true)); voiceButtons.append(button); });
  const voiceStatus = $('voice-status'); voiceStatus?.classList.add('visually-hidden'); toolbarGroups.voices.append(voiceButtons, voiceStatus);
  const configureToolbar = document.createElement('button'); configureToolbar.id = 'configure-toolbar-button'; configureToolbar.type = 'button'; configureToolbar.className = 'tool'; configureToolbar.textContent = '⚙'; configureToolbar.title = 'Customize toolbar'; configureToolbar.setAttribute('aria-label', 'Customize note input toolbar'); configureToolbar.addEventListener('click', () => $('toolbar-config-dialog')?.showModal()); toolbar.querySelector('.tool-group.right')?.append(configureToolbar);
  const commandSources = document.createElement('div'); commandSources.id = 'notation-command-sources'; commandSources.className = 'command-sources';
  ['select-tool', 'duration-select', 'tuplet-select', 'voice-select', 'accidental-select', 'articulation-select', 'dynamic-select', 'grace-select', 'hairpin-kind', 'hairpin-tool'].forEach((id) => { const control = $(id); if (control) commandSources.append(control); });
  const dotSource = $('dot-toggle')?.closest('label') || $('dot-toggle'); if (dotSource) commandSources.append(dotSource); toolbar.querySelectorAll('.advanced-tools').forEach((element) => commandSources.append(element));
  const historyControls = document.createElement('div'); historyControls.className = 'musescore-history'; historyControls.setAttribute('aria-label', 'Undo and redo'); ['undo-button', 'redo-button'].forEach((id) => { const control = $(id); if (control) historyControls.append(control); }); topbar.insertBefore(historyControls, topActions); toolbar.querySelectorAll('.tool-group.right .divider').forEach((element) => element.remove());
  document.body.append(commandSources); relabelNoteInputToolbar(); syncNoteInputToolbar();

  transport.classList.add('musescore-status-bar'); transport.setAttribute('aria-label', 'Status bar');
  const selectionStatus = document.createElement('span'); selectionStatus.id = 'selection-status'; selectionStatus.className = 'position-label'; selectionStatus.textContent = 'No selection'; transport.prepend(selectionStatus);
  const workspaceSelect = document.createElement('select'); workspaceSelect.id = 'workspace-select'; workspaceSelect.setAttribute('aria-label', 'Workspace'); workspaceSelect.innerHTML = '<option value="default">Default</option><option value="minimal">Minimal</option><option value="playback">Playback</option><option value="review">Review</option>'; workspaceSelect.addEventListener('change', () => selectWorkspace(workspaceSelect.value)); transport.append(workspaceSelect); refreshWorkspaceOptions('default');
  const saveWorkspace = document.createElement('button'); saveWorkspace.id = 'save-workspace-button'; saveWorkspace.type = 'button'; saveWorkspace.className = 'tool'; saveWorkspace.textContent = '＋'; saveWorkspace.title = 'Save current workspace'; saveWorkspace.setAttribute('aria-label', 'Save current workspace'); saveWorkspace.addEventListener('click', saveCurrentWorkspace); transport.append(saveWorkspace);
  const zoom = document.createElement('div'); zoom.className = 'status-zoom'; zoom.setAttribute('aria-label', 'Zoom controls'); ['zoom-out-button', 'zoom-value', 'zoom-in-button'].forEach((id) => { const control = $(id); if (control) zoom.append(control); }); transport.append(zoom);
  const viewMode = document.createElement('select'); viewMode.id = 'score-view-mode'; viewMode.setAttribute('aria-label', 'Score view mode'); viewMode.innerHTML = '<option value="page">Page view</option><option value="continuous">Continuous view</option>'; viewMode.addEventListener('change', async () => { document.querySelector('.score-area')?.classList.toggle('continuous-view', viewMode.value === 'continuous'); viewportRenderWidth = 0; if (!currentScore) return; try { await renderAndUpdateCurrentScore(); } catch (error) { uiAlert(`表示モードを変更できませんでした: ${userFacingError(error)}`); } }); transport.append(viewMode);
  const navigator = document.createElement('nav'); navigator.id = 'navigator-panel'; navigator.className = 'navigator-panel utility-dock'; navigator.dataset.utility = 'navigator'; navigator.setAttribute('aria-label', 'Score navigator'); navigator.innerHTML = '<div class="navigator-heading"><strong>Navigator</strong><span id="navigator-summary" class="muted"></span><label>Measure <input id="navigator-measure-input" type="number" min="1" value="1" /></label><button id="navigator-go-button" type="button" class="quiet">Go</button><button type="button" class="quiet utility-dock-toggle" aria-label="Float navigator">↗</button></div><div id="navigator-measures" class="navigator-measures" aria-label="Measure overview"></div>';
  editor.insertBefore(navigator, transport);
  const goToNavigatorMeasure = () => { const measures = activeMeasures(); const value = Number($('navigator-measure-input')?.value); if (Number.isInteger(value) && value >= 1 && value <= measures.length) selectMeasureRange(value - 1, value - 1); };
  $('navigator-go-button')?.addEventListener('click', goToNavigatorMeasure); $('navigator-measure-input')?.addEventListener('change', goToNavigatorMeasure); renderNavigator();
  const timeline = document.createElement('section'); timeline.id = 'timeline-panel'; timeline.className = 'timeline-panel utility-dock hidden'; timeline.dataset.utility = 'timeline'; timeline.setAttribute('aria-label', 'Timeline'); timeline.innerHTML = '<div class="utility-panel-heading"><strong>Timeline</strong><div><button type="button" class="quiet utility-dock-toggle" aria-label="Float timeline">↗</button><button type="button" class="quiet utility-close" aria-label="Close timeline">×</button></div></div><div id="timeline-content" class="timeline-content"></div>'; timeline.querySelector('.utility-close').addEventListener('click', () => toggleUtilityPanel('timeline-panel', false)); editor.insertBefore(timeline, navigator); renderTimeline();
  const piano = document.createElement('section'); piano.id = 'piano-panel'; piano.className = 'piano-panel utility-dock hidden'; piano.dataset.utility = 'piano'; piano.setAttribute('aria-label', 'Piano keyboard'); piano.innerHTML = '<div class="utility-panel-heading"><strong>Piano</strong><div><button type="button" class="quiet utility-dock-toggle" aria-label="Float piano">↗</button><button type="button" class="quiet utility-close" aria-label="Close piano">×</button></div></div><div class="piano-keys"></div>'; piano.querySelector('.utility-close').addEventListener('click', () => toggleUtilityPanel('piano-panel', false)); ['C','D','E','F','G','A','B'].forEach((step) => { const key = document.createElement('button'); key.type = 'button'; key.className = 'piano-key'; key.textContent = step; key.addEventListener('click', () => { selectTool('note'); enterPitchAtCursor(step); }); piano.querySelector('.piano-keys').append(key); }); editor.insertBefore(piano, navigator);
  [navigator, timeline, piano].forEach((panel) => panel.querySelector('.utility-dock-toggle')?.addEventListener('click', () => { const floating = panel.classList.toggle('floating'); const toggle = panel.querySelector('.utility-dock-toggle'); toggle.textContent = floating ? '↘' : '↗'; toggle.setAttribute('aria-label', `${floating ? 'Dock' : 'Float'} ${panel.dataset.utility}`); persistWorkspaceFromDom(); }));

  const rail = document.querySelector('.left-rail'); const footer = rail?.querySelector('.rail-footer'); const rightPanel = document.querySelector('.right-panel');
  if (rail && footer) {
    const legacyHome = document.createElement('div'); legacyHome.id = 'score-home-data'; legacyHome.className = 'command-sources';
    [...rail.children].filter((child) => child !== footer).forEach((child) => legacyHome.append(child));
    rail.append(legacyHome);
    const palettesPanel = document.createElement('div'); palettesPanel.className = 'sidebar-panel sidebar-palettes'; palettesPanel.id = 'sidebar-palettes';
    palettesPanel.innerHTML = '<div class="sidebar-panel-heading"><strong>Palettes</strong><button id="palette-search-button" aria-label="Search palettes">⌕</button></div><input id="palette-search" class="palette-search hidden" type="search" placeholder="Search palettes" aria-label="Search palettes" />';
    window.AcordeMuseScoreWorkspace.PALETTE_GROUPS.forEach((group) => { const section = document.createElement('details'); section.className = 'palette-section'; section.open = ['accidentals', 'articulations', 'dynamics'].includes(group.id); const heading = document.createElement('summary'); heading.dataset.sourceLabel = group.label; heading.textContent = group.label; section.append(heading); group.items.forEach((item) => { const button = document.createElement('button'); button.className = 'palette-item'; button.dataset.sourceLabel = item.label; button.textContent = item.label; button.dataset.search = ['en', 'ja', 'zh'].flatMap((locale) => [window.AcordeMuseScoreWorkspace.paletteLabel(group.label, locale), window.AcordeMuseScoreWorkspace.paletteLabel(item.label, locale)]).join(' ').toLowerCase(); button.addEventListener('click', () => activatePaletteItem(item)); section.append(button); }); palettesPanel.append(section); });
    const search = palettesPanel.querySelector('#palette-search'); palettesPanel.querySelector('#palette-search-button').addEventListener('click', () => { search.classList.toggle('hidden'); if (!search.classList.contains('hidden')) search.focus(); }); search.addEventListener('input', () => { const query = search.value.trim().toLowerCase(); palettesPanel.querySelectorAll('.palette-item').forEach((item) => { item.hidden = Boolean(query) && !item.dataset.search.includes(query); }); palettesPanel.querySelectorAll('.palette-section').forEach((section) => { section.hidden = ![...section.querySelectorAll('.palette-item')].some((item) => !item.hidden); if (query && !section.hidden) section.open = true; }); });
    const instrumentsPanel = document.createElement('div'); instrumentsPanel.className = 'sidebar-panel sidebar-instruments hidden'; instrumentsPanel.id = 'sidebar-instruments'; instrumentsPanel.innerHTML = '<div class="sidebar-panel-heading"><strong>Instruments</strong></div><p class="sidebar-help">Manage parts, staves, instruments, and MIDI input.</p><div id="instrument-controls" class="instrument-controls"></div>';
    ['part-select', 'staff-select', 'add-part-button', 'delete-part-button', 'add-staff-button', 'delete-staff-button', 'rename-part-button', 'export-part-button', 'export-part-midi-button', 'part-group-button', 'midi-input-select', 'midi-input-button', 'midi-input-status'].forEach((id) => { const control = $(id); if (control) instrumentsPanel.querySelector('#instrument-controls').append(control); });
    const propertiesPanel = $('properties-panel'); installSelectionAwareProperties(propertiesPanel); propertiesPanel.remove();
    const scoreControls = propertiesPanel.querySelector('#property-score-controls'); ['time-select', 'key-select', 'add-measure-button', 'delete-measure-button'].forEach((id) => { const control = $(id); if (control) scoreControls.append(control); });
    const tabs = document.createElement('div'); tabs.className = 'sidebar-tabs'; tabs.setAttribute('role', 'tablist');
    const panels = { palettes: palettesPanel, instruments: instrumentsPanel, properties: propertiesPanel };
    const activate = (name) => { const resolved = panels[name] ? name : 'palettes'; Object.entries(panels).forEach(([id, panel]) => panel.classList.toggle('hidden', id !== resolved)); [...tabs.children].forEach((button) => { const active = button.dataset.sidebar === resolved; button.classList.toggle('active', active); button.setAttribute('aria-selected', String(active)); button.tabIndex = active ? 0 : -1; }); if (resolved === 'properties') refreshSelectionProperties(); syncApplicationMenuState(); };
    ['Palettes', 'Instruments', 'Properties'].forEach((name, index) => { const button = document.createElement('button'); button.textContent = name; button.dataset.sidebar = name.toLowerCase(); button.id = `sidebar-${button.dataset.sidebar}-tab`; button.setAttribute('role', 'tab'); button.setAttribute('aria-controls', panels[button.dataset.sidebar].id); button.addEventListener('click', () => activate(button.dataset.sidebar)); button.addEventListener('keydown', (event) => { if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return; event.preventDefault(); const target = event.key === 'Home' ? 0 : event.key === 'End' ? tabs.children.length - 1 : (index + (event.key === 'ArrowRight' ? 1 : -1) + tabs.children.length) % tabs.children.length; tabs.children[target].focus(); tabs.children[target].click(); }); tabs.append(button); panels[button.dataset.sidebar].setAttribute('role', 'tabpanel'); panels[button.dataset.sidebar].setAttribute('aria-labelledby', button.id); });
    rail.prepend(tabs, palettesPanel, instrumentsPanel, propertiesPanel); activate('palettes'); window.activateComposerSidebar = activate;
  }
  rightPanel?.querySelector('[data-panel="properties"]')?.remove();
  rightPanel?.setAttribute('aria-label', 'Acorde tools panel');
  if (rightPanel && !$('acorde-panel-close')) { const close = document.createElement('button'); close.id = 'acorde-panel-close'; close.type = 'button'; close.className = 'panel-close'; close.textContent = '×'; close.setAttribute('aria-label', 'Close Acorde tools'); close.addEventListener('click', () => { rightPanel.classList.add('hidden'); syncApplicationMenuState(); }); rightPanel.querySelector('.panel-tabs')?.append(close); }
  document.querySelector('.advanced-tools')?.remove();
  const groupedControls = scoreMeta.querySelector('.meta-groups'); if (groupedControls) commandSources.append(groupedControls);
  const settingsButton = $('settings-button'); if (settingsButton) commandSources.append(settingsButton);
  const mixer = $('mixer-settings'); if (mixer) { mixer.classList.add('mixer-dock'); document.querySelector('.workspace')?.append(mixer); const form = $('mixer-form'); const heading = form?.querySelector('h2'); if (heading && !$('mixer-dock-toggle')) { const header = document.createElement('div'); header.className = 'mixer-dock-heading'; heading.before(header); header.append(heading); const toggle = document.createElement('button'); toggle.type = 'button'; toggle.id = 'mixer-dock-toggle'; toggle.className = 'quiet'; toggle.textContent = '↗'; toggle.setAttribute('aria-label', 'Float mixer'); toggle.addEventListener('click', () => { mixer.classList.toggle('floating'); toggle.textContent = mixer.classList.contains('floating') ? '↘' : '↗'; toggle.setAttribute('aria-label', mixer.classList.contains('floating') ? 'Dock mixer' : 'Float mixer'); persistWorkspaceFromDom(); }); header.append(toggle); } }
  const toolbarConfig = document.createElement('dialog'); toolbarConfig.id = 'toolbar-config-dialog'; toolbarConfig.innerHTML = '<form method="dialog" class="shortcuts-form"><h2>Customize note input toolbar</h2><p class="muted">Show only the controls you use. Music commands and shortcuts stay available.</p><div id="toolbar-config-list" class="toolbar-config-list"></div><div class="dialog-actions"><button value="cancel" class="primary">Done</button></div></form>'; (window.AcordeWorkspaceState?.TOOLBAR_ITEMS || []).forEach((name) => { const label = document.createElement('label'); label.className = 'check-row'; label.innerHTML = `<input type="checkbox" value="${name}" checked /> ${name.replace('-', ' ')}`; label.querySelector('input').addEventListener('change', () => { const next = Object.fromEntries([...toolbarConfig.querySelectorAll('input')].map((input) => [input.value, input.checked])); applyToolbarVisibility(next); persistWorkspaceFromDom(); }); toolbarConfig.querySelector('#toolbar-config-list').append(label); }); document.body.append(toolbarConfig); relabelNoteInputToolbar();
  const masterPalette = document.createElement('dialog'); masterPalette.id = 'master-palette-dialog'; masterPalette.innerHTML = '<form method="dialog" class="shortcuts-form"><h2>Master Palette</h2><input id="master-palette-search" type="search" placeholder="Search notation elements" /><div id="master-palette-items" class="master-palette-items"></div><div class="dialog-actions"><button value="cancel" class="primary">Close</button></div></form>'; window.AcordeMuseScoreWorkspace.PALETTE_GROUPS.flatMap((group) => group.items).forEach((item) => { const button = document.createElement('button'); button.type = 'button'; button.className = 'palette-item'; button.textContent = item.label; button.dataset.search = item.label.toLowerCase(); button.addEventListener('click', () => { activatePaletteItem(item); masterPalette.close(); }); masterPalette.querySelector('#master-palette-items').append(button); }); masterPalette.querySelector('#master-palette-search').addEventListener('input', (event) => { const query = event.target.value.trim().toLowerCase(); masterPalette.querySelectorAll('.palette-item').forEach((item) => { item.hidden = Boolean(query) && !item.dataset.search.includes(query); }); }); document.body.append(masterPalette);
  const preferencesForm = $('preferences-form'); if (preferencesForm && !$('theme-select')) { const label = document.createElement('label'); label.id = 'theme-label'; label.innerHTML = 'Theme<select id="theme-select"><option value="light">Light</option><option value="dark">Dark</option><option value="high-contrast">High contrast</option></select>'; preferencesForm.querySelector('.dialog-actions').before(label); label.querySelector('select').addEventListener('change', (event) => { applyComposerTheme(event.target.value); persistWorkspaceFromDom(); }); }
  refreshWorkspaceLanguage();
}
installMuseScoreWorkspaceLayout();
installFocusCycle();
function captureWorkspaceState() {
  const leftRail = document.querySelector('.left-rail');
  const rightPanel = document.querySelector('.right-panel');
  const activeSidebar = document.querySelector('.sidebar-tabs [aria-selected="true"]')?.dataset.sidebar || 'palettes';
  const activeRightPanel = document.querySelector('.right-panel .panel-tab.active')?.dataset.panel || 'ai';
  return window.AcordeWorkspaceState.normalize({
    version: window.AcordeWorkspaceState.VERSION,
    leftRailVisible: !leftRail?.classList.contains('hidden'),
    rightPanelVisible: !rightPanel?.classList.contains('hidden'),
    palettesVisible: !leftRail?.classList.contains('hidden') && activeSidebar === 'palettes',
    propertiesVisible: !leftRail?.classList.contains('hidden') && activeSidebar === 'properties',
    mixerVisible: mixerIsVisible(),
    historyVisible: Boolean($('history-dialog')?.open),
    playbackControlsVisible: !document.querySelector('.musescore-playback')?.classList.contains('hidden'),
    noteInputVisible: !document.querySelector('.editor-toolbar')?.classList.contains('hidden'),
    statusBarVisible: !document.querySelector('.transport')?.classList.contains('hidden'),
    navigatorVisible: !$('navigator-panel')?.classList.contains('hidden'),
    timelineVisible: !$('timeline-panel')?.classList.contains('hidden'),
    pianoVisible: !$('piano-panel')?.classList.contains('hidden'),
    activeSidebar,
    activeRightPanel,
    activeMode: document.documentElement.dataset.composerMode || 'score',
    activeWorkspace: $('workspace-select')?.value || 'default',
    mixerDock: $('mixer-settings')?.classList.contains('floating') ? 'floating' : 'right',
    utilityDock: Object.fromEntries(['navigator', 'timeline', 'piano'].map((name) => [name, $(`${name}-panel`)?.classList.contains('floating') ? 'floating' : 'bottom'])),
    theme: document.documentElement.dataset.theme || 'light',
    toolbar: Object.fromEntries((window.AcordeWorkspaceState?.TOOLBAR_ITEMS || []).map((name) => [name, (window.AcordeMuseScoreShell?.TOOLBAR_TARGETS?.[name] || []).some((id) => !$(id)?.classList.contains('toolbar-item-hidden'))])),
  });
}
function applyWorkspaceState(value) {
  const state = window.AcordeWorkspaceState.normalize(value);
  window.activateComposerSidebar?.(state.activeSidebar);
  document.querySelector('.left-rail')?.classList.toggle('hidden', !state.leftRailVisible);
  document.querySelector(`.right-panel .panel-tab[data-panel="${state.activeRightPanel}"]`)?.click();
  document.querySelector('.right-panel')?.classList.toggle('hidden', !state.rightPanelVisible);
  document.querySelector('.musescore-playback')?.classList.toggle('hidden', !state.playbackControlsVisible);
  document.querySelector('.editor-toolbar')?.classList.toggle('hidden', !state.noteInputVisible);
  document.querySelector('.transport')?.classList.toggle('hidden', !state.statusBarVisible);
  $('navigator-panel')?.classList.toggle('hidden', !state.navigatorVisible);
  $('timeline-panel')?.classList.toggle('hidden', !state.timelineVisible);
  $('piano-panel')?.classList.toggle('hidden', !state.pianoVisible);
  if (state.timelineVisible) renderTimeline();
  setApplicationMode(state.activeMode);
  if ($('workspace-select')) $('workspace-select').value = state.activeWorkspace;
  $('mixer-settings')?.classList.toggle('floating', state.mixerDock === 'floating');
  if ($('mixer-dock-toggle')) $('mixer-dock-toggle').textContent = state.mixerDock === 'floating' ? '↘' : '↗';
  Object.entries(state.utilityDock).forEach(([name, dock]) => { const panel = $(`${name}-panel`); if (!panel) return; panel.classList.toggle('floating', dock === 'floating'); const toggle = panel.querySelector('.utility-dock-toggle'); if (toggle) { toggle.textContent = dock === 'floating' ? '↘' : '↗'; toggle.setAttribute('aria-label', `${dock === 'floating' ? 'Dock' : 'Float'} ${name}`); } });
  applyComposerTheme(state.theme);
  applyToolbarVisibility(state.toolbar);
  openMixer(state.mixerVisible);
  const historyDialog = $('history-dialog');
  if (state.historyVisible && !historyDialog.open) { renderHistory(); historyDialog.show(); }
  if (!state.historyVisible && historyDialog.open) historyDialog.close();
  return state;
}
function persistWorkspaceFromDom() {
  if (!workspacePersistenceReady || !window.AcordeWorkspaceState) return;
  try { window.AcordeWorkspaceState.save(browserStorage(), WORKSPACE_KEY, captureWorkspaceState()); } catch {}
}
function restoreWorkspaceState() {
  let state = window.AcordeWorkspaceState.DEFAULT;
  try { state = window.AcordeWorkspaceState.load(browserStorage(), WORKSPACE_KEY); } catch {}
  workspacePersistenceReady = false;
  applyWorkspaceState(state);
  workspacePersistenceReady = true;
  syncApplicationMenuState();
}
function resetWorkspaceState() {
  workspacePersistenceReady = false;
  let state = window.AcordeWorkspaceState.DEFAULT;
  try { state = window.AcordeWorkspaceState.reset(browserStorage(), WORKSPACE_KEY); } catch {}
  applyWorkspaceState(state);
  workspacePersistenceReady = true;
  syncApplicationMenuState();
}
restoreWorkspaceState();
function installAdaptiveViewportRendering() {
  const paper = document.querySelector('.score-paper');
  if (!paper || typeof ResizeObserver !== 'function') return;
  const observer = new ResizeObserver(() => {
    const nextWidth = currentRenderOptions().width;
    if (!currentScore || nextWidth === viewportRenderWidth) return;
    viewportRenderWidth = nextWidth;
    clearTimeout(viewportRenderTimer);
    viewportRenderTimer = setTimeout(async () => {
      try { await renderAndUpdateCurrentScore(); } catch (error) { console.error(`adaptive score render failed: ${userFacingError(error)}`); }
    }, 120);
  });
  observer.observe(paper);
}
installAdaptiveViewportRendering();
function installQuickStartGuide() { const guide = $('first-use-guide'); const dismiss = $('dismiss-guide'); if (!guide || !dismiss) return; if (storedValue('acorde-composer.quick-start-dismissed') === '1') guide.classList.add('hidden'); dismiss.addEventListener('click', () => { guide.classList.add('hidden'); storeValue('acorde-composer.quick-start-dismissed', '1'); }); }
installQuickStartGuide();
function updateSoundfontIndicator(label) { let indicator = $('soundfont-indicator'); if (!indicator) { indicator = document.createElement('span'); indicator.id = 'soundfont-indicator'; indicator.className = 'soundfont-indicator'; indicator.setAttribute('role', 'status'); indicator.setAttribute('aria-live', 'polite'); document.querySelector('.transport')?.append(indicator); } indicator.textContent = `SoundFont: ${label}`; indicator.setAttribute('aria-label', `SoundFont status: ${label}`); indicator.className = `soundfont-indicator ${label.startsWith('active') ? 'active' : 'fallback'}`; }
updateSoundfontIndicator(mixerState.soundfont.path ? 'configured' : 'fallback'); updateEngineIndicator('checking'); window.acorde.inspectEngine?.().then(() => updateEngineIndicator('ready'), () => updateEngineIndicator('unavailable'));
function installUiSemantics() {
  document.querySelector('.editor-toolbar')?.setAttribute('role', 'toolbar');
  document.querySelector('.editor-toolbar')?.setAttribute('aria-label', 'Editing tools');
  document.querySelector('.transport')?.setAttribute('role', 'group');
  document.querySelector('.transport')?.setAttribute('aria-label', 'Playback controls');
  const labels = { 'undo-button': 'Undo', 'redo-button': 'Redo', 'play-button': 'Play score', 'loop-button': 'Loop playback' };
  Object.entries(labels).forEach(([id, label]) => { const element = $(id); if (element) { element.setAttribute('aria-label', label); element.title = label; } });
  relabelPlaybackToolbar();
  const engine = document.querySelector('.engine-badge');
  if (engine) engine.title = engine.querySelector('small')?.textContent || 'acorde engine status';
  const soundfont = $('soundfont-indicator');
  if (soundfont) soundfont.title = soundfont.textContent || 'SoundFont status';
  if (!document.getElementById('ui-focus-style')) { const style = document.createElement('style'); style.id = 'ui-focus-style'; style.textContent = ':where(button, select, textarea, input):focus-visible { outline: 3px solid #6557d8; outline-offset: 2px; }'; document.head.append(style); }
}
installUiSemantics();
async function enterPitchAtCursor(step) {
  if (!currentScore || !selectedAddress || (toolMode !== 'note' && toolMode !== 'rest')) return;
  const { part, staff, measure, voice, note } = selectedAddress;
  const items = currentScore.parts?.[part]?.staves?.[staff]?.measures?.[measure]?.voices?.[voice];
  if (!Array.isArray(items)) return;
  const selected = items[note]; const selectedPitch = selected?.pitches?.[0]; const isRest = step === null;
  const pitch = isRest ? null : { step, octave: Number(selectedPitch?.octave ?? 4), alter: 0 };
  try { await applyCommand({ type: 'add_note', part_index: part, staff_index: staff, measure_index: measure, voice, position: Math.min(items.length, note + 1), pitch, duration: engineDuration($('duration-select').value), dot_count: $('dot-toggle').checked ? 1 : 0, is_rest: isRest }, isRest ? 'EnterRest' : `Enter${step}`); } catch (error) { uiAlert(`Note input failed: ${userFacingError(error)}`); }
}
async function moveSelectedCrossStaff(direction) {
  if (!currentScore || !selectedAddress) return;
  const { part, staff, measure, voice, note } = selectedAddress; const staffCount = currentScore.parts?.[part]?.staves?.length || 0; const target = staff + direction;
  if (target < 0 || target >= staffCount) return;
  try { await applyCommand({ type: 'set_cross_staff', part_index: part, staff_index: staff, measure_index: measure, voice, note_index: note, placement: { target_staff: target, target_voice: null } }, direction < 0 ? 'CrossStaffUp' : 'CrossStaffDown'); } catch (error) { uiAlert(`Cross-staff could not be changed: ${userFacingError(error)}`); }
}
async function dispatchApplicationMenuCommand(command) {
  const definition = window.AcordeCommandRegistry?.resolveCommand(command);
  if (!definition) return;
  const target = definition.buttonTarget && $(definition.buttonTarget);
  if (target) { target.click(); return; }
  const revealMetaGroup = (name) => { const group = document.querySelector(`.meta-group-${name}`); if (!group) return; group.open = true; group.scrollIntoView({ block: 'nearest' }); group.querySelector('summary')?.focus(); };
  const showSidebar = (name) => { const rail = document.querySelector('.left-rail'); rail?.classList.remove('hidden'); window.activateComposerSidebar?.(name); syncApplicationMenuState(); };
  const toggleSidebar = (name) => { const rail = document.querySelector('.left-rail'); if (!rail) return; const visible = !rail.classList.contains('hidden') && document.querySelector(`.sidebar-tabs [data-sidebar="${name}"]`)?.getAttribute('aria-selected') === 'true'; if (visible) rail.classList.add('hidden'); else showSidebar(name); syncApplicationMenuState(); };
  const showRightPanel = (name) => { const panel = document.querySelector('.right-panel'); panel?.classList.remove('hidden'); document.querySelector(`.panel-tab[data-panel="${name}"]`)?.click(); };
  const rendererCommandHandlers = {
    'close-window': async () => { if (!dirty || await uiConfirm('Close this score and discard unsaved changes?')) await window.acorde.closeWindow?.(); },
    'show-parts': () => showSidebar('instruments'), 'save-as': () => saveCurrentDocument(true),
    cut: async () => { await copySelected(); await deleteSelected(); }, copy: () => copySelected(), paste: () => pasteNote(), delete: () => deleteSelected(),
    'select-all': () => selectAllMeasures(), 'select-section': () => selectCurrentSection(), 'find-go-to': () => findOrGoToMeasure(), 'clear-recent': () => window.acorde.clearRecentFiles?.(),
    'recent-score': () => openRecentScoreAt(definition.recentIndex), 'open-export': () => openExportDialog(), 'save-copy': () => saveDocumentCopy(),
    tuplet: () => applyTupletValue(TUPLET_MENU_PRESETS[definition.tuplet]), 'staff-text': () => openTextStyleEditor('Generic'),
    dynamics: () => { const details = $('dynamic-select')?.closest('details'); if (details) details.open = true; $('dynamic-select')?.focus(); }, 'technique-text': () => openTextStyleEditor('Technique'),
    hairpin: () => { $('hairpin-kind').value = command === 'add:crescendo' ? 'Crescendo' : 'Decrescendo'; $('hairpin-tool').click(); },
    ottava: () => { $('ottava-kind').value = command === 'add:ottava-alta' ? 'Va8' : 'Vb8'; $('ottava-button').click(); }, transpose: () => openTransposeDialog(),
    'toggle-palettes': () => toggleSidebar('palettes'), 'toggle-instruments': () => toggleSidebar('instruments'),
    'show-layout': () => openLayoutDensity(),
    'toggle-properties': () => toggleSidebar('properties'),
    'palette-search': () => { showSidebar('palettes'); $('palette-search')?.classList.remove('hidden'); $('palette-search')?.focus(); },
    'master-palette': () => { const dialog = $('master-palette-dialog'); if (dialog && !dialog.open) dialog.showModal(); $('master-palette-search')?.focus(); },
    'toggle-navigator': () => { const panel = $('navigator-panel'); panel?.classList.toggle('hidden'); if (panel && !panel.classList.contains('hidden')) renderNavigator(); syncApplicationMenuState(); },
    'toggle-timeline': () => toggleUtilityPanel('timeline-panel'),
    'toggle-piano': () => toggleUtilityPanel('piano-panel'),
    'toggle-note-input-toolbar': () => { document.querySelector('.editor-toolbar')?.classList.toggle('hidden'); syncApplicationMenuState(); },
    'toggle-playback-toolbar': () => { document.querySelector('.musescore-playback')?.classList.toggle('hidden'); syncApplicationMenuState(); },
    'toggle-status-bar': () => { document.querySelector('.transport')?.classList.toggle('hidden'); syncApplicationMenuState(); },
    'restore-workspace': () => applyWorkspaceState(window.AcordeWorkspaceState.preset('default')), 'workspace-preset': () => applyWorkspaceState(window.AcordeWorkspaceState.preset(definition.workspace)), 'customize-toolbar': () => $('toolbar-config-dialog')?.showModal(), 'reset-layout': () => resetWorkspaceState(), 'page-settings': () => openPageSettings(), 'layout-density': () => openLayoutDensity(),
    'show-ai': () => showRightPanel('ai'), 'show-omr': () => showRightPanel('omr'), 'select-tool': () => { contextTarget = null; selectTool('select'); }, 'toggle-note-input': () => selectTool(toolMode === 'note' ? 'select' : 'note'),
    'set-duration': () => { $('duration-select').value = definition.duration; $('duration-select').dispatchEvent(new Event('change', { bubbles: true })); },
    'toggle-dot': () => { $('dot-toggle').checked = !$('dot-toggle').checked; $('dot-toggle').dispatchEvent(new Event('change', { bubbles: true })); },
    'step-duration': () => { const values = ['sixtyfourth', 'thirtysecond', 'sixteenth', 'eighth', 'quarter', 'half', 'whole']; const current = Math.max(0, values.indexOf($('duration-select').value)); const next = Math.max(0, Math.min(values.length - 1, current + definition.direction)); $('duration-select').value = values[next]; $('duration-select').dispatchEvent(new Event('change', { bubbles: true })); },
    'set-accidental': () => { $('accidental-select').value = definition.accidental; $('accidental-select').dispatchEvent(new Event('change', { bubbles: true })); },
    'voice-direct': () => setActiveVoice(definition.voice, true), 'enter-pitch': () => enterPitchAtCursor(definition.pitch), 'cross-staff-step': () => moveSelectedCrossStaff(definition.direction),
    'voice-step': () => stepActiveVoice(command === 'voice:next' ? 1 : -1), 'insert-measures': () => insertMeasuresBeforeSelection(definition.count), 'append-measures': () => appendMeasures(), 'system-breaks': () => editSystemBreaks(), 'exchange-voices': () => exchangeSelectedVoices(definition.voices), 'split-measure': () => splitMeasureAtSelection(), 'join-measures': () => joinSelectedMeasures(), 'remove-range': () => removeSelectedRange(), 'respell': () => runScoreTool({ type: 'respell_score_to_key' }, 'RespellPitches'), 'remove-trailing-measures': () => runScoreTool({ type: 'remove_trailing_empty_measures' }, 'RemoveTrailingEmptyMeasures'), 'flip-direction': () => flipSelectedStem(),
  };
  return rendererCommandHandlers[definition.handler]?.();
}
window.acorde.onMenuCommand?.(dispatchApplicationMenuCommand);
const refreshSoundfontStatusBase = refreshSoundfontStatus;
refreshSoundfontStatus = async () => { await refreshSoundfontStatusBase(); updateSoundfontIndicator(mixerState.soundfont.presetCount ? `active · ${mixerState.soundfont.presetCount} presets` : mixerState.soundfont.path ? 'configured' : 'fallback'); };
function buildNoteInputButtons() {
  const model = window.AcordeNoteInputToolbar;
  const groups = { duration: [], accidentals: [], articulations: [], rhythm: [] };
  if (!model) return groups;
  const make = (definition, html, onClick, extraClass = '') => { const button = document.createElement('button'); button.type = 'button'; button.id = definition.id; button.className = `tool ni-button ${extraClass}`.trim(); button.innerHTML = html; button.dataset.sourceLabel = definition.label; button.addEventListener('click', onClick); return button; };
  const cluster = (id, label, children) => { const element = document.createElement('div'); element.id = id; element.className = 'ni-cluster'; element.setAttribute('role', 'group'); element.dataset.sourceLabel = label; element.append(...children); return element; };
  const durations = model.DURATIONS.map((definition) => { const button = make(definition, model.durationIcon(definition), () => dispatchApplicationMenuCommand(definition.command), 'duration-button'); button.dataset.duration = definition.value; return button; });
  groups.duration.push(cluster('duration-buttons', 'Durations', durations), make(model.DOT, model.icon('dot'), () => dispatchApplicationMenuCommand(model.DOT.command), 'dot-button'));
  groups.rhythm.push(make(model.TUPLET, model.icon('triplet'), () => { const source = $('tuplet-select'); if (!selectedAddress) { if (source) source.value = source.value === model.TUPLET.value ? '' : model.TUPLET.value; syncNoteInputToolbar(); return; } if (source?.value === model.TUPLET.value) applyTupletValue('clear'); else dispatchApplicationMenuCommand(model.TUPLET.command); }));
  const accidentals = model.ACCIDENTALS.map((definition) => make(definition, model.icon(definition.icon), () => dispatchApplicationMenuCommand(definition.command), 'accidental-button'));
  const articulations = model.ARTICULATIONS.map((definition) => make(definition, model.icon(definition.icon), () => { const select = $('articulation-select'); if (!select) return; select.value = definition.value; select.dispatchEvent(new Event('change', { bubbles: true })); }, 'articulation-button'));
  groups.accidentals.push(cluster('accidental-buttons', 'Accidentals', accidentals)); groups.articulations.push(cluster('articulation-buttons', 'Articulations', articulations));
  groups.rhythm.push(make(model.FLIP, model.icon('flip'), () => dispatchApplicationMenuCommand(model.FLIP.command)));
  ['duration-select', 'dot-toggle', 'tuplet-select'].forEach((id) => $(id)?.addEventListener('change', syncNoteInputToolbar));
  return groups;
}
function relabelNoteInputToolbar() {
  const model = window.AcordeNoteInputToolbar; if (!model) return;
  const registry = window.AcordeCommandRegistry;
  const mac = /Mac/i.test(navigator.platform || '');
  const binding = (definition) => (definition.command && registry?.shortcutsForCommand(definition.command, shortcutOverrides)?.[0]) || null;
  const apply = (button, definition, name) => {
    const shortcut = binding(definition);
    button.title = model.tooltip({ label: name }, 'en', mac, shortcut ? registry.shortcutLabel(shortcut, mac ? 'darwin' : 'default') : '');
    const aria = model.ariaKeyShortcut(shortcut, mac);
    if (aria) button.setAttribute('aria-keyshortcuts', aria); else button.removeAttribute('aria-keyshortcuts');
  };
  [...model.DURATIONS, model.DOT, ...model.ACCIDENTALS, model.TUPLET, model.FLIP, ...model.ARTICULATIONS].forEach((definition) => {
    const button = $(definition.id); if (!button) return;
    const name = model.label(definition.label, language);
    button.setAttribute('aria-label', name); apply(button, definition, name);
  });
  document.querySelectorAll('.ni-cluster').forEach((element) => element.setAttribute('aria-label', model.label(element.dataset.sourceLabel, language)));
  const copy = LANGUAGE_COPY[language] || LANGUAGE_COPY.en;
  model.TOOLS.forEach((definition) => {
    const button = $(definition.id); if (!button) return;
    const name = copy[definition.copyKey] || LANGUAGE_COPY.en[definition.copyKey] || definition.copyKey;
    const hiddenName = document.createElement('span'); hiddenName.className = 'visually-hidden'; hiddenName.textContent = name;
    button.innerHTML = model.icon(definition.icon); button.append(hiddenName);
    button.classList.add('ni-button', 'ni-tool'); apply(button, definition, name);
  });
  document.querySelectorAll('#toolbar-config-list input').forEach((input) => { const text = input.nextSibling; if (text?.nodeType === Node.TEXT_NODE) text.textContent = ` ${model.label(model.TOOLBAR_LABELS[input.value] || input.value, language)}`; });
}
function syncNoteInputToolbar() {
  const model = window.AcordeNoteInputToolbar; if (!model) return;
  const state = model.pressedState({ duration: $('duration-select')?.value, dotted: $('dot-toggle')?.checked, tuplet: $('tuplet-select')?.value });
  const press = (element, on) => { if (!element) return; element.classList.toggle('active', on); element.setAttribute('aria-pressed', String(on)); };
  document.querySelectorAll('.duration-button').forEach((button) => press(button, button.dataset.duration === state.duration));
  press($('dot-button'), state.dot);
  press($('tuplet-button'), state.triplet);
}
async function flipSelectedStem() {
  const model = window.AcordeNoteInputToolbar; const workspace = window.AcordeMuseScoreWorkspace;
  if (!model || !workspace || !currentScore || !selectedAddress) return;
  const snapshot = workspace.selectionSnapshot(currentScore, selectedAddress);
  if (!snapshot?.selected || snapshot.kind !== 'note') return;
  const { part, staff, measure, voice, note } = selectedAddress;
  const stem = document.querySelector(`#score [data-acorde-kind="note"][data-note-addr="${part}:${staff}:${measure}:${voice}:${note}"] .acorde-stem`);
  const renderedUp = stem ? Number(stem.getAttribute('y2')) < Number(stem.getAttribute('y1')) : null;
  await applySelectionProperty('stem', model.nextStemDirection({ renderedUp, stem: snapshot.stem }));
}
function playbackIsRunning() { return Boolean($('play-button')?.classList.contains('playing')); }
function currentPlaybackElapsed() { return playbackIsRunning() && audioContext && playbackStartedAt !== null ? Math.max(0, audioContext.currentTime - playbackStartedAt) + playbackOffset : 0; }
function installPlaybackToolbar(playback) {
  const model = window.AcordePlaybackToolbar;
  const control = (id) => { let element = $(id); if (!element) { element = document.createElement('button'); element.id = id; element.type = 'button'; } element.classList.add('pb-button'); return element; };
  const rewind = control('rewind-button'); rewind.addEventListener('click', rewindPlayback);
  const play = control('play-button'); const loop = control('loop-button');
  loop.addEventListener('click', () => loop.setAttribute('aria-pressed', String(Boolean(loopEnabled))));
  const metronome = control('metronome-button'); metronome.addEventListener('click', toggleMetronomeFromToolbar);
  const settings = control('playback-settings-button'); settings.setAttribute('aria-haspopup', 'dialog'); settings.setAttribute('aria-expanded', 'false'); settings.setAttribute('aria-controls', 'playback-settings-popover');
  if (model) { rewind.innerHTML = model.icon('rewind'); loop.innerHTML = model.icon('loop'); metronome.innerHTML = model.icon('metronome'); settings.innerHTML = model.icon('settings'); }
  loop.setAttribute('aria-pressed', String(Boolean(loopEnabled)));
  const popover = document.createElement('div'); popover.id = 'playback-settings-popover'; popover.className = 'playback-popover hidden'; popover.setAttribute('role', 'dialog');
  const heading = (key) => { const element = document.createElement('p'); element.className = 'playback-popover-heading'; element.dataset.label = key; return element; };
  const rangeRow = document.createElement('div'); rangeRow.className = 'playback-popover-row';
  const selectionButton = $('selection-play-button'); if (selectionButton) { selectionButton.className = 'quiet playback-selection-button'; rangeRow.append(selectionButton); }
  const seekRow = document.createElement('div'); seekRow.className = 'playback-popover-row playback-seek-row';
  ['transport-track', 'timecode'].forEach((id) => { const element = $(id); if (element) seekRow.append(element); });
  popover.append(heading('Playback range'), rangeRow, heading('Seek'), seekRow);
  document.body.append(popover);
  const closePopover = () => { popover.classList.add('hidden'); settings.setAttribute('aria-expanded', 'false'); };
  settings.addEventListener('click', () => {
    const opening = popover.classList.contains('hidden');
    if (!opening) { closePopover(); return; }
    const bounds = settings.getBoundingClientRect();
    popover.style.top = `${Math.round(bounds.bottom + 6)}px`; popover.style.right = `${Math.max(8, Math.round(window.innerWidth - bounds.right))}px`;
    popover.classList.remove('hidden'); settings.setAttribute('aria-expanded', 'true'); (popover.querySelector('button:not(:disabled)') || popover).focus?.();
  });
  document.addEventListener('pointerdown', (event) => { if (!popover.classList.contains('hidden') && !popover.contains(event.target) && !settings.contains(event.target)) closePopover(); });
  popover.addEventListener('keydown', (event) => { if (event.key === 'Escape') { event.stopPropagation(); closePopover(); settings.focus(); } });
  popover.tabIndex = -1;
  const counters = document.createElement('div'); counters.className = 'playback-counters'; counters.setAttribute('role', 'group');
  const time = document.createElement('span'); time.id = 'playback-time'; const measureBeat = document.createElement('span'); measureBeat.id = 'playback-measure-beat';
  counters.append(time, measureBeat);
  const speed = $('bpm-select'); if (speed) speed.classList.add('playback-speed');
  playback.append(rewind, play, loop, metronome, settings, counters, ...(speed ? [speed] : []));
  // The toolbar is still detached here, so initialize through element references; later
  // relabel/sync calls (language refresh, playback state changes) look elements up by id.
  if (model) { play.innerHTML = model.icon('play'); time.textContent = model.formatTime(0); measureBeat.textContent = model.formatMeasureBeat(null); }
  play.setAttribute('aria-pressed', 'false');
  const metronomeOn = Boolean(mixerState?.metronome); metronome.classList.toggle('active', metronomeOn); metronome.setAttribute('aria-pressed', String(metronomeOn));
}
function relabelPlaybackToolbar() {
  const model = window.AcordePlaybackToolbar; if (!model) return;
  const text = (key) => model.label(key, language);
  model.CONTROLS.forEach((definition) => { const element = $(definition.id); if (!element || definition.id === 'play-button') return; element.title = text(definition.label); element.setAttribute('aria-label', text(definition.label)); });
  setPlayButtonState(playbackIsRunning());
  const counters = document.querySelector('.playback-counters'); if (counters) counters.setAttribute('aria-label', text('Playback position'));
  if ($('playback-time')) $('playback-time').title = text('Elapsed time');
  if ($('playback-measure-beat')) $('playback-measure-beat').title = text('Measure and beat');
  const speed = $('bpm-select');
  if (speed) { speed.setAttribute('aria-label', text('Playback speed')); speed.title = text('Playback speed'); [...speed.options].forEach((option) => { option.textContent = Number(option.value) > 0 ? model.tempoLabel(option.value) : `♩ = ${text('Score tempo')}`; }); }
  document.querySelectorAll('#playback-settings-popover .playback-popover-heading').forEach((element) => { element.textContent = text(element.dataset.label); });
  const popover = $('playback-settings-popover'); if (popover) popover.setAttribute('aria-label', text('Playback settings'));
  const selectionButton = $('selection-play-button'); if (selectionButton) { selectionButton.textContent = text('Play selected measures'); if (!selectedRange) selectionButton.title = text('Select a measure range first'); }
  const track = $('transport-track'); if (track) { track.setAttribute('role', 'slider'); track.setAttribute('aria-label', text('Seek')); }
}
function setPlayButtonState(playing) {
  const model = window.AcordePlaybackToolbar; const button = $('play-button'); if (!button) return;
  const name = model ? model.label(playing ? 'Stop' : 'Play', language) : (playing ? 'Stop' : 'Play');
  if (model) button.innerHTML = model.icon(playing ? 'stop' : 'play'); else button.textContent = playing ? 'Ⅱ' : '▶';
  button.title = `${name} (Space)`; button.setAttribute('aria-label', name); button.setAttribute('aria-pressed', String(Boolean(playing)));
}
function setPlaybackTime(seconds) { const model = window.AcordePlaybackToolbar; const element = $('playback-time'); if (model && element) element.textContent = model.formatTime(seconds); }
function setPlaybackMeasureBeat(position) { const model = window.AcordePlaybackToolbar; const element = $('playback-measure-beat'); if (model && element) element.textContent = model.formatMeasureBeat(position); }
function resetPlaybackCounters() { setPlaybackTime(0); setPlaybackMeasureBeat(null); }
function syncMetronomeButton() { const button = $('metronome-button'); if (!button) return; const on = Boolean(mixerState?.metronome); button.classList.toggle('active', on); button.setAttribute('aria-pressed', String(on)); }
async function restartPlaybackAt(offset) { try { await startPlayback(offset, playbackSelection); } catch (error) { stopPlayback(); uiAlert(`再生できませんでした: ${userFacingError(error)}`); } }
async function toggleMetronomeFromToolbar() {
  mixerState.metronome = !mixerState.metronome; const checkbox = $('metronome-toggle'); if (checkbox) checkbox.checked = mixerState.metronome;
  saveMixer(); syncMetronomeButton();
  if (playbackIsRunning()) await restartPlaybackAt(currentPlaybackElapsed());
}
async function rewindPlayback() { if (playbackIsRunning()) await restartPlaybackAt(0); else resetPlaybackCounters(); }
function fileIoText(key) { return window.AcordeFileIo?.label(key, language) || key; }
function currentDocumentStem() { return window.AcordeFileIo?.safeFileStem($('file-name')?.textContent || '') || 'score'; }
async function saveDocumentCopy() {
  if (!currentScore) return uiAlert('先に楽譜を開いてください。');
  try {
    const report = await window.acorde.serializeMusicxmlReport(currentScore); showDiagnostics(report);
    await window.acorde.saveDocument({ suggestedName: `${currentDocumentStem()} copy.musicxml`, content: report.output, copy: true });
  } catch (error) { uiAlert(`コピーを保存できませんでした: ${userFacingError(error)}`); }
}
function installExportDialog() {
  const model = window.AcordeFileIo; if (!model || $('export-dialog')) return;
  const dialog = document.createElement('dialog'); dialog.id = 'export-dialog'; dialog.className = 'export-dialog';
  dialog.innerHTML = '<form method="dialog" class="export-form"><h2 data-fileio-label="Export">Export</h2><div class="export-layout"><fieldset class="export-targets"><legend data-fileio-label="What to export">What to export</legend><div id="export-target-list" class="export-target-list"></div></fieldset><fieldset class="export-options"><legend data-fileio-label="Export as">Export as</legend><select id="export-format" aria-label="Export format"></select><p id="export-format-description" class="muted"></p><div id="export-page-options" class="export-page-options"><p class="export-subheading" data-fileio-label="Page settings">Page settings</p></div><p id="export-note" class="muted export-note" data-fileio-label="Parts can be exported as MusicXML or MIDI.">Parts can be exported as MusicXML or MIDI.</p></fieldset></div><div class="dialog-actions"><button type="button" id="export-cancel" class="quiet" data-fileio-label="Cancel">Cancel</button><button type="button" id="export-confirm" class="primary" data-fileio-label="Export…">Export…</button></div></form>';
  document.body.append(dialog);
  const format = dialog.querySelector('#export-format');
  ['Graphics', 'Score'].forEach((group) => { const optgroup = document.createElement('optgroup'); optgroup.dataset.fileioGroup = group; optgroup.label = group; model.EXPORT_FORMATS.filter((item) => item.group === group).forEach((item) => optgroup.append(new Option(item.label, item.id))); format.append(optgroup); });
  const pageOptions = dialog.querySelector('#export-page-options');
  ['page-preset', 'page-orientation', 'page-margin'].forEach((id) => { const control = $(id); if (control) pageOptions.append(control); });
  format.addEventListener('change', syncExportDialog);
  dialog.querySelector('#export-cancel').addEventListener('click', () => dialog.close());
  dialog.querySelector('#export-confirm').addEventListener('click', async () => {
    const selected = dialog.querySelector('#export-target-list input:checked')?.value || 'score';
    const formatId = format.value; dialog.close();
    await runExport(formatId, model.parseExportTarget(selected));
  });
  relabelFileIo();
}
function renderExportTargets() {
  const model = window.AcordeFileIo; const host = $('export-target-list'); if (!model || !host) return;
  const previous = host.querySelector('input:checked')?.value || 'score';
  host.replaceChildren(...model.exportTargets(currentScore).map((target) => {
    const row = document.createElement('label'); row.className = 'export-target';
    const input = document.createElement('input'); input.type = 'radio'; input.name = 'export-target'; input.value = target.value; input.checked = target.value === previous; input.addEventListener('change', syncExportDialog);
    const text = document.createElement('span'); text.textContent = target.partIndex === null ? fileIoText(target.label) : target.label; text.dataset.partIndex = target.partIndex === null ? '' : String(target.partIndex);
    row.append(input, text); return row;
  }));
  if (!host.querySelector('input:checked')) host.querySelector('input')?.click();
}
function syncExportDialog() {
  const model = window.AcordeFileIo; const dialog = $('export-dialog'); if (!model || !dialog) return;
  const format = model.exportFormat(dialog.querySelector('#export-format').value);
  dialog.querySelector('#export-format-description').textContent = fileIoText(format.description);
  dialog.querySelector('#export-page-options').classList.toggle('hidden', !format.pageOptions);
  const partInputs = [...dialog.querySelectorAll('#export-target-list input')].filter((input) => input.value !== 'score');
  partInputs.forEach((input) => { input.disabled = !format.parts; if (!format.parts && input.checked) dialog.querySelector('#export-target-list input[value="score"]').checked = true; });
  dialog.querySelector('#export-note').classList.toggle('hidden', format.parts || partInputs.length === 0);
}
function openExportDialog(formatId = null) {
  if (!currentScore) return uiAlert('先に楽譜を開いてください。');
  installExportDialog(); const dialog = $('export-dialog'); if (!dialog) return;
  if (formatId) dialog.querySelector('#export-format').value = window.AcordeFileIo.exportFormat(formatId).id;
  renderExportTargets(); syncExportDialog(); relabelFileIo();
  if (!dialog.open) dialog.showModal();
  dialog.querySelector('#export-format')?.focus();
}
async function runExport(formatId, partIndex = null) {
  const model = window.AcordeFileIo; if (!model || !currentScore) return;
  const format = model.exportFormat(formatId);
  try {
    if (partIndex === null) {
      if (format.id === 'musicxml') { const report = await window.acorde.serializeMusicxmlReport(currentScore); showDiagnostics(report); await window.acorde.saveScore({ suggestedName: `${currentDocumentStem()}.musicxml`, content: report.output }); return; }
      if (format.id === 'midi') { const report = await window.acorde.serializeMidiReport(currentScore); showDiagnostics(report); await window.acorde.saveMidi({ suggestedName: `${currentDocumentStem()}.mid`, data: report.output }); return; }
      $({ pdf: 'pdf-save-button', svg: 'svg-save-button', abc: 'abc-save-button' }[format.id])?.click();
      return;
    }
    if (!format.parts) return;
    const part = await window.acorde.extractPart(currentScore, partIndex);
    const stem = model.safeFileStem(`${currentDocumentStem()} - ${part.parts?.[0]?.name || `Part ${partIndex + 1}`}`);
    if (format.id === 'musicxml') { const report = await window.acorde.serializeMusicxmlReport(part); showDiagnostics(report); await window.acorde.saveScore({ suggestedName: `${stem}.musicxml`, content: report.output }); }
    if (format.id === 'midi') { const report = await window.acorde.serializeMidiReport(part); showDiagnostics(report); await window.acorde.saveMidi({ suggestedName: `${stem}.mid`, data: report.output }); }
  } catch (error) { uiAlert(`書き出せませんでした: ${userFacingError(error)}`); }
}
function installNewScoreDialog() {
  const model = window.AcordeFileIo; if (!model) return;
  const key = $('new-score-key'); if (key && !key.options.length) model.KEY_SIGNATURES.forEach((item) => key.append(new Option(item.label, String(item.fifths), item.fifths === 0, item.fifths === 0)));
  const time = $('new-score-time'); if (time && !time.options.length) model.TIME_SIGNATURES.forEach((value) => time.append(new Option(value, value, value === model.NEW_SCORE_DEFAULTS.time, value === model.NEW_SCORE_DEFAULTS.time)));
}
function newScoreTemplateOptions() { const model = window.AcordeFileIo; if (!model) return {}; const setup = model.normalizeNewScoreSetup({ fifths: Number($('new-score-key')?.value), time: $('new-score-time')?.value }); const [beats, beatType] = setup.time.split('/').map(Number); return { fifths: setup.fifths, beats, beatType }; }
async function applyNewScoreSetup() {
  const model = window.AcordeFileIo; if (!model || !currentScore) return;
  const setup = model.normalizeNewScoreSetup({ title: $('new-score-title')?.value, composer: $('new-score-composer')?.value, fifths: Number($('new-score-key')?.value), time: $('new-score-time')?.value, tempo: Number($('new-score-tempo')?.value), measures: Number($('new-score-measures')?.value) });
  const existing = currentScore.parts?.[0]?.staves?.[0]?.measures?.length || 1;
  try {
    for (const chunk of model.chunkCommands(model.newScoreSetupCommands(setup, existing))) await applyCommand(chunk.length === 1 ? chunk[0] : { type: 'batch', commands: chunk, label: 'NewScoreSetup' }, 'NewScoreSetup');
  } catch (error) { uiAlert(`楽譜の初期設定を適用できませんでした: ${userFacingError(error)}`); }
  history.past.length = 0; history.future.length = 0; scoreCommands.length = 0; updateHistory();
  if (setup.title) $('file-name').textContent = setup.title;
  clearDirty();
}
function relabelFileIo() {
  const model = window.AcordeFileIo; if (!model) return;
  document.querySelectorAll('[data-fileio-label]').forEach((element) => { element.textContent = fileIoText(element.dataset.fileioLabel); });
  document.querySelectorAll('#export-format optgroup').forEach((group) => { group.label = fileIoText(group.dataset.fileioGroup); });
  const dialog = $('export-dialog'); if (dialog?.querySelector('#export-format')) { dialog.setAttribute('aria-label', fileIoText('Export')); const format = model.exportFormat(dialog.querySelector('#export-format').value); dialog.querySelector('#export-format-description').textContent = fileIoText(format.description); }
  document.querySelectorAll('#export-target-list span[data-part-index=""]').forEach((element) => { element.textContent = fileIoText('Main score'); });
  const template = $('template-select'); if (template) [...template.options].forEach((option) => { option.dataset.sourceLabel ||= option.textContent; option.textContent = fileIoText(option.dataset.sourceLabel); });
}
installNewScoreDialog(); installExportDialog();
// MuseScore Studio Edit/Add/Format/Tools measure operations. Command construction lives in
// score-editing.js; work larger than Acorde's 64-operation batch limit is applied in
// consecutive batches.
const scoreEditing = window.AcordeScoreEditing;
function editingText(key) { return scoreEditing.text(key, language); }
function editingMeasureRange() {
  if (Array.isArray(selectedRange) && selectedRange.length === 2) return scoreEditing.normalizeRange(selectedRange);
  if (selectedAddress && Number.isInteger(selectedAddress.measure)) return [selectedAddress.measure, selectedAddress.measure];
  return null;
}
function scoreMeasureCount() { return currentScore?.parts?.[0]?.staves?.[0]?.measures?.length || 0; }
async function applyCommandsInBatches(commands, label, failureText = null) {
  const chunks = window.AcordeFileIo ? window.AcordeFileIo.chunkCommands(commands) : [commands];
  try { for (const chunk of chunks) if (chunk.length) await applyCommand(chunk.length === 1 ? chunk[0] : { type: 'batch', commands: chunk, label }, label); return true; }
  catch (error) { const detail = userFacingError(error).replace(/^Error invoking remote method '[^']+': (?:Error: )?/, ''); uiAlert(failureText ? `${failureText}\n\n${detail}` : `${editingText('failed')}: ${detail}`); return false; }
}
async function promptMeasureCount() { return scoreEditing.parseCount(await uiPrompt(editingText('count'), '1')); }
async function insertMeasuresBeforeSelection(count) {
  if (!currentScore) return;
  const range = editingMeasureRange(); if (!range) return uiAlert(editingText('selectMeasures'));
  if (range[0] === 0) return uiAlert(editingText('firstMeasure'));
  const total = count || await promptMeasureCount(); if (!total) return;
  await applyCommandsInBatches(scoreEditing.insertMeasureCommands(range[0], total), 'InsertMeasures');
}
async function appendMeasures() {
  if (!currentScore) return;
  const total = await promptMeasureCount(); if (!total) return;
  await applyCommandsInBatches(scoreEditing.appendMeasureCommands(scoreMeasureCount(), total), 'AppendMeasures');
}
async function editSystemBreaks() {
  if (!currentScore) return;
  const value = await uiPrompt(editingText('interval'), '4'); if (value === null || value === undefined || String(value).trim() === '') return;
  // Only an explicit measure range limits the change; otherwise the whole score is re-broken.
  const command = scoreEditing.systemBreakCommand(Number(value), Array.isArray(selectedRange) ? editingMeasureRange() : null); if (!command) return;
  await applyCommandsInBatches([command], 'SystemBreaks');
}
async function exchangeSelectedVoices(voices) {
  if (!currentScore) return;
  const range = editingMeasureRange(); if (!range) return uiAlert(editingText('selectMeasures'));
  const address = { part: selectedAddress?.part ?? activePartIndex ?? 0, staff: selectedAddress?.staff ?? Number($('staff-select')?.value || 0) };
  const command = scoreEditing.exchangeVoicesCommand(address, range, voices); if (!command) return;
  await applyCommandsInBatches([command], 'ExchangeVoices');
}
async function splitMeasureAtSelection() {
  if (!currentScore) return;
  const measure = selectedAddress ? currentScore.parts?.[selectedAddress.part]?.staves?.[selectedAddress.staff]?.measures?.[selectedAddress.measure] : null;
  const command = scoreEditing.splitMeasureCommand(measure, selectedAddress); if (!command) return uiAlert(editingText('selectNote'));
  if (await applyCommandsInBatches([command], 'SplitMeasure', editingText('splitAlign'))) { selectedRange = null; selectedAddress = null; }
}
async function joinSelectedMeasures() {
  if (!currentScore) return;
  const commands = scoreEditing.joinMeasureCommands(editingMeasureRange()); if (!commands) return uiAlert(editingText('selectTwo'));
  if (await applyCommandsInBatches(commands, 'JoinMeasures', editingText('joinFit'))) { selectedRange = null; selectedAddress = null; }
}
async function removeSelectedRange() {
  if (!currentScore) return;
  const range = editingMeasureRange(); if (!range) return uiAlert(editingText('selectMeasures'));
  const commands = scoreEditing.removeRangeCommands(range, scoreMeasureCount()); if (!commands) return uiAlert(editingText('keepOne'));
  if (await applyCommandsInBatches(commands, 'RemoveSelectedRange')) { selectedRange = null; selectedAddress = null; }
}
async function runScoreTool(command, label) { if (!currentScore) return; await applyCommandsInBatches([command], label); }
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
    audioBackend.schedule(events.filter((item) => !item.is_metronome), context.currentTime + 0.1);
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
function resetArrangement() { arrangeSource = null; arrangeDialog.reset(); }
// Replaces the whole score as one step that Undo can take back.
async function replaceScore(score) {
  currentScore = await window.acorde.replaceScore(score);
  selectedAddress = null; selectedRange = null;
  const step = { type: 'replace_score' };
  history.past.push(step); history.future.length = 0; scoreCommands.push(step); updateHistory();
  updateScoreHeader();
  await renderAndUpdateCurrentScore();
  markDirty();
}
$('arrange-button').addEventListener('click', async () => { try { if (!await arrangeDialog.open()) uiAlert('先に楽譜を開いてください。'); } catch (error) { uiAlert(`伴奏の準備に失敗しました: ${userFacingError(error)}`); } });
// Stopping (or any other playback) clears onPlaybackEnd, which ends practice.
var onPlaybackEnd = null;
async function practicePass(range, pass) {
  const base = Number($('bpm-select').value) || currentScore?.settings?.tempo_bpm || 120;
  try {
    await startPlayback(0, range, window.AcordePractice.tempo(base, pass));
    if (!$('play-button').classList.contains('playing')) return;
    $('practice-button').classList.add('active');
    $('practice-button').textContent = `練習 ${window.AcordePractice.percent(pass)}%`;
    onPlaybackEnd = () => practicePass(range, pass + 1);
  } catch (error) { stopPlayback(); uiAlert(`練習を開始できませんでした: ${userFacingError(error)}`); }
}
$('practice-button').addEventListener('click', async () => {
  const running = $('practice-button').classList.contains('active');
  stopPlayback();
  $('practice-button').textContent = '練習';
  const measures = currentScore?.parts?.[0]?.staves?.[0]?.measures;
  if (!running && measures?.length) await practicePass(selectedRange || [0, measures.length - 1], 0);
});
