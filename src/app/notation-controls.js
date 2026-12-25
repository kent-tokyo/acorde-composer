// Notation tools, palettes, note input toolbar and selection properties.
function selectTool(mode) {
  toolMode = mode;
  slurStart = null;
  hairpinStart = null;
  ottavaStart = null;
  pedalStart = null;
  const shortcuts = { 'select-tool': 'Escape', 'note-tool': 'N', 'rest-tool': 'R', 'slur-tool': 'S L', 'tie-tool': 'T', 'hairpin-tool': 'H' };
  ['select-tool', 'note-tool', 'rest-tool', 'slur-tool', 'tie-tool', 'hairpin-tool'].forEach((id) => {
    $(id)?.classList.toggle('active', id === `${mode}-tool`);
    $(id)?.setAttribute('aria-pressed', String(id === `${mode}-tool`));
    if (shortcuts[id]) $(id)?.setAttribute('aria-keyshortcuts', shortcuts[id]);
  });
  $('score').classList.toggle('note-entry-mode', mode !== 'select');
}
function groupAdvancedNotationControls() {
  const first = $('tuplet-select');
  const parent = first?.parentElement;
  if (!first || !parent || parent.querySelector('.advanced-tools')) return;
  const wrapper = document.createElement('details');
  wrapper.className = 'advanced-tools';
  wrapper.setAttribute('aria-label', 'Advanced notation');
  const summary = document.createElement('summary');
  summary.textContent = 'Advanced';
  wrapper.append(summary);
  parent.insertBefore(wrapper, first);
  ['tuplet-select', 'dynamic-select', 'grace-select', 'accidental-select', 'articulation-select'].forEach((id) => wrapper.appendChild($(id)));
}
function groupScoreMetaControls() {
  const meta = $('score-meta');
  if (!meta || meta.querySelector('.meta-groups')) return;
  const groups = {
    Score: ['time-select', 'key-select', 'add-measure-button', 'delete-measure-button'],
    Notation: [
      'lyric-button',
      'chord-button',
      'rehearsal-button',
      'measure-tempo-button',
      'repeat-start-button',
      'repeat-end-button',
      'navigation-button',
      'volta-button',
      'expression-button',
      'text-style-button',
      'cue-button',
      'note-head-button',
      'fingering-button',
      'string-number-button',
      'technique-button',
      'arpeggio-button',
      'trill-button',
      'glissando-button',
      'cross-staff-button',
      'technique-text-button',
      'ottava-kind',
      'ottava-button',
      'stem-button',
    ],
    Parts: [
      'part-select',
      'staff-select',
      'part-view-button',
      'add-part-button',
      'delete-part-button',
      'add-staff-button',
      'delete-staff-button',
      'rename-part-button',
      'export-part-button',
      'export-part-midi-button',
      'part-group-button',
    ],
    Layout: ['multi-rest-button', 'page-break-button', 'system-break-button'],
    Playback: ['pedal-button', 'midi-input-select', 'midi-input-button', 'midi-input-status'],
  };
  const grouped = new Set(Object.values(groups).flat());
  const container = document.createElement('div');
  container.className = 'meta-groups';
  Object.entries(groups).forEach(([label, ids]) => {
    const elements = ids.map((id) => $(id)).filter(Boolean);
    if (!elements.length) return;
    const details = document.createElement('details');
    details.className = `meta-group meta-group-${label.toLowerCase()}`;
    if (label === 'Score') details.open = true;
    const summary = document.createElement('summary');
    summary.textContent = label;
    details.append(summary, ...elements);
    container.append(details);
  });
  const extra = [...meta.children].filter((element) => !grouped.has(element.id) && !['project-title', 'project-summary', 'tempo-display', 'settings-button'].includes(element.id));
  if (extra.length) {
    const details = document.createElement('details');
    details.className = 'meta-group meta-group-more';
    const summary = document.createElement('summary');
    summary.textContent = 'More';
    details.append(summary, ...extra);
    container.append(details);
  }
  const settings = $('settings-button');
  meta.append(container);
  if (settings) meta.append(settings);
}
function activatePaletteItem(item) {
  if (item.command?.startsWith('accordion:')) return runAccordionAction(item.command.slice('accordion:'.length));
  if (item.command) return dispatchApplicationMenuCommand(item.command);
  const target = $(item.target);
  if (!target || target.disabled) return;
  if (item.target === 'clef-select') {
    if (!currentScore) return;
    return applyCommand({ type: 'set_clef', part_index: activePartIndex, staff_index: Number($('staff-select')?.value || 0), clef: item.value }, 'SetClef').catch((error) =>
      uiAlert(`Clef could not be changed: ${userFacingError(error)}`),
    );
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
  if (summary) summary.textContent = snapshot.selected ? snapshot.label : LANGUAGE_COPY[language]?.propertyHelp || 'Select a note or rest to edit its properties.';
  const status = $('selection-status');
  if (status) status.textContent = selectedRange ? `Measures ${selectedRange[0] + 1}–${selectedRange[1] + 1}` : snapshot.selected ? snapshot.label : 'No selection';
  const editor = $('selection-properties-editor');
  if (!editor) return;
  editor.querySelectorAll('input, select, button').forEach((control) => {
    control.disabled = !snapshot.selected;
  });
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
  await attempt('Property could not be changed', () => applyCommand(command, `Properties:${property}`));
}
function installSelectionAwareProperties(panel) {
  panel.className = 'sidebar-panel sidebar-properties hidden';
  panel.innerHTML =
    '<div class="sidebar-panel-heading"><strong>Properties</strong><span>F8</span></div><p id="selection-properties-summary" class="sidebar-help">Select a note or rest to edit its properties.</p><section id="selection-properties-editor" class="property-section"><h2>Selection</h2><label>Duration<select id="property-duration"><option value="sixtyfourth">64th</option><option value="thirtysecond">32nd</option><option value="sixteenth">16th</option><option value="eighth">Eighth</option><option value="quarter">Quarter</option><option value="half">Half</option><option value="whole">Whole</option></select></label><label class="check-row"><input id="property-dot" type="checkbox" /> Dotted</label><label>Dynamic<select id="property-dynamic"><option value="">None</option><option value="P">p</option><option value="Mp">mp</option><option value="Mf">mf</option><option value="F">f</option><option value="Sfz">sfz</option></select></label><label>Stem<select id="property-stem"><option value="auto">Auto</option><option value="up">Up</option><option value="down">Down</option></select></label><label>Fingering<input id="property-fingering" type="number" min="0" max="5" /></label><label>String number<input id="property-string-number" type="number" min="1" max="12" /></label></section><section class="property-section property-score"><h2>Score</h2><div id="property-score-controls"></div><button id="property-score-settings" class="quiet">Score properties…</button><button id="property-page-settings" class="quiet">Page settings…</button><button id="property-text-style" class="quiet">Text style…</button><button id="property-history" class="quiet">Edit history</button></section>';
  const bindings = { 'property-duration': 'duration', 'property-dynamic': 'dynamic', 'property-stem': 'stem', 'property-fingering': 'fingering', 'property-string-number': 'string-number' };
  Object.entries(bindings).forEach(([id, property]) => $(id).addEventListener('change', () => applySelectionProperty(property, $(id).value)));
  $('property-dot').addEventListener('change', () => applySelectionProperty('dot', $('property-dot').checked));
  [
    ['property-score-settings', 'settings-button'],
    ['property-page-settings', 'page-layout-apply'],
    ['property-text-style', 'text-style-button'],
    ['property-history', 'history-button'],
  ].forEach(([source, target]) => $(source)?.addEventListener('click', () => (target === 'page-layout-apply' ? openPageSettings() : $(target)?.click())));
  refreshSelectionProperties();
}
function buildNoteInputButtons() {
  const model = window.AcordeNoteInputToolbar;
  const groups = { duration: [], accidentals: [], articulations: [], rhythm: [] };
  if (!model) return groups;
  const make = (definition, html, onClick, extraClass = '') => {
    const button = document.createElement('button');
    button.type = 'button';
    button.id = definition.id;
    button.className = `tool ni-button ${extraClass}`.trim();
    button.innerHTML = html;
    button.dataset.sourceLabel = definition.label;
    button.addEventListener('click', onClick);
    return button;
  };
  const cluster = (id, label, children) => {
    const element = document.createElement('div');
    element.id = id;
    element.className = 'ni-cluster';
    element.setAttribute('role', 'group');
    element.dataset.sourceLabel = label;
    element.append(...children);
    return element;
  };
  const durations = model.DURATIONS.map((definition) => {
    const button = make(definition, model.durationIcon(definition), () => dispatchApplicationMenuCommand(definition.command), 'duration-button');
    button.dataset.duration = definition.value;
    return button;
  });
  groups.duration.push(
    cluster('duration-buttons', 'Durations', durations),
    make(model.DOT, model.icon('dot'), () => dispatchApplicationMenuCommand(model.DOT.command), 'dot-button'),
  );
  groups.rhythm.push(
    make(model.TUPLET, model.icon('triplet'), () => {
      const source = $('tuplet-select');
      if (!selectedAddress) {
        if (source) source.value = source.value === model.TUPLET.value ? '' : model.TUPLET.value;
        syncNoteInputToolbar();
        return;
      }
      if (source?.value === model.TUPLET.value) applyTupletValue('clear');
      else dispatchApplicationMenuCommand(model.TUPLET.command);
    }),
  );
  const accidentals = model.ACCIDENTALS.map((definition) => make(definition, model.icon(definition.icon), () => dispatchApplicationMenuCommand(definition.command), 'accidental-button'));
  const articulations = model.ARTICULATIONS.map((definition) =>
    make(
      definition,
      model.icon(definition.icon),
      () => {
        const select = $('articulation-select');
        if (!select) return;
        select.value = definition.value;
        select.dispatchEvent(new Event('change', { bubbles: true }));
      },
      'articulation-button',
    ),
  );
  groups.accidentals.push(cluster('accidental-buttons', 'Accidentals', accidentals));
  groups.articulations.push(cluster('articulation-buttons', 'Articulations', articulations));
  groups.rhythm.push(make(model.FLIP, model.icon('flip'), () => dispatchApplicationMenuCommand(model.FLIP.command)));
  ['duration-select', 'dot-toggle', 'tuplet-select'].forEach((id) => $(id)?.addEventListener('change', syncNoteInputToolbar));
  return groups;
}
function relabelNoteInputToolbar() {
  const model = window.AcordeNoteInputToolbar;
  if (!model) return;
  const registry = window.AcordeCommandRegistry;
  const mac = /Mac/i.test(navigator.platform || '');
  const binding = (definition) => (definition.command && registry?.shortcutsForCommand(definition.command, shortcutOverrides)?.[0]) || null;
  const apply = (button, definition, name) => {
    const shortcut = binding(definition);
    button.title = model.tooltip({ label: name }, 'en', mac, shortcut ? registry.shortcutLabel(shortcut, mac ? 'darwin' : 'default') : '');
    const aria = model.ariaKeyShortcut(shortcut, mac);
    if (aria) button.setAttribute('aria-keyshortcuts', aria);
    else button.removeAttribute('aria-keyshortcuts');
  };
  [...model.DURATIONS, model.DOT, ...model.ACCIDENTALS, model.TUPLET, model.FLIP, ...model.ARTICULATIONS].forEach((definition) => {
    const button = $(definition.id);
    if (!button) return;
    const name = model.label(definition.label, language);
    button.setAttribute('aria-label', name);
    apply(button, definition, name);
  });
  document.querySelectorAll('.ni-cluster').forEach((element) => element.setAttribute('aria-label', model.label(element.dataset.sourceLabel, language)));
  const copy = LANGUAGE_COPY[language] || LANGUAGE_COPY.en;
  model.TOOLS.forEach((definition) => {
    const button = $(definition.id);
    if (!button) return;
    const name = copy[definition.copyKey] || LANGUAGE_COPY.en[definition.copyKey] || definition.copyKey;
    const hiddenName = document.createElement('span');
    hiddenName.className = 'visually-hidden';
    hiddenName.textContent = name;
    button.innerHTML = model.icon(definition.icon);
    button.append(hiddenName);
    button.classList.add('ni-button', 'ni-tool');
    apply(button, definition, name);
  });
  document.querySelectorAll('#toolbar-config-list input').forEach((input) => {
    const text = input.nextSibling;
    if (text?.nodeType === Node.TEXT_NODE) text.textContent = ` ${model.label(model.TOOLBAR_LABELS[input.value] || input.value, language)}`;
  });
}
function syncNoteInputToolbar() {
  const model = window.AcordeNoteInputToolbar;
  if (!model) return;
  const state = model.pressedState({ duration: $('duration-select')?.value, dotted: $('dot-toggle')?.checked, tuplet: $('tuplet-select')?.value });
  const press = (element, on) => {
    if (!element) return;
    element.classList.toggle('active', on);
    element.setAttribute('aria-pressed', String(on));
  };
  document.querySelectorAll('.duration-button').forEach((button) => press(button, button.dataset.duration === state.duration));
  press($('dot-button'), state.dot);
  press($('tuplet-button'), state.triplet);
}
