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
