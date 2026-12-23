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
  const item = currentScore?.parts?.[address.part]?.staves?.[address.staff]?.measures?.[address.measure]?.voices?.[address.voice]?.[address.note];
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
    $('score')
      .querySelectorAll('[data-acorde-kind="measure"]')
      .forEach((item) => item.classList.toggle('acorde-range', Number(item.dataset.measure) === measure));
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
    const part = Number(marker.dataset.part);
    const staff = Number(marker.dataset.staff);
    const measure = Number(marker.dataset.measure);
    const measureCount = currentScore.parts?.[part]?.staves?.[staff]?.measures?.length || 0;
    const row = Math.floor(measure / measuresPerSystem);
    const area = window.AcordeRenderPolicy.measureHitArea(measure, measureCount, measuresPerSystem, staffBounds.get(`${part}:${staff}:${row}`));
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
function sanitizedScoreSvg(svg) {
  const parsed = new DOMParser().parseFromString(String(svg), 'image/svg+xml');
  const root = parsed.documentElement;
  if (root.localName !== 'svg' || parsed.querySelector('parsererror')) throw new Error('Rendered score is not valid SVG');
  root.querySelectorAll('script, foreignObject, iframe, object, embed, audio, video, image, a, animate, animateMotion, animateTransform, set').forEach((element) => element.remove());
  root.querySelectorAll('*').forEach((element) =>
    [...element.attributes].forEach((attribute) => {
      const name = attribute.name.toLowerCase();
      const value = attribute.value.trim();
      if (name.startsWith('on') || ((name === 'href' || name === 'xlink:href') && !value.startsWith('#'))) element.removeAttribute(attribute.name);
    }),
  );
  return document.importNode(root, true);
}
function updateRenderedScore(svg) {
  updateEngineIndicator('ready');
  $('score').replaceChildren(sanitizedScoreSvg(svg));
  const interactiveSvg = $('score').querySelector('svg');
  if (interactiveSvg) {
    interactiveSvg.setAttribute('role', 'group');
    interactiveSvg.setAttribute('aria-label', interactiveSvg.querySelector('title')?.textContent || 'Editable score');
  }
  installMeasureHitAreas();
  playbackNoteByAddress.clear();
  highlightedPlaybackNote = null;
  highlightedPlaybackAddress = null;
  refreshSelectionActions();
  applyPartView();
  renderNavigator();
  renderTimeline();
  renderDocumentTabs();
  $('score')
    .querySelectorAll('[data-acorde-kind="note"]')
    .forEach((note) => {
      playbackNoteByAddress.set(note.dataset.noteAddr, note);
      note.setAttribute('tabindex', '0');
      note.setAttribute('role', 'button');
      note.setAttribute('aria-label', `Score note, measure ${Number(note.dataset.measure) + 1}, voice ${Number(note.dataset.voice) + 1}, note ${Number(note.dataset.note) + 1}`);
      note.addEventListener('click', async (event) => {
        const address = ['part', 'staff', 'measure', 'voice', 'note'].reduce((value, key) => ({ ...value, [key]: Number(note.dataset[key]) }), {});
        window.dispatchEvent(new CustomEvent('score-note-click', { detail: address }));
        if (toolMode === 'tie') {
          try {
            await applyCommand(
              { type: 'toggle_tie', part_index: address.part, staff_index: address.staff, measure_index: address.measure, voice: address.voice, note_index: address.note },
              'ToggleTie',
            );
          } catch (error) {
            uiAlert(`タイを変更できませんでした: ${userFacingError(error)}`);
          }
          return;
        }
        if (toolMode === 'slur') {
          if (!slurStart) {
            slurStart = address;
            selectRenderedNote(note);
            return;
          }
          try {
            await applyCommand({ type: 'toggle_slur', start: slurStart, end: address }, 'ToggleSlur');
            slurStart = null;
          } catch (error) {
            uiAlert(`スラーを変更できませんでした: ${userFacingError(error)}`);
          }
          return;
        }
        if (toolMode === 'hairpin') {
          if (!hairpinStart) {
            hairpinStart = address;
            selectRenderedNote(note);
            return;
          }
          if (
            hairpinStart.part !== address.part ||
            hairpinStart.staff !== address.staff ||
            hairpinStart.measure !== address.measure ||
            hairpinStart.voice !== address.voice ||
            hairpinStart.note >= address.note
          ) {
            hairpinStart = address;
            selectRenderedNote(note);
            return;
          }
          try {
            await applyCommand(
              {
                type: 'add_hairpin',
                part_index: address.part,
                staff_index: address.staff,
                measure_index: address.measure,
                voice: address.voice,
                start_note_idx: hairpinStart.note,
                end_note_idx: address.note,
                kind: $('hairpin-kind').value,
              },
              'AddHairpin',
            );
            hairpinStart = null;
          } catch (error) {
            uiAlert(`ヘアピンを変更できませんでした: ${userFacingError(error)}`);
          }
          return;
        }
        if (toolMode === 'ottava') {
          if (!ottavaStart) {
            ottavaStart = address;
            selectRenderedNote(note);
            return;
          }
          if (
            ottavaStart.part !== address.part ||
            ottavaStart.staff !== address.staff ||
            ottavaStart.measure !== address.measure ||
            ottavaStart.voice !== address.voice ||
            ottavaStart.note >= address.note
          ) {
            ottavaStart = address;
            selectRenderedNote(note);
            return;
          }
          const start = ottavaStart;
          const selectedKind = $('ottava-kind').value;
          const clearing = selectedKind === 'clear';
          try {
            await applyCommand(
              {
                type: 'batch',
                label: clearing ? 'ClearOttava' : 'SetOttava',
                commands: [
                  {
                    type: 'set_ottava',
                    part_index: start.part,
                    staff_index: start.staff,
                    measure_index: start.measure,
                    voice: start.voice,
                    note_index: start.note,
                    ottava_start: clearing ? null : selectedKind,
                    ottava_end: false,
                  },
                  {
                    type: 'set_ottava',
                    part_index: address.part,
                    staff_index: address.staff,
                    measure_index: address.measure,
                    voice: address.voice,
                    note_index: address.note,
                    ottava_start: null,
                    ottava_end: clearing ? false : true,
                  },
                ],
              },
              clearing ? 'ClearOttava' : 'SetOttava',
            );
            ottavaStart = null;
          } catch (error) {
            uiAlert(`オッターヴァを変更できませんでした: ${userFacingError(error)}`);
          }
          return;
        }
        if (toolMode === 'pedal') {
          if (!pedalStart) {
            pedalStart = address;
            selectRenderedNote(note);
            return;
          }
          if (
            pedalStart.part !== address.part ||
            pedalStart.staff !== address.staff ||
            pedalStart.measure !== address.measure ||
            pedalStart.voice !== address.voice ||
            pedalStart.note >= address.note
          ) {
            pedalStart = address;
            selectRenderedNote(note);
            return;
          }
          try {
            await applyCommand(
              {
                type: 'add_pedal',
                part_index: address.part,
                staff_index: address.staff,
                measure_index: address.measure,
                voice: address.voice,
                start_note_idx: pedalStart.note,
                end_note_idx: address.note,
              },
              'AddPedal',
            );
            pedalStart = null;
          } catch (error) {
            uiAlert(`ペダルを変更できませんでした: ${userFacingError(error)}`);
          }
          return;
        }
        selectRenderedNote(note, event.shiftKey);
      });
      note.addEventListener('keydown', (event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          selectRenderedNote(note, event.shiftKey);
        } else if (event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10')) {
          event.preventDefault();
          showScoreContextMenuForTarget(note);
        }
      });
    });
  const addAtMeasure = async (measure, event) => {
    if (toolMode === 'select') return;
    event.stopPropagation();
    if (!currentScore) return;
    const part = Number(measure.dataset.part);
    const staff = Number(measure.dataset.staff);
    const measureIndex = Number(measure.dataset.measure);
    const voices = currentScore.parts?.[part]?.staves?.[staff]?.measures?.[measureIndex]?.voices || [];
    const voiceIndex = Math.min(activeVoiceIndex, Math.max(0, voices.length - 1));
    const voice = voices[voiceIndex] || [];
    const isRest = toolMode === 'rest';
    const bounds = measure.getBoundingClientRect();
    const ratio = bounds.width ? Math.max(0, Math.min(1, (event.clientX - bounds.left) / bounds.width)) : 0;
    const position = Math.round(ratio * voice.length);
    const tuple = $('tuplet-select').value ? $('tuplet-select').value.split(':').map(Number) : null;
    const command = {
      type: 'add_note',
      part_index: part,
      staff_index: staff,
      measure_index: measureIndex,
      voice: voiceIndex,
      position,
      pitch: isRest ? null : { step: 'C', octave: 4, alter: 0 },
      duration: engineDuration($('duration-select').value),
      dot_count: $('dot-toggle').checked ? 1 : 0,
      is_rest: isRest,
      tuplet: tuple ? { actual_notes: tuple[0], normal_notes: tuple[1] } : null,
    };
    try {
      await applyCommand(command, isRest ? 'AddRest' : 'AddNote');
    } catch (error) {
      uiAlert(`入力できませんでした: ${userFacingError(error)}`);
    }
  };
  const measureHitAreas = [...$('score').querySelectorAll('.acorde-measure-hit-area')];
  measureHitAreas.forEach((measure) => {
    measure.setAttribute('tabindex', '0');
    measure.setAttribute('role', 'button');
    measure.setAttribute('aria-label', `Measure ${Number(measure.dataset.measure) + 1}`);
    measure.addEventListener('keydown', (event) => {
      if (event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10')) {
        event.preventDefault();
        showScoreContextMenuForTarget(measure);
      }
    });
    measure.addEventListener('click', (event) => addAtMeasure(measure, event));
  });
  interactiveSvg?.addEventListener('click', (event) => {
    if (toolMode === 'select' || event.target.closest?.('[data-acorde-kind="note"], [data-acorde-kind="rest"], .acorde-measure-hit-area')) return;
    const measure = measureHitAreas.find((candidate) => {
      const bounds = candidate.getBoundingClientRect();
      return event.clientX >= bounds.left && event.clientX <= bounds.right && event.clientY >= bounds.top && event.clientY <= bounds.bottom;
    });
    if (measure) void addAtMeasure(measure, event);
  });
  $('score')
    .querySelectorAll('[data-acorde-kind="measure-text"]')
    .forEach((text) => {
      text.setAttribute('tabindex', '0');
      text.setAttribute('role', 'button');
      text.addEventListener('keydown', (event) => {
        if (event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10')) {
          event.preventDefault();
          showScoreContextMenuForTarget(text);
        }
      });
    });
  const scoreElement = $('score');
  if (scoreElement.dataset.contextMenuBound !== 'true')
    scoreElement.addEventListener('contextmenu', (event) => {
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
function commitRenderedScore(svg) {
  return renderCoordinator.commit(svg, updateRenderedScore);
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
