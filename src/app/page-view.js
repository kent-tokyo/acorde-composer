// The page view: the score laid out on print pages, exactly as the PDF has it.

// Engraving costs about 30 ms a measure and staff on a dense score, so longer
// scores open in the faster continuous view until the user picks otherwise.
const PAGE_VIEW_LIMIT = 200;
let scoreViewChosen = false;

function chooseScoreView() {
  scoreViewChosen = true;
}
// Also picks the view for `score`, which decides how wide the drawing is.
function wantsPageView(score = currentScore) {
  const select = $('score-view-mode');
  if (!select || !score) return false;
  if (!scoreViewChosen) {
    const staffMeasures = score.parts.reduce((total, part) => total + part.staves.reduce((sum, staff) => sum + staff.measures.length, 0), 0);
    select.value = staffMeasures <= PAGE_VIEW_LIMIT ? 'page' : 'continuous';
    document.querySelector('.score-area')?.classList.toggle('continuous-view', select.value === 'continuous');
  }
  return select.value === 'page';
}
// Resolves to the page SVGs, or null when the continuous view should draw
// instead (chosen, or a score the print engraver cannot lay out).
async function renderPageView() {
  if (!wantsPageView()) return null;
  const sizes = { a4: 'A4', letter: 'Letter', compact: 'A5' };
  const margins = { standard: 0.4, narrow: 0.2, wide: 0.7 };
  try {
    return await window.acorde.renderCurrentPages({
      pageSize: sizes[$('page-preset')?.value] || 'A4',
      landscape: $('page-orientation')?.value === 'landscape',
      margin: margins[$('page-margin')?.value] || 0.4,
    });
  } catch (error) {
    console.warn(`page view unavailable: ${userFacingError(error)}`);
    return null;
  }
}
// The app starts on a real, empty score, so the first click can already edit.
async function showStartingScore() {
  try {
    const result = await window.acorde.newScore('piano', { measures: 16 });
    // A file opened or a draft restored in the meantime wins.
    if (currentScore) return;
    currentDocumentId = result.documentId;
    currentScore = result.score;
    updateScoreHeader();
    // Named before drawing: a file can be opened while the pages are engraved.
    $('file-name').textContent = 'Untitled score';
    await renderAndUpdateCurrentScore();
  } catch (error) {
    console.warn(`starting score unavailable: ${userFacingError(error)}`);
  }
}
// Print pages carry no click areas, so each measure gets one from its staff
// lines: from its left edge to the next measure's (or the end of the staff).
function installPageHitAreas() {
  $('score')
    .querySelectorAll(':scope > svg')
    .forEach((page) => {
      if (page.querySelector('.acorde-measure-hit-area')) return;
      const staves = [...page.querySelectorAll('.acorde-staff')].map((staff) => {
        const lines = [...staff.querySelectorAll(':scope > .acorde-staff-line')];
        const ys = lines.map((line) => Number(line.getAttribute('y1')));
        return { x1: Number(lines[0]?.getAttribute('x1')), x2: Number(lines[0]?.getAttribute('x2')), top: Math.min(...ys), bottom: Math.max(...ys), measures: [] };
      });
      // Measures come system by system, as the staves do. An empty bar draws
      // nothing, so its place is counted, not measured: each time a staff's
      // bars start again further left, that staff is on the next system.
      const markers = [...page.querySelectorAll('g[data-acorde-kind="measure"]')];
      const lanes = [...new Set(markers.map((marker) => `${marker.dataset.part}:${marker.dataset.staff}`))];
      const reached = new Map();
      markers.forEach((marker) => {
        const lane = `${marker.dataset.part}:${marker.dataset.staff}`;
        const left = Number(marker.dataset.printMeasureLeft);
        const last = reached.get(lane) || { system: 0, left: -Infinity };
        const system = left <= last.left ? last.system + 1 : last.system;
        reached.set(lane, { system, left });
        staves[system * lanes.length + lanes.indexOf(lane)]?.measures.push({ marker, left });
      });
      staves.forEach((staff) => {
        staff.measures.sort((a, b) => a.left - b.left);
        staff.measures.forEach(({ marker, left }, index) => {
          const area = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
          area.setAttribute('class', 'acorde-measure-hit-area');
          for (const [name, value] of Object.entries({ 'data-acorde-kind': 'measure', 'data-part': marker.dataset.part, 'data-staff': marker.dataset.staff, 'data-measure': marker.dataset.measure }))
            area.setAttribute(name, value);
          const space = (staff.bottom - staff.top) / 4;
          area.setAttribute('x', String(left));
          area.setAttribute('y', String(staff.top - space * 2));
          area.setAttribute('width', String((staff.measures[index + 1]?.left ?? staff.x2) - left));
          area.setAttribute('height', String(staff.bottom - staff.top + space * 4));
          area.setAttribute('fill', 'transparent');
          area.setAttribute('pointer-events', 'all');
          marker.parentNode.insertBefore(area, marker);
        });
      });
    });
}
