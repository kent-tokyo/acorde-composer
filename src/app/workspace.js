// Workspace layout, modes, themes and application menu commands.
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
  window.acorde.setApplicationMenuState?.(state).catch(() => {
    applicationMenuStateSnapshot = '';
  });
}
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
    const name = $('publish-document-name');
    if (name) name.textContent = $('file-name')?.textContent || 'Untitled score';
    const status = $('publish-document-status');
    if (status) status.textContent = $('save-status')?.textContent || 'Saved';
  }
  if (workspacePersistenceReady) persistWorkspaceFromDom();
}
async function refreshHomeRecentScores() {
  const host = $('home-recent-list');
  if (!host) return;
  host.replaceChildren(Object.assign(document.createElement('p'), { className: 'muted', textContent: 'Loading recent scores…' }));
  try {
    const items = await window.acorde.recentFiles();
    if (!items.length) {
      host.replaceChildren(Object.assign(document.createElement('p'), { className: 'muted', textContent: 'No recent scores.' }));
      return;
    }
    host.replaceChildren(
      ...items.slice(0, 8).map((item, index) => {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'home-recent-item';
        const title = document.createElement('strong');
        title.textContent = String(item.name || `Score ${index + 1}`);
        const detail = document.createElement('span');
        detail.textContent = item.openedAt ? new Date(item.openedAt).toLocaleString(language) : 'Local score';
        button.append(title, detail);
        button.addEventListener('click', async () => {
          await openRecentScoreAt(index);
          setApplicationMode('score');
        });
        return button;
      }),
    );
  } catch {
    host.replaceChildren(Object.assign(document.createElement('p'), { className: 'muted', textContent: 'Recent scores are unavailable.' }));
  }
}
function applyToolbarVisibility(value) {
  const toolbar = window.AcordeWorkspaceState?.normalizeToolbar(value) || {};
  Object.entries(window.AcordeMuseScoreShell?.TOOLBAR_TARGETS || {}).forEach(([name, ids]) => ids.forEach((id) => $(id)?.classList.toggle('toolbar-item-hidden', toolbar[name] === false)));
  document.querySelectorAll('#toolbar-config-list input').forEach((input) => {
    input.checked = toolbar[input.value] !== false;
  });
}
function applyComposerTheme(value) {
  const theme = ['light', 'dark', 'high-contrast'].includes(value) ? value : 'light';
  document.documentElement.dataset.theme = theme;
  const selector = $('theme-select');
  if (selector) selector.value = theme;
}
function refreshWorkspaceOptions(selected = $('workspace-select')?.value) {
  const select = $('workspace-select');
  if (!select) return;
  select.querySelectorAll('option[data-custom]').forEach((option) => option.remove());
  Object.keys(customWorkspaces)
    .sort((a, b) => a.localeCompare(b))
    .forEach((name) => {
      const option = new Option(name, `custom:${name}`);
      option.dataset.custom = 'true';
      select.append(option);
    });
  if ([...select.options].some((option) => option.value === selected)) select.value = selected;
}
async function saveCurrentWorkspace() {
  const raw = await uiPrompt('Workspace name', 'My workspace');
  const name = window.AcordeMuseScoreShell?.normalizeWorkspaceName(raw);
  if (!name) return;
  customWorkspaces[name] = { ...captureWorkspaceState(), activeWorkspace: `custom:${name}` };
  storeJson(CUSTOM_WORKSPACES_KEY, customWorkspaces);
  refreshWorkspaceOptions(`custom:${name}`);
  persistWorkspaceFromDom();
}
function selectWorkspace(value) {
  if (String(value).startsWith('custom:')) {
    const name = String(value).slice(7);
    if (customWorkspaces[name]) applyWorkspaceState({ ...customWorkspaces[name], activeWorkspace: value });
    return;
  }
  applyWorkspaceState(window.AcordeWorkspaceState.preset(value));
}
function toggleUtilityPanel(id, visible) {
  const panel = $(id);
  if (!panel) return;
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
  const topbar = document.querySelector('.topbar');
  const topActions = document.querySelector('.top-actions');
  const editor = document.querySelector('.editor');
  const toolbar = document.querySelector('.editor-toolbar');
  const scoreMeta = $('score-meta');
  const transport = document.querySelector('.transport');
  if (!topbar || !topActions || !editor || !toolbar || !scoreMeta || !transport || document.querySelector('.musescore-score-actions')) return;
  const modeTabs = document.createElement('div');
  modeTabs.className = 'composer-mode-tabs';
  modeTabs.setAttribute('role', 'tablist');
  modeTabs.setAttribute('aria-label', 'Application mode');
  ['home', 'score', 'publish'].forEach((mode) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'composer-mode-button';
    button.dataset.mode = mode;
    button.setAttribute('role', 'tab');
    button.textContent = mode[0].toUpperCase() + mode.slice(1);
    button.addEventListener('click', () => setApplicationMode(mode));
    modeTabs.append(button);
  });
  topbar.insertBefore(modeTabs, topActions);
  editor.insertBefore(toolbar, scoreMeta);
  const scoreActions = document.createElement('div');
  scoreActions.className = 'musescore-score-actions';
  scoreActions.setAttribute('aria-label', 'Score panels');
  const partsButton = document.createElement('button');
  partsButton.id = 'parts-button';
  partsButton.className = 'quiet';
  partsButton.textContent = 'Parts';
  partsButton.addEventListener('click', () => {
    document.querySelector('.left-rail')?.classList.remove('hidden');
    window.activateComposerSidebar?.('instruments');
  });
  scoreActions.append(partsButton);
  [
    ['part-view-button', 'Part view'],
    ['mixer-button', 'Mixer'],
  ].forEach(([id, label]) => {
    const button = $(id);
    if (!button) return;
    button.dataset.shortLabel = label;
    scoreActions.append(button);
  });
  const playback = document.createElement('div');
  playback.className = 'musescore-playback';
  playback.setAttribute('aria-label', 'Playback toolbar');
  installPlaybackToolbar(playback);
  topbar.insertBefore(scoreActions, topActions);
  topbar.insertBefore(playback, topActions);
  topActions.classList.add('command-sources');

  const home = document.createElement('section');
  home.id = 'composer-home';
  home.className = 'composer-mode-page hidden';
  home.innerHTML =
    '<div class="mode-page-inner"><p class="mode-eyebrow">Acorde Composer</p><h1 id="home-title">Create and open scores</h1><p id="home-lead" class="mode-lead">Start from a template or continue a local score.</p><div class="mode-card-grid"><button type="button" data-action="template-button"><strong id="home-new-title">New score</strong><span>Choose a score template</span></button><button type="button" data-action="open-button"><strong id="home-open-title">Open score</strong><span>MusicXML, MXL, MIDI, or ABC</span></button><button type="button" data-mode-target="score"><strong id="home-continue-title">Continue editing</strong><span>Return to the current score</span></button></div><section class="home-recent"><div class="home-section-heading"><div><p class="mode-eyebrow">Recent</p><h2 id="home-recent-title">Recent scores</h2></div><button id="home-browse-button" type="button" class="quiet" data-action="open-button">Open other…</button></div><div id="home-recent-list" class="home-recent-list" aria-live="polite"></div></section></div>';
  const publish = document.createElement('section');
  publish.id = 'composer-publish';
  publish.className = 'composer-mode-page hidden';
  publish.innerHTML =
    '<div class="mode-page-inner"><p class="mode-eyebrow">Publish</p><div class="publish-heading"><div><h1 id="publish-title">Export the current score</h1><p id="publish-lead" class="mode-lead">Create notation, exchange, and playback files from one place.</p></div><div class="publish-document"><strong id="publish-document-name">Untitled score</strong><span id="publish-document-status">Saved</span></div></div><div class="publish-actions"><button id="publish-print-button" type="button" class="quiet" data-action="print-button">Print…</button><button id="publish-export-button" type="button" class="primary" data-export-format="">Export…</button></div><div class="publish-grid"><button type="button" data-export-format="pdf"><strong>PDF</strong><span>Print-ready document</span></button><button type="button" data-export-format="svg"><strong>SVG</strong><span>Scalable score image</span></button><button type="button" data-export-format="musicxml"><strong>MusicXML</strong><span>Editable score exchange</span></button><button type="button" data-export-format="midi"><strong>MIDI</strong><span>Playback and DAW exchange</span></button><button type="button" data-export-format="abc"><strong>ABC</strong><span>Plain-text notation</span></button><button type="button" data-action="print-button"><strong>Print</strong><span>System print dialog</span></button></div><button id="publish-back-button" type="button" class="quiet" data-mode-target="score">Back to score</button></div>';
  document.body.insertBefore(home, document.querySelector('.workspace'));
  document.body.insertBefore(publish, document.querySelector('.workspace'));
  publish.querySelectorAll('[data-export-format]').forEach((button) => button.addEventListener('click', () => openExportDialog(button.dataset.exportFormat || null)));
  [home, publish].forEach((page) => {
    page.querySelectorAll('[data-action]').forEach((button) => button.addEventListener('click', () => $(button.dataset.action)?.click()));
    page.querySelectorAll('[data-mode-target]').forEach((button) => button.addEventListener('click', () => setApplicationMode(button.dataset.modeTarget)));
  });

  const documentTabs = document.createElement('div');
  documentTabs.id = 'score-document-tabs';
  documentTabs.className = 'score-document-tabs';
  documentTabs.setAttribute('role', 'tablist');
  documentTabs.setAttribute('aria-label', 'Score and parts');
  const tabsRow = document.createElement('div');
  tabsRow.className = 'score-tabs-row';
  editor.insertBefore(tabsRow, toolbar);
  tabsRow.append(documentTabs);
  renderDocumentTabs();
  const tabSummary = document.createElement('section');
  tabSummary.id = 'score-tab-summary';
  tabSummary.className = 'score-tab-summary';
  tabSummary.setAttribute('aria-label', 'Score summary');
  ['project-title', 'project-summary', 'tempo-display'].forEach((id) => {
    const element = $(id);
    if (element) tabSummary.append(element);
  });
  tabsRow.append(tabSummary);

  const primaryTools = toolbar.querySelector('.tool-group');
  const duration = $('duration-select');
  [
    ['sixtyfourth', '64th'],
    ['thirtysecond', '32nd'],
    ['sixteenth', '16th'],
  ]
    .reverse()
    .forEach(([value, label]) => {
      if (![...duration.options].some((option) => option.value === value)) duration.prepend(new Option(label, value));
    });
  const toolbarGroups = {};
  // MuseScore Studio order: note input | durations, dot, rest | accidentals | tie, slur | articulations | tuplet, flip | voices.
  [
    ['input', 'Input'],
    ['duration', 'Duration'],
    ['accidentals', 'Accidentals'],
    ['lines', 'Ties and slurs'],
    ['articulations', 'Articulations'],
    ['rhythm', 'Rhythm'],
    ['voices', 'Voices'],
  ].forEach(([name, label]) => {
    const group = document.createElement('div');
    group.className = 'note-input-group';
    group.dataset.group = name;
    group.setAttribute('role', 'group');
    group.setAttribute('aria-label', label);
    toolbarGroups[name] = group;
    primaryTools.append(group);
  });
  const noteInputButtons = buildNoteInputButtons();
  if ($('note-tool')) toolbarGroups.input.append($('note-tool'));
  toolbarGroups.duration.append(...noteInputButtons.duration);
  if ($('rest-tool')) toolbarGroups.duration.append($('rest-tool'));
  toolbarGroups.accidentals.append(...noteInputButtons.accidentals);
  ['tie-tool', 'slur-tool'].forEach((id) => {
    const control = $(id);
    if (control) toolbarGroups.lines.append(control);
  });
  toolbarGroups.articulations.append(...noteInputButtons.articulations);
  toolbarGroups.rhythm.append(...noteInputButtons.rhythm);
  const voiceButtons = document.createElement('div');
  voiceButtons.id = 'voice-buttons';
  voiceButtons.className = 'voice-buttons';
  voiceButtons.setAttribute('aria-label', 'Voice selection');
  [1, 2, 3, 4].forEach((number) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.id = `voice-button-${number}`;
    button.className = `tool voice-button voice-${number}`;
    button.dataset.voice = String(number - 1);
    button.textContent = String(number);
    button.title = `Voice ${number}`;
    button.setAttribute('aria-label', `Voice ${number}`);
    button.addEventListener('click', () => setActiveVoice(number - 1, true));
    voiceButtons.append(button);
  });
  const voiceStatus = $('voice-status');
  voiceStatus?.classList.add('visually-hidden');
  toolbarGroups.voices.append(voiceButtons, voiceStatus);
  const configureToolbar = document.createElement('button');
  configureToolbar.id = 'configure-toolbar-button';
  configureToolbar.type = 'button';
  configureToolbar.className = 'tool';
  configureToolbar.textContent = '⚙';
  configureToolbar.title = 'Customize toolbar';
  configureToolbar.setAttribute('aria-label', 'Customize note input toolbar');
  configureToolbar.addEventListener('click', () => $('toolbar-config-dialog')?.showModal());
  toolbar.querySelector('.tool-group.right')?.append(configureToolbar);
  const commandSources = document.createElement('div');
  commandSources.id = 'notation-command-sources';
  commandSources.className = 'command-sources';
  ['select-tool', 'duration-select', 'tuplet-select', 'voice-select', 'accidental-select', 'articulation-select', 'dynamic-select', 'grace-select', 'hairpin-kind', 'hairpin-tool'].forEach((id) => {
    const control = $(id);
    if (control) commandSources.append(control);
  });
  const dotSource = $('dot-toggle')?.closest('label') || $('dot-toggle');
  if (dotSource) commandSources.append(dotSource);
  toolbar.querySelectorAll('.advanced-tools').forEach((element) => commandSources.append(element));
  const historyControls = document.createElement('div');
  historyControls.className = 'musescore-history';
  historyControls.setAttribute('aria-label', 'Undo and redo');
  ['undo-button', 'redo-button'].forEach((id) => {
    const control = $(id);
    if (control) historyControls.append(control);
  });
  topbar.insertBefore(historyControls, topActions);
  toolbar.querySelectorAll('.tool-group.right .divider').forEach((element) => element.remove());
  document.body.append(commandSources);
  relabelNoteInputToolbar();
  syncNoteInputToolbar();

  transport.classList.add('musescore-status-bar');
  transport.setAttribute('aria-label', 'Status bar');
  const selectionStatus = document.createElement('span');
  selectionStatus.id = 'selection-status';
  selectionStatus.className = 'position-label';
  selectionStatus.textContent = 'No selection';
  transport.prepend(selectionStatus);
  const workspaceSelect = document.createElement('select');
  workspaceSelect.id = 'workspace-select';
  workspaceSelect.setAttribute('aria-label', 'Workspace');
  workspaceSelect.innerHTML = '<option value="default">Default</option><option value="minimal">Minimal</option><option value="playback">Playback</option><option value="review">Review</option>';
  workspaceSelect.addEventListener('change', () => selectWorkspace(workspaceSelect.value));
  transport.append(workspaceSelect);
  refreshWorkspaceOptions('default');
  const saveWorkspace = document.createElement('button');
  saveWorkspace.id = 'save-workspace-button';
  saveWorkspace.type = 'button';
  saveWorkspace.className = 'tool';
  saveWorkspace.textContent = '＋';
  saveWorkspace.title = 'Save current workspace';
  saveWorkspace.setAttribute('aria-label', 'Save current workspace');
  saveWorkspace.addEventListener('click', saveCurrentWorkspace);
  transport.append(saveWorkspace);
  const zoom = document.createElement('div');
  zoom.className = 'status-zoom';
  zoom.setAttribute('aria-label', 'Zoom controls');
  ['zoom-out-button', 'zoom-value', 'zoom-in-button'].forEach((id) => {
    const control = $(id);
    if (control) zoom.append(control);
  });
  transport.append(zoom);
  const viewMode = document.createElement('select');
  viewMode.id = 'score-view-mode';
  viewMode.setAttribute('aria-label', 'Score view mode');
  viewMode.innerHTML = '<option value="page">Page view</option><option value="continuous">Continuous view</option>';
  viewMode.addEventListener('change', async () => {
    chooseScoreView();
    document.querySelector('.score-area')?.classList.toggle('continuous-view', viewMode.value === 'continuous');
    viewportRenderWidth = 0;
    if (!currentScore) return;
    try {
      await renderAndUpdateCurrentScore();
    } catch (error) {
      uiAlert(`表示モードを変更できませんでした: ${userFacingError(error)}`);
    }
  });
  transport.append(viewMode);
  const navigator = document.createElement('nav');
  navigator.id = 'navigator-panel';
  navigator.className = 'navigator-panel utility-dock';
  navigator.dataset.utility = 'navigator';
  navigator.setAttribute('aria-label', 'Score navigator');
  navigator.innerHTML =
    '<div class="navigator-heading"><strong>Navigator</strong><span id="navigator-summary" class="muted"></span><label>Measure <input id="navigator-measure-input" type="number" min="1" value="1" /></label><button id="navigator-go-button" type="button" class="quiet">Go</button><button type="button" class="quiet utility-dock-toggle" aria-label="Float navigator">↗</button></div><div id="navigator-measures" class="navigator-measures" aria-label="Measure overview"></div>';
  editor.insertBefore(navigator, transport);
  const goToNavigatorMeasure = () => {
    const measures = activeMeasures();
    const value = Number($('navigator-measure-input')?.value);
    if (Number.isInteger(value) && value >= 1 && value <= measures.length) selectMeasureRange(value - 1, value - 1);
  };
  $('navigator-go-button')?.addEventListener('click', goToNavigatorMeasure);
  $('navigator-measure-input')?.addEventListener('change', goToNavigatorMeasure);
  renderNavigator();
  const timeline = document.createElement('section');
  timeline.id = 'timeline-panel';
  timeline.className = 'timeline-panel utility-dock hidden';
  timeline.dataset.utility = 'timeline';
  timeline.setAttribute('aria-label', 'Timeline');
  timeline.innerHTML =
    '<div class="utility-panel-heading"><strong>Timeline</strong><div><button type="button" class="quiet utility-dock-toggle" aria-label="Float timeline">↗</button><button type="button" class="quiet utility-close" aria-label="Close timeline">×</button></div></div><div id="timeline-content" class="timeline-content"></div>';
  timeline.querySelector('.utility-close').addEventListener('click', () => toggleUtilityPanel('timeline-panel', false));
  editor.insertBefore(timeline, navigator);
  renderTimeline();
  const piano = document.createElement('section');
  piano.id = 'piano-panel';
  piano.className = 'piano-panel utility-dock hidden';
  piano.dataset.utility = 'piano';
  piano.setAttribute('aria-label', 'Piano keyboard');
  piano.innerHTML =
    '<div class="utility-panel-heading"><strong>Piano</strong><div><button type="button" class="quiet utility-dock-toggle" aria-label="Float piano">↗</button><button type="button" class="quiet utility-close" aria-label="Close piano">×</button></div></div><div class="piano-keys"></div>';
  piano.querySelector('.utility-close').addEventListener('click', () => toggleUtilityPanel('piano-panel', false));
  ['C', 'D', 'E', 'F', 'G', 'A', 'B'].forEach((step) => {
    const key = document.createElement('button');
    key.type = 'button';
    key.className = 'piano-key';
    key.textContent = step;
    key.addEventListener('click', () => {
      selectTool('note');
      enterPitchAtCursor(step);
    });
    piano.querySelector('.piano-keys').append(key);
  });
  editor.insertBefore(piano, navigator);
  [navigator, timeline, piano].forEach((panel) =>
    panel.querySelector('.utility-dock-toggle')?.addEventListener('click', () => {
      const floating = panel.classList.toggle('floating');
      const toggle = panel.querySelector('.utility-dock-toggle');
      toggle.textContent = floating ? '↘' : '↗';
      toggle.setAttribute('aria-label', `${floating ? 'Dock' : 'Float'} ${panel.dataset.utility}`);
      persistWorkspaceFromDom();
    }),
  );

  const rail = document.querySelector('.left-rail');
  const footer = rail?.querySelector('.rail-footer');
  const rightPanel = document.querySelector('.right-panel');
  if (rail && footer) {
    const legacyHome = document.createElement('div');
    legacyHome.id = 'score-home-data';
    legacyHome.className = 'command-sources';
    [...rail.children].filter((child) => child !== footer).forEach((child) => legacyHome.append(child));
    rail.append(legacyHome);
    const palettesPanel = document.createElement('div');
    palettesPanel.className = 'sidebar-panel sidebar-palettes';
    palettesPanel.id = 'sidebar-palettes';
    palettesPanel.innerHTML =
      '<div class="sidebar-panel-heading"><strong>Palettes</strong><button id="palette-search-button" aria-label="Search palettes">⌕</button></div><input id="palette-search" class="palette-search hidden" type="search" placeholder="Search palettes" aria-label="Search palettes" />';
    window.AcordeMuseScoreWorkspace.PALETTE_GROUPS.forEach((group) => {
      const section = document.createElement('details');
      section.className = 'palette-section';
      section.open = ['accidentals', 'articulations', 'dynamics'].includes(group.id);
      const heading = document.createElement('summary');
      heading.dataset.sourceLabel = group.label;
      heading.textContent = group.label;
      section.append(heading);
      group.items.forEach((item) => {
        const button = document.createElement('button');
        button.className = 'palette-item';
        button.dataset.sourceLabel = item.label;
        button.textContent = item.label;
        button.dataset.search = ['en', 'ja', 'zh']
          .flatMap((locale) => [window.AcordeMuseScoreWorkspace.paletteLabel(group.label, locale), window.AcordeMuseScoreWorkspace.paletteLabel(item.label, locale)])
          .join(' ')
          .toLowerCase();
        button.addEventListener('click', () => activatePaletteItem(item));
        section.append(button);
      });
      palettesPanel.append(section);
    });
    const search = palettesPanel.querySelector('#palette-search');
    palettesPanel.querySelector('#palette-search-button').addEventListener('click', () => {
      search.classList.toggle('hidden');
      if (!search.classList.contains('hidden')) search.focus();
    });
    search.addEventListener('input', () => {
      const query = search.value.trim().toLowerCase();
      palettesPanel.querySelectorAll('.palette-item').forEach((item) => {
        item.hidden = Boolean(query) && !item.dataset.search.includes(query);
      });
      palettesPanel.querySelectorAll('.palette-section').forEach((section) => {
        section.hidden = ![...section.querySelectorAll('.palette-item')].some((item) => !item.hidden);
        if (query && !section.hidden) section.open = true;
      });
    });
    const instrumentsPanel = document.createElement('div');
    instrumentsPanel.className = 'sidebar-panel sidebar-instruments hidden';
    instrumentsPanel.id = 'sidebar-instruments';
    instrumentsPanel.innerHTML =
      '<div class="sidebar-panel-heading"><strong>Instruments</strong></div><p class="sidebar-help">Manage parts, staves, instruments, and MIDI input.</p><div id="instrument-controls" class="instrument-controls"></div>';
    [
      'part-select',
      'staff-select',
      'add-part-button',
      'delete-part-button',
      'add-staff-button',
      'delete-staff-button',
      'rename-part-button',
      'export-part-button',
      'export-part-midi-button',
      'part-group-button',
      'midi-input-select',
      'midi-input-button',
      'midi-input-status',
    ].forEach((id) => {
      const control = $(id);
      if (control) instrumentsPanel.querySelector('#instrument-controls').append(control);
    });
    const propertiesPanel = $('properties-panel');
    installSelectionAwareProperties(propertiesPanel);
    propertiesPanel.remove();
    const scoreControls = propertiesPanel.querySelector('#property-score-controls');
    ['time-select', 'key-select', 'add-measure-button', 'delete-measure-button'].forEach((id) => {
      const control = $(id);
      if (control) scoreControls.append(control);
    });
    const tabs = document.createElement('div');
    tabs.className = 'sidebar-tabs';
    tabs.setAttribute('role', 'tablist');
    const panels = { palettes: palettesPanel, instruments: instrumentsPanel, properties: propertiesPanel };
    const activate = (name) => {
      const resolved = panels[name] ? name : 'palettes';
      Object.entries(panels).forEach(([id, panel]) => panel.classList.toggle('hidden', id !== resolved));
      [...tabs.children].forEach((button) => {
        const active = button.dataset.sidebar === resolved;
        button.classList.toggle('active', active);
        button.setAttribute('aria-selected', String(active));
        button.tabIndex = active ? 0 : -1;
      });
      if (resolved === 'properties') refreshSelectionProperties();
      syncApplicationMenuState();
    };
    ['Palettes', 'Instruments', 'Properties'].forEach((name, index) => {
      const button = document.createElement('button');
      button.textContent = name;
      button.dataset.sidebar = name.toLowerCase();
      button.id = `sidebar-${button.dataset.sidebar}-tab`;
      button.setAttribute('role', 'tab');
      button.setAttribute('aria-controls', panels[button.dataset.sidebar].id);
      button.addEventListener('click', () => activate(button.dataset.sidebar));
      button.addEventListener('keydown', (event) => {
        if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
        event.preventDefault();
        const target = event.key === 'Home' ? 0 : event.key === 'End' ? tabs.children.length - 1 : (index + (event.key === 'ArrowRight' ? 1 : -1) + tabs.children.length) % tabs.children.length;
        tabs.children[target].focus();
        tabs.children[target].click();
      });
      tabs.append(button);
      panels[button.dataset.sidebar].setAttribute('role', 'tabpanel');
      panels[button.dataset.sidebar].setAttribute('aria-labelledby', button.id);
    });
    rail.prepend(tabs, palettesPanel, instrumentsPanel, propertiesPanel);
    activate('palettes');
    window.activateComposerSidebar = activate;
  }
  rightPanel?.querySelector('[data-panel="properties"]')?.remove();
  rightPanel?.setAttribute('aria-label', 'Acorde tools panel');
  if (rightPanel && !$('acorde-panel-close')) {
    const close = document.createElement('button');
    close.id = 'acorde-panel-close';
    close.type = 'button';
    close.className = 'panel-close';
    close.textContent = '×';
    close.setAttribute('aria-label', 'Close Acorde tools');
    close.addEventListener('click', () => {
      rightPanel.classList.add('hidden');
      syncApplicationMenuState();
    });
    rightPanel.querySelector('.panel-tabs')?.append(close);
  }
  document.querySelector('.advanced-tools')?.remove();
  const groupedControls = scoreMeta.querySelector('.meta-groups');
  if (groupedControls) commandSources.append(groupedControls);
  const settingsButton = $('settings-button');
  if (settingsButton) commandSources.append(settingsButton);
  const mixer = $('mixer-settings');
  if (mixer) {
    mixer.classList.add('mixer-dock');
    document.querySelector('.workspace')?.append(mixer);
    const form = $('mixer-form');
    const heading = form?.querySelector('h2');
    if (heading && !$('mixer-dock-toggle')) {
      const header = document.createElement('div');
      header.className = 'mixer-dock-heading';
      heading.before(header);
      header.append(heading);
      const toggle = document.createElement('button');
      toggle.type = 'button';
      toggle.id = 'mixer-dock-toggle';
      toggle.className = 'quiet';
      toggle.textContent = '↗';
      toggle.setAttribute('aria-label', 'Float mixer');
      toggle.addEventListener('click', () => {
        mixer.classList.toggle('floating');
        toggle.textContent = mixer.classList.contains('floating') ? '↘' : '↗';
        toggle.setAttribute('aria-label', mixer.classList.contains('floating') ? 'Dock mixer' : 'Float mixer');
        persistWorkspaceFromDom();
      });
      header.append(toggle);
    }
  }
  const toolbarConfig = document.createElement('dialog');
  toolbarConfig.id = 'toolbar-config-dialog';
  toolbarConfig.innerHTML =
    '<form method="dialog" class="shortcuts-form"><h2>Customize note input toolbar</h2><p class="muted">Show only the controls you use. Music commands and shortcuts stay available.</p><div id="toolbar-config-list" class="toolbar-config-list"></div><div class="dialog-actions"><button value="cancel" class="primary">Done</button></div></form>';
  (window.AcordeWorkspaceState?.TOOLBAR_ITEMS || []).forEach((name) => {
    const label = document.createElement('label');
    label.className = 'check-row';
    label.innerHTML = `<input type="checkbox" value="${name}" checked /> ${name.replace('-', ' ')}`;
    label.querySelector('input').addEventListener('change', () => {
      const next = Object.fromEntries([...toolbarConfig.querySelectorAll('input')].map((input) => [input.value, input.checked]));
      applyToolbarVisibility(next);
      persistWorkspaceFromDom();
    });
    toolbarConfig.querySelector('#toolbar-config-list').append(label);
  });
  document.body.append(toolbarConfig);
  relabelNoteInputToolbar();
  const masterPalette = document.createElement('dialog');
  masterPalette.id = 'master-palette-dialog';
  masterPalette.innerHTML =
    '<form method="dialog" class="shortcuts-form"><h2>Master Palette</h2><input id="master-palette-search" type="search" placeholder="Search notation elements" /><div id="master-palette-items" class="master-palette-items"></div><div class="dialog-actions"><button value="cancel" class="primary">Close</button></div></form>';
  window.AcordeMuseScoreWorkspace.PALETTE_GROUPS.flatMap((group) => group.items).forEach((item) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'palette-item';
    button.textContent = item.label;
    button.dataset.search = item.label.toLowerCase();
    button.addEventListener('click', () => {
      activatePaletteItem(item);
      masterPalette.close();
    });
    masterPalette.querySelector('#master-palette-items').append(button);
  });
  masterPalette.querySelector('#master-palette-search').addEventListener('input', (event) => {
    const query = event.target.value.trim().toLowerCase();
    masterPalette.querySelectorAll('.palette-item').forEach((item) => {
      item.hidden = Boolean(query) && !item.dataset.search.includes(query);
    });
  });
  document.body.append(masterPalette);
  const preferencesForm = $('preferences-form');
  if (preferencesForm && !$('theme-select')) {
    const label = document.createElement('label');
    label.id = 'theme-label';
    label.innerHTML = 'Theme<select id="theme-select"><option value="light">Light</option><option value="dark">Dark</option><option value="high-contrast">High contrast</option></select>';
    preferencesForm.querySelector('.dialog-actions').before(label);
    label.querySelector('select').addEventListener('change', (event) => {
      applyComposerTheme(event.target.value);
      persistWorkspaceFromDom();
    });
  }
  refreshWorkspaceLanguage();
}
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
    toolbar: Object.fromEntries(
      (window.AcordeWorkspaceState?.TOOLBAR_ITEMS || []).map((name) => [
        name,
        (window.AcordeMuseScoreShell?.TOOLBAR_TARGETS?.[name] || []).some((id) => !$(id)?.classList.contains('toolbar-item-hidden')),
      ]),
    ),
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
  Object.entries(state.utilityDock).forEach(([name, dock]) => {
    const panel = $(`${name}-panel`);
    if (!panel) return;
    panel.classList.toggle('floating', dock === 'floating');
    const toggle = panel.querySelector('.utility-dock-toggle');
    if (toggle) {
      toggle.textContent = dock === 'floating' ? '↘' : '↗';
      toggle.setAttribute('aria-label', `${dock === 'floating' ? 'Dock' : 'Float'} ${name}`);
    }
  });
  applyComposerTheme(state.theme);
  applyToolbarVisibility(state.toolbar);
  openMixer(state.mixerVisible);
  const historyDialog = $('history-dialog');
  if (state.historyVisible && !historyDialog.open) {
    renderHistory();
    historyDialog.show();
  }
  if (!state.historyVisible && historyDialog.open) historyDialog.close();
  return state;
}
function persistWorkspaceFromDom() {
  if (!workspacePersistenceReady || !window.AcordeWorkspaceState) return;
  try {
    window.AcordeWorkspaceState.save(browserStorage(), WORKSPACE_KEY, captureWorkspaceState());
  } catch {}
}
function restoreWorkspaceState() {
  let state = window.AcordeWorkspaceState.DEFAULT;
  try {
    state = window.AcordeWorkspaceState.load(browserStorage(), WORKSPACE_KEY);
  } catch {}
  workspacePersistenceReady = false;
  applyWorkspaceState(state);
  workspacePersistenceReady = true;
  syncApplicationMenuState();
}
function resetWorkspaceState() {
  workspacePersistenceReady = false;
  let state = window.AcordeWorkspaceState.DEFAULT;
  try {
    state = window.AcordeWorkspaceState.reset(browserStorage(), WORKSPACE_KEY);
  } catch {}
  applyWorkspaceState(state);
  workspacePersistenceReady = true;
  syncApplicationMenuState();
}
function installQuickStartGuide() {
  const guide = $('first-use-guide');
  const dismiss = $('dismiss-guide');
  if (!guide || !dismiss) return;
  if (storedValue('acorde-composer.quick-start-dismissed') === '1') guide.classList.add('hidden');
  dismiss.addEventListener('click', () => {
    guide.classList.add('hidden');
    storeValue('acorde-composer.quick-start-dismissed', '1');
  });
}
function installUiSemantics() {
  document.querySelector('.editor-toolbar')?.setAttribute('role', 'toolbar');
  document.querySelector('.editor-toolbar')?.setAttribute('aria-label', 'Editing tools');
  document.querySelector('.transport')?.setAttribute('role', 'group');
  document.querySelector('.transport')?.setAttribute('aria-label', 'Playback controls');
  const labels = { 'undo-button': 'Undo', 'redo-button': 'Redo', 'play-button': 'Play score', 'loop-button': 'Loop playback' };
  Object.entries(labels).forEach(([id, label]) => {
    const element = $(id);
    if (element) {
      element.setAttribute('aria-label', label);
      element.title = label;
    }
  });
  relabelPlaybackToolbar();
  const engine = document.querySelector('.engine-badge');
  if (engine) engine.title = engine.querySelector('small')?.textContent || 'acorde engine status';
  const soundfont = $('soundfont-indicator');
  if (soundfont) soundfont.title = soundfont.textContent || 'SoundFont status';
  if (!document.getElementById('ui-focus-style')) {
    const style = document.createElement('style');
    style.id = 'ui-focus-style';
    style.textContent = ':where(button, select, textarea, input):focus-visible { outline: 3px solid #6557d8; outline-offset: 2px; }';
    document.head.append(style);
  }
}
async function dispatchApplicationMenuCommand(command) {
  const definition = window.AcordeCommandRegistry?.resolveCommand(command);
  if (!definition) return;
  const target = definition.buttonTarget && $(definition.buttonTarget);
  if (target) {
    target.click();
    return;
  }
  const revealMetaGroup = (name) => {
    const group = document.querySelector(`.meta-group-${name}`);
    if (!group) return;
    group.open = true;
    group.scrollIntoView({ block: 'nearest' });
    group.querySelector('summary')?.focus();
  };
  const showSidebar = (name) => {
    const rail = document.querySelector('.left-rail');
    rail?.classList.remove('hidden');
    window.activateComposerSidebar?.(name);
    syncApplicationMenuState();
  };
  const toggleSidebar = (name) => {
    const rail = document.querySelector('.left-rail');
    if (!rail) return;
    const visible = !rail.classList.contains('hidden') && document.querySelector(`.sidebar-tabs [data-sidebar="${name}"]`)?.getAttribute('aria-selected') === 'true';
    if (visible) rail.classList.add('hidden');
    else showSidebar(name);
    syncApplicationMenuState();
  };
  const showRightPanel = (name) => {
    const panel = document.querySelector('.right-panel');
    panel?.classList.remove('hidden');
    document.querySelector(`.panel-tab[data-panel="${name}"]`)?.click();
  };
  const rendererCommandHandlers = {
    'close-window': async () => {
      if (!dirty || (await uiConfirm('Close this score and discard unsaved changes?'))) await window.acorde.closeWindow?.();
    },
    'show-parts': () => showSidebar('instruments'),
    'save-as': () => saveCurrentDocument(true),
    cut: async () => {
      await copySelected();
      await deleteSelected();
    },
    copy: () => copySelected(),
    paste: () => pasteNote(),
    delete: () => deleteSelected(),
    'select-all': () => selectAllMeasures(),
    'select-section': () => selectCurrentSection(),
    'find-go-to': () => findOrGoToMeasure(),
    'clear-recent': () => window.acorde.clearRecentFiles?.(),
    'recent-score': () => openRecentScoreAt(definition.recentIndex),
    'open-export': () => openExportDialog(),
    'save-copy': () => saveDocumentCopy(),
    tuplet: () => applyTupletValue(TUPLET_MENU_PRESETS[definition.tuplet]),
    'staff-text': () => openTextStyleEditor('Generic'),
    dynamics: () => {
      const details = $('dynamic-select')?.closest('details');
      if (details) details.open = true;
      $('dynamic-select')?.focus();
    },
    'technique-text': () => openTextStyleEditor('Technique'),
    hairpin: () => {
      $('hairpin-kind').value = command === 'add:crescendo' ? 'Crescendo' : 'Decrescendo';
      $('hairpin-tool').click();
    },
    ottava: () => {
      $('ottava-kind').value = command === 'add:ottava-alta' ? 'Va8' : 'Vb8';
      $('ottava-button').click();
    },
    transpose: () => openTransposeDialog(),
    'toggle-palettes': () => toggleSidebar('palettes'),
    'toggle-instruments': () => toggleSidebar('instruments'),
    'show-layout': () => openLayoutDensity(),
    'toggle-properties': () => toggleSidebar('properties'),
    'palette-search': () => {
      showSidebar('palettes');
      $('palette-search')?.classList.remove('hidden');
      $('palette-search')?.focus();
    },
    'master-palette': () => {
      const dialog = $('master-palette-dialog');
      if (dialog && !dialog.open) dialog.showModal();
      $('master-palette-search')?.focus();
    },
    'toggle-navigator': () => {
      const panel = $('navigator-panel');
      panel?.classList.toggle('hidden');
      if (panel && !panel.classList.contains('hidden')) renderNavigator();
      syncApplicationMenuState();
    },
    'toggle-timeline': () => toggleUtilityPanel('timeline-panel'),
    'toggle-piano': () => toggleUtilityPanel('piano-panel'),
    'toggle-note-input-toolbar': () => {
      document.querySelector('.editor-toolbar')?.classList.toggle('hidden');
      syncApplicationMenuState();
    },
    'toggle-playback-toolbar': () => {
      document.querySelector('.musescore-playback')?.classList.toggle('hidden');
      syncApplicationMenuState();
    },
    'toggle-status-bar': () => {
      document.querySelector('.transport')?.classList.toggle('hidden');
      syncApplicationMenuState();
    },
    'restore-workspace': () => applyWorkspaceState(window.AcordeWorkspaceState.preset('default')),
    'workspace-preset': () => applyWorkspaceState(window.AcordeWorkspaceState.preset(definition.workspace)),
    'customize-toolbar': () => $('toolbar-config-dialog')?.showModal(),
    'reset-layout': () => resetWorkspaceState(),
    'page-settings': () => openPageSettings(),
    'layout-density': () => openLayoutDensity(),
    'show-ai': () => showRightPanel('ai'),
    'show-omr': () => showRightPanel('omr'),
    'select-tool': () => {
      contextTarget = null;
      selectTool('select');
    },
    'toggle-note-input': () => selectTool(toolMode === 'note' ? 'select' : 'note'),
    'set-duration': () => {
      $('duration-select').value = definition.duration;
      $('duration-select').dispatchEvent(new Event('change', { bubbles: true }));
    },
    'toggle-dot': () => {
      $('dot-toggle').checked = !$('dot-toggle').checked;
      $('dot-toggle').dispatchEvent(new Event('change', { bubbles: true }));
    },
    'step-duration': () => {
      const values = ['sixtyfourth', 'thirtysecond', 'sixteenth', 'eighth', 'quarter', 'half', 'whole'];
      const current = Math.max(0, values.indexOf($('duration-select').value));
      const next = Math.max(0, Math.min(values.length - 1, current + definition.direction));
      $('duration-select').value = values[next];
      $('duration-select').dispatchEvent(new Event('change', { bubbles: true }));
    },
    'set-accidental': () => {
      $('accidental-select').value = definition.accidental;
      $('accidental-select').dispatchEvent(new Event('change', { bubbles: true }));
    },
    'voice-direct': () => setActiveVoice(definition.voice, true),
    'enter-pitch': () => enterPitchAtCursor(definition.pitch),
    'cross-staff-step': () => moveSelectedCrossStaff(definition.direction),
    'voice-step': () => stepActiveVoice(command === 'voice:next' ? 1 : -1),
    'insert-measures': () => insertMeasuresBeforeSelection(definition.count),
    'append-measures': () => appendMeasures(),
    'system-breaks': () => editSystemBreaks(),
    'exchange-voices': () => exchangeSelectedVoices(definition.voices),
    'split-measure': () => splitMeasureAtSelection(),
    'join-measures': () => joinSelectedMeasures(),
    'remove-range': () => removeSelectedRange(),
    'respell': () => runScoreTool({ type: 'respell_score_to_key' }, 'RespellPitches'),
    'remove-trailing-measures': () => runScoreTool({ type: 'remove_trailing_empty_measures' }, 'RemoveTrailingEmptyMeasures'),
    'flip-direction': () => flipSelectedStem(),
  };
  return rendererCommandHandlers[definition.handler]?.();
}
