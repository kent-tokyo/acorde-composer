// "Arrange" dialog: adds an accordion accompaniment under a one-staff melody.
// The engine does the arranging; this collects one chord per measure, lets the
// user hear a candidate, apply it and take it back.
(function initArrange(root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.AcordeArrange = api;
})(typeof globalThis === 'object' ? globalThis : this, function arrangeFactory() {
  'use strict';

  // One chord per measure: the first chord symbol written in that measure,
  // otherwise the previous measure's chord.
  function chordsFromScore(score) {
    const measures = score?.parts?.[0]?.staves?.[0]?.measures || [];
    let previous = 'C';
    return measures.map((measure) => {
      const symbol = (measure.voices || []).flat().find((note) => note?.chord_symbol)?.chord_symbol;
      if (symbol) previous = `${symbol.root}${/^minor/.test(symbol.kind) ? 'm' : ''}`;
      return previous;
    });
  }

  // One entry per measure. An empty entry keeps the previous chord (a leading
  // one takes the first chord written) so later chords stay on their measures.
  function parseChords(text) {
    const items = String(text).split('|').map((item) => item.trim());
    if (items.length && !items.at(-1)) items.pop();
    let previous = items.find(Boolean);
    if (!previous) return [];
    return items.map((item) => { if (item) previous = item; return previous; });
  }

  const notesOf = (score) => (score?.parts?.[0]?.staves || []).flatMap((staff) => staff.measures.flatMap((measure) => (measure.voices || []).flat()));

  // Takes the generated accompaniment out of the score as it is now, so edits
  // made after applying it stay: added staves go, and so do notes the arranger
  // added to the melody staff.
  function removeAccompaniment(current, source, arranged) {
    const sourceIds = new Set(notesOf(source).map((note) => note.id));
    const added = new Set(notesOf(arranged).map((note) => note.id).filter((id) => !sourceIds.has(id)));
    const staffCount = source.parts[0].staves.length;
    const result = structuredClone(current);
    const part = result.parts[0];
    part.staves = part.staves.slice(0, staffCount);
    for (const staff of part.staves) {
      for (const measure of staff.measures) measure.voices = measure.voices.map((voice) => voice.filter((note) => !added.has(note.id)));
    }
    if (result.spanners) result.spanners = result.spanners.filter((spanner) => [spanner.start, spanner.end].every((address) => !address || address.part !== 0 || address.staff < staffCount));
    return result;
  }

  function install({ document: page, host, getScore, preview, stop, apply, revert }) {
    const dialog = page.createElement('dialog');
    dialog.id = 'arrange-dialog';
    dialog.setAttribute('aria-labelledby', 'arrange-title');
    dialog.innerHTML = `<form method="dialog" class="ui-dialog-form">
      <h2 id="arrange-title">アコーディオン伴奏を作る</h2>
      <p>1段の旋律の下に伴奏を加えます。旋律は変わりません。</p>
      <label>伴奏の型 <select id="arrange-preset"></select></label>
      <label>コード（小節ごとに | で区切る）<textarea id="arrange-chords" rows="3"></textarea></label>
      <p id="arrange-status" role="status"></p>
      <div class="dialog-actions">
        <button type="button" id="arrange-preview" class="quiet">試聴</button>
        <button type="button" id="arrange-stop" class="quiet">停止</button>
        <button value="cancel" class="quiet">閉じる</button>
        <button type="button" id="arrange-apply" class="primary">適用</button>
      </div></form>`;
    page.body.append(dialog);
    const field = (id) => dialog.querySelector(`#arrange-${id}`);
    const status = (text) => { field('status').textContent = text; };

    const undo = page.createElement('button');
    undo.type = 'button';
    undo.id = 'arrange-revert';
    undo.className = 'quiet hidden';
    undo.textContent = '伴奏を取り消す';
    page.querySelector('.top-actions')?.prepend(undo);
    undo.addEventListener('click', async () => { undo.classList.add('hidden'); await revert(); });

    async function candidate() {
      const result = await host.arrangeScore({ score: getScore(), preset: field('preset').value, chords: parseChords(field('chords').value) });
      if (!result.score) throw new Error((result.diagnostics || []).map((item) => item.message || item.code).join(' / ') || '伴奏を作れませんでした');
      return result;
    }
    const run = (action) => async () => {
      stop();
      status('作成中…');
      try { await action(await candidate()); } catch (error) { status(error.message || String(error)); }
    };
    field('preview').addEventListener('click', run(async (result) => { await preview(result.score); status(`${result.generated_notes.length}音を追加して再生中`); }));
    field('apply').addEventListener('click', run(async (result) => { await apply(result.score); undo.classList.remove('hidden'); dialog.close(); }));
    field('stop').addEventListener('click', () => { stop(); status(''); });
    dialog.addEventListener('close', () => stop());

    return {
      async open() {
        if (!getScore()) return false;
        if (!field('preset').options.length) {
          const { presets } = await host.arrangementPresets();
          field('preset').replaceChildren(...presets.map((preset) => new Option(preset.label || preset.id, preset.id)));
        }
        field('chords').value = chordsFromScore(getScore()).join(' | ');
        status('');
        dialog.showModal();
        return true;
      },
      // Another score was opened: the taken-back accompaniment no longer applies.
      reset: () => undo.classList.add('hidden'),
    };
  }

  return { chordsFromScore, parseChords, removeAccompaniment, install };
});
