// Measure selection, navigator, timeline and document tabs.
function syncSelectionPlaybackControl() {
  const button = $('selection-play-button');
  if (!button) return;
  button.disabled = !selectedRange;
  button.title = selectedRange ? `Play measures ${selectedRange[0] + 1}–${selectedRange[1] + 1}` : 'Select a measure range first';
}
function activeMeasures() {
  return currentScore?.parts?.[activePartIndex]?.staves?.[Number($('staff-select')?.value || 0)]?.measures || [];
}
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
  const messages = {
    en: 'Select Section needs Acorde section-break data. Tracking: acorde#79.',
    ja: '「セクションを選択」にはAcordeのsection breakデータが必要です。追跡: acorde#79。',
    zh: '“选择段落”需要 Acorde 提供 section break 数据。跟踪：acorde#79。',
  };
  await uiAlert(messages[language] || messages.en);
}
function selectAllMeasures() {
  const measures = activeMeasures();
  if (!Array.isArray(measures) || measures.length === 0) return;
  selectedRange = [0, measures.length - 1];
  $('score')
    ?.querySelectorAll('[data-acorde-kind="measure"]')
    .forEach((measure) => measure.classList.toggle('acorde-range', Number(measure.dataset.measure) <= selectedRange[1]));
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
    const error =
      language === 'ja'
        ? `1〜${measures.length}の小節番号、または昇順の範囲を入力してください。`
        : language === 'zh'
          ? `请输入 1–${measures.length} 之间的小节号或升序范围。`
          : `Enter a measure number from 1 to ${measures.length}, or an ascending range.`;
    await uiAlert(error);
    return;
  }
  selectMeasureRange(...range);
}
function renderNavigator() {
  const panel = $('navigator-panel');
  const measuresNode = $('navigator-measures');
  const summary = $('navigator-summary');
  const input = $('navigator-measure-input');
  if (!panel || !measuresNode || !summary || !input) return;
  const measures = activeMeasures();
  const selected = selectedRange?.[0] ?? selectedAddress?.measure ?? 0;
  input.max = String(Math.max(1, measures.length));
  input.value = String(Math.min(Math.max(1, selected + 1), Math.max(1, measures.length)));
  if (!measures.length) {
    summary.textContent = 'Open a score to navigate measures.';
    measuresNode.replaceChildren();
    return;
  }
  summary.textContent = selectedRange ? `Measures ${selectedRange[0] + 1}–${selectedRange[1] + 1} of ${measures.length}` : `Measure ${selected + 1} of ${measures.length}`;
  const pages = window.AcordeMuseScoreShell.navigatorPages(measures.length, selected, 8);
  measuresNode.replaceChildren(
    ...pages.map((page) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'navigator-page';
      button.classList.toggle('active', page.active);
      button.title = `Page ${page.page}, measures ${page.start + 1}–${page.end + 1}`;
      button.setAttribute('aria-label', button.title);
      const paper = document.createElement('span');
      paper.className = 'navigator-page-paper';
      paper.setAttribute('aria-hidden', 'true');
      const systems = Math.max(1, Math.ceil((page.end - page.start + 1) / 4));
      paper.replaceChildren(...Array.from({ length: systems }, () => Object.assign(document.createElement('span'), { className: 'navigator-system-line' })));
      const label = document.createElement('span');
      label.className = 'navigator-page-label';
      label.textContent = `${page.page} · ${page.start + 1}–${page.end + 1}`;
      button.append(paper, label);
      button.addEventListener('click', () => selectMeasureRange(page.start, page.start));
      return button;
    }),
  );
}
function renderTimeline() {
  const host = $('timeline-content');
  if (!host) return;
  const rows = window.AcordeMuseScoreShell.timelineRows(currentScore);
  if (!rows.length) {
    host.replaceChildren(Object.assign(document.createElement('p'), { className: 'muted', textContent: 'Open a score to view its timeline.' }));
    return;
  }
  host.replaceChildren(
    ...rows.map((row) => {
      const item = document.createElement('div');
      item.className = 'timeline-row';
      const label = document.createElement('button');
      label.type = 'button';
      label.className = 'timeline-part';
      label.textContent = row.label;
      label.addEventListener('click', () => {
        activePartIndex = row.partIndex;
        const selector = $('part-select');
        if (selector) selector.value = String(row.partIndex);
        partViewOnly = true;
        applyPartView();
        renderDocumentTabs();
      });
      const measures = document.createElement('div');
      measures.className = 'timeline-measures';
      measures.replaceChildren(
        ...Array.from({ length: row.measureCount }, (_, index) => {
          const button = document.createElement('button');
          button.type = 'button';
          button.className = 'timeline-measure';
          button.textContent = String(index + 1);
          button.classList.toggle('active', selectedRange ? index >= selectedRange[0] && index <= selectedRange[1] : selectedAddress?.part === row.partIndex && selectedAddress?.measure === index);
          button.addEventListener('click', () => {
            activePartIndex = row.partIndex;
            selectMeasureRange(index, index);
          });
          return button;
        }),
      );
      item.append(label, measures);
      return item;
    }),
  );
}
function renderDocumentTabs() {
  const host = $('score-document-tabs');
  if (!host) return;
  const parts = Array.isArray(currentScore?.parts) ? currentScore.parts : [];
  const definitions = [{ label: 'Full score', partIndex: null }, ...parts.map((part, index) => ({ label: String(part?.name || `Part ${index + 1}`), partIndex: index }))];
  host.replaceChildren(
    ...definitions.map((definition) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'score-document-tab';
      button.textContent = definition.label;
      const active = definition.partIndex === null ? !partViewOnly : partViewOnly && definition.partIndex === activePartIndex;
      button.classList.toggle('active', active);
      button.setAttribute('aria-selected', String(active));
      button.addEventListener('click', () => {
        partViewOnly = definition.partIndex !== null;
        if (definition.partIndex !== null) activePartIndex = definition.partIndex;
        const selector = $('part-select');
        if (selector) selector.value = String(activePartIndex);
        applyPartView();
        renderDocumentTabs();
      });
      return button;
    }),
  );
}
function navigateSelection(direction, edge = null, extendRange = false) {
  const rendered = [...$('score').querySelectorAll('[data-acorde-kind="note"]')];
  if (!rendered.length) return;
  const current = selectedAddress
    ? rendered.findIndex(
        (note) =>
          Number(note.dataset.part) === selectedAddress.part &&
          Number(note.dataset.staff) === selectedAddress.staff &&
          Number(note.dataset.measure) === selectedAddress.measure &&
          Number(note.dataset.voice) === selectedAddress.voice &&
          Number(note.dataset.note) === selectedAddress.note,
      )
    : -1;
  const next = edge === 'first' ? 0 : edge === 'last' ? rendered.length - 1 : Math.max(0, Math.min(rendered.length - 1, (current < 0 ? (direction > 0 ? -1 : rendered.length) : current) + direction));
  selectRenderedNote(rendered[next], extendRange);
}
