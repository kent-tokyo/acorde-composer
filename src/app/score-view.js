// Rendering the score and everything bound to the rendered SVG.
function updateScoreHeader() {
  if (!currentScore) return;
  const title = currentScore.metadata?.title || 'Untitled score';
  const tempo = currentScore.settings?.tempo_bpm || 120;
  const measures = currentScore.parts?.[0]?.staves?.[0]?.measures?.length || 0;
  const time = currentScore.settings?.time_signature || { numerator: 4, denominator: 4 };
  const partName = currentScore.parts?.[activePartIndex]?.name || 'Piano';
  $('project-title').textContent = title;
  const partCount = currentScore.parts?.length || 0;
  const staffCount = currentScore.parts?.reduce((sum, part) => sum + (part.staves?.length || 0), 0) || 0;
  $('project-summary').textContent = `${measures} measures · ${partCount} part${partCount === 1 ? '' : 's'} · ${staffCount} staff${staffCount === 1 ? '' : 's'}`;
  $('tempo-display').textContent = `♩ = ${tempo}`;
  $('time-select').value = `${time.numerator}/${time.denominator}`;
  $('key-select').value = String(currentScore.settings?.key_signature?.fifths ?? 0);
  const paperTitle = document.querySelector('.score-header h1');
  if (paperTitle) paperTitle.textContent = title;
  const paperTempo = document.querySelector('.score-header .tempo strong');
  if (paperTempo) paperTempo.textContent = `♩ = ${tempo}`;
  const staffLabel = document.querySelector('.score-paper .staff-label');
  if (staffLabel) staffLabel.textContent = partName;
  const projectCard = document.querySelector('.project-card strong');
  if (projectCard) projectCard.textContent = title;
}
function updateZoom() {
  $('score').style.setProperty('zoom', scoreZoom);
  $('zoom-value').textContent = `${Math.round(scoreZoom * 100)}%`;
  $('zoom-out-button').disabled = scoreZoom <= 0.75;
  $('zoom-in-button').disabled = scoreZoom >= 1.5;
}
function selectRenderedNote(note, extendRange = false) {
  contextTarget = null;
  $('score')
    .querySelectorAll('.acorde-selected')
    .forEach((item) => item.classList.remove('acorde-selected'));
  note.classList.add('acorde-selected');
  note.focus({ preventScroll: true });
  const address = ['part', 'staff', 'measure', 'voice', 'note'].reduce((value, key) => ({ ...value, [key]: Number(note.dataset[key]) }), {});
  if (extendRange && selectedAddress && selectedAddress.part === address.part && selectedAddress.staff === address.staff) {
    selectedRange = [Math.min(selectedAddress.measure, address.measure), Math.max(selectedAddress.measure, address.measure)];
    $('score')
      .querySelectorAll('[data-acorde-kind="measure"]')
      .forEach((measure) => measure.classList.toggle('acorde-range', Number(measure.dataset.measure) >= selectedRange[0] && Number(measure.dataset.measure) <= selectedRange[1]));
  } else if (!extendRange) selectedRange = null;
  selectedAddress = address;
  refreshSelectionActions();
  activeVoiceIndex = address.voice;
  const voiceSelector = $('voice-select');
  if (voiceSelector) {
    refreshVoiceSelector();
    voiceSelector.value = String(activeVoiceIndex);
  }
  const staffSelector = $('staff-select');
  if (staffSelector) {
    staffSelector.value = String(address.staff);
  }
  const item = noteAt(address);
  if (item) {
    $('duration-select').value = String(item.duration || 'quarter').toLowerCase();
    $('dot-toggle').checked = Number(item.dot_count || 0) > 0;
    $('tuplet-select').value = item.tuplet ? `${item.tuplet.actual_notes}:${item.tuplet.normal_notes}` : '';
    syncNoteInputToolbar();
    $('dynamic-select').value = item.dynamic || '';
    $('grace-select').value = item.is_grace ? (item.grace_slash ? 'acciaccatura' : 'appoggiatura') : '';
  }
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
// The size the editor will draw `score` at once it is on screen. Switching the
// view for it resizes the paper, which must not redraw the score still shown.
function openedRenderOptions(score) {
  wantsPageView(score);
  const options = currentRenderOptions();
  viewportRenderWidth = options.width;
  return options;
}
async function renderCurrentScore() {
  const pages = await renderPageView();
  if (pages) return pages;
  const options = currentRenderOptions();
  options.base = shownScore?.root.isConnected ? shownScore.revision : null;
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
    $('score')
      .querySelectorAll('[data-acorde-kind="measure"]')
      .forEach((item) => item.classList.toggle('acorde-range', Number(item.dataset.measure) === measure));
    contextTarget = { kind, part, staff, measure, ...(kind === 'measure-text' ? { textIndex: Number(target.dataset.textIndex) } : {}) };
    syncSelectionPlaybackControl();
  }
  const measureCount = currentScore.parts?.[contextTarget.part]?.staves?.[contextTarget.staff]?.measures?.length || 0;
  window.acorde.showScoreContextMenu?.({ hasScore: true, kind, canDelete: kind !== 'measure' || measureCount > 1, shortcutOverrides });
}
// The continuous drawing on screen, so the next one can be applied as changes:
// `nodes` are the score group's elements in the engine's order.
let shownScore = null;
// The print pages on screen, as the engine sent them.
let shownPages = [];
const SVG_NS = 'http://www.w3.org/2000/svg';

function showWholeScore(drawing) {
  const svg = typeof drawing === 'string' ? drawing : drawing.svg;
  $('score').replaceChildren(sanitizedScoreSvg(svg));
  const root = $('score').querySelector(':scope > svg > .acorde-score');
  const nodes = root ? [...root.children] : [];
  // A removed element would shift every later index, so only an exact match is patched.
  shownScore = root && drawing.count === nodes.length ? { revision: drawing.revision, root, nodes } : null;
}

// An unchanged page keeps its element, with the click areas already on it.
function showPages(pages) {
  const kept = [...$('score').querySelectorAll(':scope > svg')];
  const elements = pages.map((page, index) => (page === shownPages[index] && kept[index]?.isConnected ? kept[index] : sanitizedScoreSvg(page)));
  for (const element of elements) element.querySelectorAll('.acorde-selected, .acorde-range, .acorde-playing').forEach((item) => item.classList.remove('acorde-selected', 'acorde-range', 'acorde-playing'));
  removeGhostNote();
  $('score').replaceChildren(...elements);
  shownPages = pages;
}

// Puts a rendering's changes on screen and keeps every other element.
function patchScore({ revision, base, head, ops }) {
  if (!shownScore?.root.isConnected || shownScore.revision !== base) return false;
  const { root, nodes } = shownScore;
  const fresh = ops.filter((op) => typeof op === 'string');
  const parsed = sanitizedScoreSvg(`<svg xmlns="${SVG_NS}">${fresh.join('')}</svg>`);
  if (parsed.children.length !== fresh.length) return false;
  const added = [...parsed.children];
  let used = 0;
  const next = [];
  for (const op of ops) {
    if (typeof op === 'string') next.push(added[used++]);
    else for (let index = op[0]; index < op[0] + op[1]; index += 1) next.push(nodes[index]);
  }
  removeGhostNote();
  root.querySelectorAll(':scope > .acorde-measure-hit-area').forEach((area) => area.remove());
  root.querySelectorAll('.acorde-selected, .acorde-range, .acorde-playing').forEach((element) => element.classList.remove('acorde-selected', 'acorde-range', 'acorde-playing'));
  let cursor = root.firstChild;
  for (const node of next) {
    if (node === cursor) cursor = cursor.nextSibling;
    else root.insertBefore(node, cursor);
  }
  while (cursor) {
    const following = cursor.nextSibling;
    cursor.remove();
    cursor = following;
  }
  // The new size and title.
  const size = sanitizedScoreSvg(`${head}</svg>`);
  const svg = root.parentNode;
  for (const name of ['width', 'height', 'viewBox']) svg.setAttribute(name, size.getAttribute(name));
  for (const tag of ['title', 'desc']) {
    const element = svg.querySelector(`:scope > ${tag}`);
    if (element) element.textContent = size.querySelector(tag)?.textContent || '';
  }
  shownScore = { revision, root, nodes: next };
  return true;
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
    const part = Number(marker.dataset.part);
    const staff = Number(marker.dataset.staff);
    const measure = Number(marker.dataset.measure);
    const measureCount = currentScore.parts?.[part]?.staves?.[staff]?.measures?.length || 0;
    // The bar's own region says where it is, whatever breaks the score sets.
    const region = marker.querySelector(':scope > .acorde-measure-hit-region');
    const bounds = region && staffBounds.get(`${part}:${staff}:${region.dataset.systemRow}`);
    const row = Math.floor(measure / measuresPerSystem);
    const area = bounds
      ? window.AcordeRenderPolicy.measureHitArea(0, 1, 1, { x: Number(region.getAttribute('x')), width: Number(region.getAttribute('width')), y: bounds.y, height: bounds.height })
      : window.AcordeRenderPolicy.measureHitArea(measure, measureCount, measuresPerSystem, staffBounds.get(`${part}:${staff}:${row}`));
    if (!area) return null;
    const hitArea = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
    hitArea.setAttribute('class', 'acorde-measure-hit-area');
    hitArea.setAttribute('data-acorde-kind', 'measure');
    hitArea.setAttribute('data-part', String(part));
    hitArea.setAttribute('data-staff', String(staff));
    hitArea.setAttribute('data-measure', String(measure));
    hitArea.setAttribute('x', String(area.x));
    hitArea.setAttribute('y', String(area.y));
    hitArea.setAttribute('width', String(area.width));
    hitArea.setAttribute('height', String(area.height));
    hitArea.setAttribute('fill', 'transparent');
    hitArea.setAttribute('pointer-events', 'all');
    return hitArea;
  });
  const fragment = document.createDocumentFragment();
  fragment.append(...hitAreas.filter(Boolean).reverse());
  scoreRoot.insertBefore(fragment, scoreRoot.firstChild);
}
function updateRenderedScore(svg) {
  updateEngineIndicator('ready');
  const paged = Array.isArray(svg);
  if (paged) {
    shownScore = null;
    showPages(svg);
  } else if (!svg.ops) showWholeScore(svg);
  else if (!patchScore(svg)) {
    shownScore = null;
    void renderAndUpdateCurrentScore();
    return;
  }
  document.querySelector('.score-paper')?.classList.toggle('page-view', paged);
  const interactiveSvgs = [...$('score').querySelectorAll(':scope > svg')];
  interactiveSvgs.forEach((interactiveSvg, index) => {
    interactiveSvg.setAttribute('role', 'group');
    interactiveSvg.setAttribute('aria-label', paged ? `Score page ${index + 1}` : interactiveSvg.querySelector('title')?.textContent || 'Editable score');
  });
  if (paged) installPageHitAreas();
  else installMeasureHitAreas();
  playbackNoteByAddress.clear();
  highlightedPlaybackNote = null;
  highlightedPlaybackAddress = null;
  refreshSelectionActions();
  applyPartView();
  renderNavigator();
  renderTimeline();
  renderDocumentTabs();
  installNoteInteractions();
  installMeasureInteractions();
  installMeasureTextInteractions();
  installScoreContextMenu();
  syncSelectionPlaybackControl();
  window.dispatchEvent(new Event('score-changed'));
}
// `svg` is the continuous drawing that came with the engine's answer.
function commitRenderedScore(svg) {
  if (wantsPageView()) {
    // The old score must not stay clickable while the pages are engraved.
    $('score').replaceChildren();
    // Pages still being engraved belong to the old score.
    renderCoordinator.invalidate();
    return renderAndUpdateCurrentScore();
  }
  const shown = renderCoordinator.commit(svg, updateRenderedScore);
  viewportRenderWidth = currentRenderOptions().width;
  // Drawn before the score was on screen, which can change the room it has.
  const drawn = Number($('score').querySelector(':scope > svg')?.getAttribute('width'));
  if (drawn !== viewportRenderWidth) return renderAndUpdateCurrentScore();
  return shown;
}
async function renderAndUpdateCurrentScore() {
  return renderCoordinator.render(renderCurrentScore, updateRenderedScore);
}
function syncEditorAfterScoreChange() {
  if (currentScore) mixerState = window.AcordeMixerState.normalize(mixerState, currentScore.parts?.length || 0);
  if (currentScore) saveMixer();
  const selector = $('part-select');
  if (selector && currentScore) {
    const previous = activePartIndex;
    selector.replaceChildren(
      ...currentScore.parts.map((part, index) => {
        const option = document.createElement('option');
        option.value = index;
        option.textContent = part.name || `Part ${index + 1}`;
        return option;
      }),
    );
    activePartIndex = Math.min(previous, Math.max(0, currentScore.parts.length - 1));
    selector.value = String(activePartIndex);
  }
  refreshVoiceSelector();
  refreshStaffSelector();
  applyPartView();
  refreshSelectionProperties();
}
function installAdaptiveViewportRendering() {
  const paper = document.querySelector('.score-paper');
  if (!paper || typeof ResizeObserver !== 'function') return;
  const observer = new ResizeObserver(() => {
    const nextWidth = currentRenderOptions().width;
    if (!currentScore || nextWidth === viewportRenderWidth) return;
    viewportRenderWidth = nextWidth;
    clearTimeout(viewportRenderTimer);
    viewportRenderTimer = setTimeout(async () => {
      try {
        await renderAndUpdateCurrentScore();
      } catch (error) {
        console.error(`adaptive score render failed: ${userFacingError(error)}`);
      }
    }, 120);
  });
  observer.observe(paper);
}
