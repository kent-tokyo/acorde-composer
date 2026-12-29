// Import, export and rendering diagnostics.
function renderOmrReviewQueue() {
  const panel = $('omr-panel');
  if (!panel) return;
  let review = $('omr-review');
  if (!review) {
    review = document.createElement('div');
    review.id = 'omr-review';
    review.className = 'omr-review';
    review.innerHTML =
      '<div class="omr-review-header"><strong>Review queue</strong><select id="omr-review-filter" aria-label="OMR review status"><option value="review">Needs review</option><option value="accepted">Accepted</option><option value="rejected">Rejected</option><option value="corrected">Corrected</option><option value="all">All statuses</option></select></div><p id="omr-review-summary" class="muted">No provider proposal loaded</p><ol id="omr-review-list" class="omr-review-list" aria-label="OMR review items"></ol>';
    panel.append(review);
    $('omr-review-filter').addEventListener('change', renderOmrReviewQueue);
  }
  const list = $('omr-review-list');
  const summary = $('omr-review-summary');
  const status = $('omr-review-filter')?.value || 'review';
  const items = omrReviewItems.filter((item) => status === 'all' || item.status === status);
  summary.textContent = omrReviewProposal ? `${items.length} ${status === 'all' ? 'items' : `${status} items`} · proposal remains unapplied` : 'No provider proposal loaded';
  list.replaceChildren(
    ...items.map((item) => {
      const row = document.createElement('li');
      row.className = 'omr-review-item';
      row.dataset.itemId = item.id;
      const confidence = item.confidence == null ? '—' : `${Math.round(item.confidence * 100)}%`;
      const box = item.sourceBox || {};
      const kind = document.createElement('strong');
      kind.textContent = String(item.kind || 'unknown');
      const statusLabel = document.createElement('span');
      statusLabel.textContent = `${confidence} · ${item.status}`;
      const boundsLabel = document.createElement('small');
      boundsLabel.textContent = `bbox ${box.x},${box.y} ${box.width}×${box.height}`;
      row.append(kind, statusLabel, boundsLabel);
      const actions = document.createElement('div');
      actions.className = 'omr-review-actions';
      for (const action of ['accept', 'reject', 'correct']) {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'quiet';
        button.textContent = action[0].toUpperCase() + action.slice(1);
        button.addEventListener('click', async () => {
          const value = action === 'correct' ? await uiPrompt('Correction value', item.proposal?.value || '') : null;
          const correction = action === 'correct' && value !== null ? { type: 'correction', value: value.trim() } : null;
          if (action === 'correct' && correction === null) return;
          const next = await window.acorde.transitionOmrItem(item, action, correction);
          if (!next) return;
          omrReviewItems = omrReviewItems.map((candidate) => (candidate.id === next.id ? next : candidate));
          renderOmrReviewQueue();
        });
        actions.append(button);
      }
      row.append(actions);
      row.addEventListener('click', (event) => {
        if (event.target.closest('button')) return;
        document.querySelectorAll('.omr-review-item').forEach((candidate) => candidate.classList.remove('selected'));
        row.classList.add('selected');
        row.setAttribute('aria-label', `Selected OMR ${item.kind} at ${box.x},${box.y}`);
        window.dispatchEvent(new CustomEvent('omr-navigation-target', { detail: { id: item.id, sourceBox: box } }));
      });
      return row;
    }),
  );
}
async function loadOmrReviewProposal(proposal) {
  const result = await window.acorde.listOmrReviewItems(proposal, null);
  omrReviewProposal = result.usable ? proposal : null;
  omrReviewItems = result.usable ? result.items : [];
  renderOmrReviewQueue();
  return result;
}
function showDiagnostics(report) {
  if (report?.format === 'pdf' || report?.format === 'print') {
    const config = report.diagnostics?.find((item) => item.code === 'print.page-config')?.preserved_value || '';
    const match = config.match(/^(A4|Letter|A5)\s+(portrait|landscape),\s+margin\s+([0-9.]+)in/);
    if (match) {
      const geometry = window.AcordePrintGeometry.calculate(match[1], match[2], Number(match[3]));
      report = {
        ...report,
        diagnostics: [
          ...(report.diagnostics || []),
          {
            code: 'print.page-geometry',
            severity: geometry.valid ? 'Info' : 'Warning',
            ...(geometry.valid
              ? {
                  preserved_value: `page ${Math.round(geometry.width_points)} × ${Math.round(geometry.height_points)}pt; printable ${Math.round(geometry.content_width_points)} × ${Math.round(geometry.content_height_points)}pt`,
                }
              : { loss_reason: 'page margins leave no printable area' }),
          },
        ],
      };
    }
  }
  lastDiagnosticsReport = report || null;
  const diagnostics = Array.isArray(report?.diagnostics) ? report.diagnostics : [];
  // Layout hints such as positions are expected to be dropped and can number
  // in the hundreds; they come last, as one line, so real losses stay visible.
  const layout = diagnostics.filter((item) => ['musicxml.unsupported-render-attribute', 'mscx.harmony-position'].includes(item?.code));
  const losses = diagnostics.filter((item) => item?.loss_reason && !layout.includes(item)).length;
  const host = $('diagnostics');
  host.classList.toggle('hidden', diagnostics.length === 0);
  host.setAttribute('role', diagnostics.length ? 'status' : 'none');
  const exportButton = $('diagnostics-export');
  host.replaceChildren();
  if (diagnostics.length) {
    const heading = document.createElement('strong');
    heading.textContent = `${String(report?.format || 'score')} · ${diagnostics.length} diagnostic${diagnostics.length > 1 ? 's' : ''}${losses ? ` · ${losses} loss` : ''}`;
    const detail = document.createElement('span');
    detail.textContent = window.AcordeFidelity.summarizeDiagnostics(diagnostics.filter((item) => !layout.includes(item)))
      .map(
        ({ item, count }) =>
          `[${item.severity || 'Info'}] ${item.code || 'unknown'}${count > 1 ? ` ×${count}` : ''}: ${item.loss_reason || `preserved ${item.preserved_value || 'value'}`}${count === 1 && item.source_location ? ` (${item.source_location})` : ''}`,
      )
      .concat(layout.length ? [`レイアウト位置などの指定 ×${layout.length} は引き継ぎません（楽譜の内容は変わりません）`] : [])
      .join(' · ');
    host.append(heading, detail);
  }
  if (exportButton) {
    exportButton.classList.toggle('hidden', diagnostics.length === 0);
    host.append(exportButton);
  }
}
function showSvgGeometryDiagnostics(svg, metadata) {
  const root = svg.match(/<svg\b[^>]*>/i)?.[0] || '';
  const width = root.match(/\bwidth="([^"]+)"/i)?.[1] || 'unknown';
  const height = root.match(/\bheight="([^"]+)"/i)?.[1] || 'unknown';
  const viewBox = root.match(/\bviewBox="([^"]+)"/i)?.[1] || 'unknown';
  const viewBoxValues = viewBox === 'unknown' ? [] : viewBox.trim().split(/[ ,]+/).map(Number);
  const validViewBox = viewBoxValues.length === 4 && viewBoxValues.every(Number.isFinite) && viewBoxValues[2] > 0 && viewBoxValues[3] > 0;
  const dimension = (value) => {
    const match = value.match(/^([0-9]+(?:\.[0-9]+)?)(?:px)?$/i);
    return match ? Number(match[1]) : null;
  };
  const widthValue = dimension(width);
  const heightValue = dimension(height);
  const validDimensions = widthValue != null && heightValue != null && widthValue > 0 && heightValue > 0;
  const complete = width !== 'unknown' && height !== 'unknown' && viewBox !== 'unknown';
  const valid = complete && validDimensions && validViewBox;
  const geometryMessage = valid
    ? `output ${width} × ${height}; viewBox ${viewBox}`
    : complete
      ? 'SVG root geometry is present but invalid; width, height, and viewBox must contain positive numeric values'
      : 'SVG root geometry is incomplete; width, height, and viewBox could not all be read';
  showDiagnostics({
    format: 'svg',
    diagnostics: [
      { code: 'render.svg-geometry', severity: valid ? 'Info' : 'Warning', ...(valid ? { preserved_value: geometryMessage } : { loss_reason: geometryMessage }) },
      { code: 'render.vector-glyphs', severity: 'Info', preserved_value: `embedded vector glyphs; ${metadata.note_count} notes, ${metadata.measure_count} measures` },
      { code: 'render.accessible-text', severity: 'Info', preserved_value: metadata.accessible_text },
    ],
  });
  const bounds = window.AcordePrintGeometry.analyzeSvgBounds(svg);
  const report = lastDiagnosticsReport || { format: 'svg', diagnostics: [] };
  showDiagnostics({
    ...report,
    format: 'svg',
    diagnostics: [
      ...(report.diagnostics || []),
      { code: 'render.clipping', severity: bounds.valid ? 'Info' : 'Warning', ...(bounds.valid ? { preserved_value: bounds.reason } : { loss_reason: bounds.reason }) },
    ],
  });
}
function addComposerAbcExportWarnings(report, score) {
  const next = { ...report, diagnostics: [...(report?.diagnostics || [])] };
  const measures = (score?.parts || []).flatMap((part) => (part.staves || []).flatMap((staff) => staff.measures || []));
  const notes = measures.flatMap((measure) => measure.voices || []).flat();
  const hasUnrepresentableVoices = (score?.parts || []).some(
    (part) => (part.staves || []).length > 1 || (part.staves || []).some((staff) => (staff.measures || []).some((measure) => (measure.voices || []).length > 1)),
  );
  const hasUnrepresentableAnnotations = notes.some(
    (note) =>
      note.articulations?.length ||
      note.dynamic ||
      note.tie_start ||
      note.tie_end ||
      note.tuplet ||
      note.chord_symbol ||
      note.is_grace ||
      note.ottava_start ||
      note.ottava_end ||
      note.lyric ||
      note.pedal_start ||
      note.pedal_end ||
      note.slur_start ||
      note.slur_end ||
      note.arpeggiate ||
      note.technique_text ||
      note.fingering != null ||
      note.string_number != null ||
      (note.note_head && note.note_head !== 'Normal') ||
      note.is_cue ||
      note.trill_line_start ||
      note.trill_line_end,
  );
  const hasUnrepresentableSpanners = notes.some((note) => note.glissando_start || note.glissando_end || note.cross_staff);
  const hasStyledText = measures.some((measure) => measure.texts?.length);
  const hasUnrepresentableMeasureData =
    measures.some(
      (measure) =>
        measure.navigation ||
        measure.volta ||
        measure.expression_text ||
        measure.rehearsal_mark ||
        measure.tempo ||
        measure.time_sig ||
        measure.key_sig ||
        (measure.barline_left && measure.barline_left !== 'Normal') ||
        (measure.barline_right && measure.barline_right !== 'Normal'),
    ) || ['lyricist', 'copyright', 'work_number', 'movement_title'].some((field) => score?.metadata?.[field]);
  if (hasUnrepresentableVoices) next.diagnostics.push({ code: 'composer.abc-lossy-voices', severity: 'Warning', loss_reason: 'ABC export preserves only the first staff and voice of each part' });
  if (hasUnrepresentableAnnotations || hasUnrepresentableMeasureData)
    next.diagnostics.push({
      code: 'composer.abc-lossy-notation',
      severity: 'Warning',
      loss_reason: 'ABC export preserves basic pitch, duration, rest, and chord tones; other notation annotations may be omitted',
    });
  if (hasUnrepresentableSpanners) next.diagnostics.push({ code: 'composer.abc-lossy-spanners', severity: 'Warning', loss_reason: 'ABC export cannot preserve glissando or cross-staff placement' });
  if (hasStyledText)
    next.diagnostics.push({ code: 'composer.abc-lossy-text-styles', severity: 'Warning', loss_reason: 'ABC export cannot preserve MusicXML text styles and measure-level styled text' });
  return next;
}
function renderAiPreview() {
  const list = $('command-preview');
  list.replaceChildren(
    ...aiProposal.commands.map((command) => {
      const item = document.createElement('li');
      const pitch = command.pitch;
      item.textContent = `${command.is_rest ? 'Add rest' : `Add ${pitch.step}${pitch.octave}`} · ${command.duration} · measure ${command.measure_index + 1}, voice ${command.voice + 1}`;
      return item;
    }),
  );
  $('suggestion-count').textContent = `${aiProposal.commands.length} operations · review before apply`;
}
function installPdfRenderDiagnostics() {
  $('pdf-save-button').addEventListener('click', async () => {
    if (!currentScore) return;
    const presets = {
      a4: { width: 1200, staffSize: 10, measuresPerSystem: 4 },
      letter: { width: 1200, staffSize: 10, measuresPerSystem: 4 },
      compact: { width: 900, staffSize: 8, measuresPerSystem: 5 },
      a3: { width: 1600, staffSize: 10, measuresPerSystem: 5 },
    };
    try {
      const metadata = await window.acorde.renderSvgMetadata(currentScore, presets[$('page-preset').value].width, presets[$('page-preset').value]);
      const svg = await window.acorde.renderSvg(currentScore, presets[$('page-preset').value].width, presets[$('page-preset').value]);
      const bounds = window.AcordePrintGeometry.analyzeSvgBounds(svg);
      const report = lastDiagnosticsReport || { format: 'pdf', diagnostics: [] };
      const diagnostics = (report.diagnostics || []).filter((item) => !['render.vector-glyphs', 'render.accessible-text', 'render.clipping'].includes(item.code));
      showDiagnostics({
        ...report,
        format: 'pdf',
        diagnostics: [
          ...diagnostics,
          { code: 'render.vector-glyphs', severity: 'Info', preserved_value: `embedded vector glyphs; ${metadata.note_count} notes, ${metadata.measure_count} measures` },
          { code: 'render.accessible-text', severity: 'Info', preserved_value: metadata.accessible_text },
          { code: 'render.clipping', severity: bounds.valid ? 'Info' : 'Warning', ...(bounds.valid ? { preserved_value: bounds.reason } : { loss_reason: bounds.reason }) },
        ],
      });
    } catch {}
  });
}
function installSingleSvgExport() {
  const previous = $('svg-save-button');
  if (!previous) return;
  const button = previous.cloneNode(true);
  previous.replaceWith(button);
  button.addEventListener('click', async () => {
    if (!currentScore) return;
    const presets = {
      a4: { width: 1200, staffSize: 10, measuresPerSystem: 4 },
      letter: { width: 1200, staffSize: 10, measuresPerSystem: 4 },
      compact: { width: 900, staffSize: 8, measuresPerSystem: 5 },
      a3: { width: 1600, staffSize: 10, measuresPerSystem: 5 },
    };
    const preset = $('page-preset').value;
    await attempt('SVGを書き出せませんでした', async () => {
      const metadata = await window.acorde.renderSvgMetadata(currentScore, presets[preset].width, presets[preset]);
      const output = await window.acorde.renderSvg(currentScore, presets[preset].width, presets[preset]);
      showSvgGeometryDiagnostics(output, metadata);
      const saved = await window.acorde.saveScore({ suggestedName: `score-${preset}.svg`, content: output });
      if (saved) $('file-name').textContent = saved.split('/').pop();
    });
  });
}
