// "Arrange" dialog: adds an accordion accompaniment under a one-staff melody.
// The engine does the arranging; this collects one chord per measure, lets the
// user hear a candidate, apply it and take it back.
(function initArrange(root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.AcordeArrange = api;
})(typeof globalThis === 'object' ? globalThis : this, function arrangeFactory() {
  'use strict';

  // Chord kind -> the suffix the engine reads back (see engine/src/lib.rs).
  const SUFFIXES = Object.freeze({
    major: '',
    minor: 'm',
    dominant: '7',
    'major-seventh': 'maj7',
    'minor-seventh': 'm7',
    diminished: 'dim',
    'diminished-seventh': 'dim7',
    'half-diminished': 'm7b5',
    augmented: 'aug',
    'suspended-second': 'sus2',
    'suspended-fourth': 'sus4',
    'major-add9': 'add9',
    'minor-add9': 'madd9',
    'major-sixth': '6',
    'minor-sixth': 'm6',
    'dominant-ninth': '9',
    'major-ninth': 'maj9',
    'minor-ninth': 'm9',
  });

  // A kind without a suffix is shown as it is, so the engine rejects it
  // instead of the chord being silently played as a plain triad.
  const chordName = (symbol) => `${symbol.root}${SUFFIXES[symbol.kind] ?? `(${symbol.kind})`}${symbol.bass ? `/${symbol.bass}` : ''}`;

  const noteBeats = (note) => (typeof module === 'object' && module.exports ? require('./score-editing.js') : globalThis.AcordeScoreEditing).noteBeats(note);
  const round = (value) => Number(value.toFixed(4));

  // The chords of one measure with the quarter note each starts on, and the
  // measure's length. One chord per position, the first written wins.
  function placedChords(measure) {
    const placed = [];
    let length = 0;
    for (const voice of measure.voices || []) {
      let offset = 0;
      for (const note of voice) {
        if (note?.chord_symbol) placed.push({ offset, name: chordName(note.chord_symbol) });
        offset += noteBeats(note);
      }
      length = Math.max(length, offset);
    }
    placed.sort((a, b) => a.offset - b.offset);
    return { placed: placed.filter((item, index) => !index || length === 0 || item.offset - placed[index - 1].offset > 1e-6), length };
  }

  // One entry per measure: the chord symbols written in it, otherwise the
  // previous measure's last chord. Names that do not split the bar evenly carry
  // their beat (`C G7@4`), so the engine puts them where they are written.
  function chordsFromScore(score) {
    const measures = score?.parts?.[0]?.staves?.[0]?.measures || [];
    let previous = 'C';
    let time = score?.settings?.time_signature;
    return measures.map((measure) => {
      time = measure.time_sig || time;
      const { placed, length } = placedChords(measure);
      if (!placed.length) return previous;
      const carried = previous;
      previous = placed.at(-1).name;
      const even = length === 0 || placed.every((item, index) => Math.abs(item.offset - (length * index) / placed.length) < 1e-6);
      if (even) return placed.map((item) => item.name).join(' ');
      const unit = 4 / (time?.denominator || 4);
      if (placed[0].offset > 1e-6) placed.unshift({ offset: 0, name: carried });
      return placed.map((item, index) => (index ? `${item.name}@${round(1 + item.offset / unit)}` : item.name)).join(' ');
    });
  }

  // One entry per measure. An empty entry keeps the previous chord (a leading
  // one takes the first chord written) so later chords stay on their measures.
  function parseChords(text) {
    const items = String(text)
      .split('|')
      .map((item) => item.trim());
    if (items.length && !items.at(-1)) items.pop();
    let previous = items.find(Boolean)?.split(/\s+/)[0].replace(/@.*$/, '');
    if (!previous) return [];
    return items.map((item) => {
      if (!item) return previous;
      previous = item.split(/\s+/).at(-1).replace(/@.*$/, '');
      return item;
    });
  }

  // The accompaniment alone: the arranged score without the staves it started from.
  function leftHandOnly(arranged, source) {
    const result = structuredClone(arranged);
    const staves = result.parts[0].staves;
    result.parts = [{ ...result.parts[0], staves: staves.slice(source.parts[0].staves.length) }];
    delete result.spanners;
    return result;
  }

  const notesOf = (score) => (score?.parts?.[0]?.staves || []).flatMap((staff) => staff.measures.flatMap((measure) => (measure.voices || []).flat()));

  // Takes the generated accompaniment out of the score as it is now, so edits
  // made after applying it stay: added staves go, and so do notes the arranger
  // added to the melody staff.
  function removeAccompaniment(current, source, arranged) {
    const sourceIds = new Set(notesOf(source).map((note) => note.id));
    const added = new Set(
      notesOf(arranged)
        .map((note) => note.id)
        .filter((id) => !sourceIds.has(id)),
    );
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
      <label>コード（小節は | で区切り、小節内の複数コードは空白で区切る。均等でない位置は @拍。例: C G7@4 | Am7 | C/E）<textarea id="arrange-chords" rows="3"></textarea></label>
      <label class="check-row"><input type="checkbox" id="arrange-simplify"> 弾けないコードは近い和音に置き換える</label>
      <label class="check-row"><input type="checkbox" id="arrange-left-only"> 試聴は左手だけ</label>
      <label>ベース数（楽器にないボタンのコードは知らせます） <select id="arrange-bass">${[8, 12, 24, 32, 48, 60, 72, 80, 96, 120].map((n) => `<option value="${n}"${n === 120 ? ' selected' : ''}>${n}</option>`).join('')}</select></label>
      <fieldset><legend>アコーディオン版を一度で作る</legend>
        <p>左手、右手の和音と指番号、ベローの切り返し、レジスターまで付けた版を作ります。コードは譜面のコード記号を使い、なければ旋律から提案します。元に戻すは「元に戻す」で行います。</p>
        <label class="check-row"><input type="checkbox" id="arrange-rh-chords" checked> 右手の長い音に和音を足す</label>
        <label class="check-row"><input type="checkbox" id="arrange-rh-fingering" checked> 右手の指番号を書く</label>
        <button type="button" id="arrange-edition" class="quiet">版を作る</button>
      </fieldset>
      <p id="arrange-status" role="status"></p>
      <ol id="arrange-candidates" aria-label="聴き比べる候補"></ol>
      <div class="dialog-actions">
        <button type="button" id="arrange-preview" class="quiet">試聴</button>
        <button type="button" id="arrange-stop" class="quiet">停止</button>
        <button type="button" id="arrange-keep" class="quiet">候補に残す</button>
        <button type="button" id="arrange-compare" class="quiet">型を比べる</button>
        <button value="cancel" class="quiet">閉じる</button>
        <button type="button" id="arrange-apply" class="primary">適用</button>
      </div></form>`;
    page.body.append(dialog);
    const field = (id) => dialog.querySelector(`#arrange-${id}`);
    const status = (text) => {
      field('status').textContent = text;
    };

    const undo = page.createElement('button');
    undo.type = 'button';
    undo.id = 'arrange-revert';
    undo.className = 'quiet hidden';
    undo.textContent = '伴奏を取り消す';
    page.querySelector('.top-actions')?.prepend(undo);
    undo.addEventListener('click', async () => {
      undo.classList.add('hidden');
      await revert();
    });

    async function candidate(preset = field('preset').value) {
      const result = await host.arrangeScore({ score: getScore(), preset, chords: parseChords(field('chords').value), simplify: field('simplify').checked, bassButtons: Number(field('bass').value) });
      if (!result.score) throw new Error((result.diagnostics || []).map((item) => item.message || item.code).join(' / ') || '伴奏を作れませんでした');
      return result;
    }
    const replaced = (result) => (result.simplified || []).map((item) => `${item.measure}小節 ${item.from}→${item.to}`).join('、');
    const summary = (result, text) => status(replaced(result) ? `${text}。置き換え: ${replaced(result)}` : text);
    const explain = (error) =>
      String(error.message || error)
        .replace(/^.*chords-need-simplifying: /, 'この型で弾けないコードがあります（下のチェックで置き換えできます）: ')
        .replace(/^.*chords-outside-instrument\((\d+)\): /, '$1ベースの楽器にボタンがないコードがあります: ');
    const run = (action) => async () => {
      stop();
      status('作成中…');
      try {
        await action(await candidate());
      } catch (error) {
        status(explain(error));
      }
    };
    const play = async (result) => {
      await preview(field('left-only').checked ? leftHandOnly(result.score, getScore()) : result.score);
      summary(result, `${result.generated_notes.length}音を追加して再生中`);
    };
    const accept = async (result) => {
      await apply(result.score);
      undo.classList.remove('hidden');
      dialog.close();
    };

    // Up to three arrangements kept side by side to compare by ear.
    let kept = [];
    const button = (label, action) => {
      const item = page.createElement('button');
      item.type = 'button';
      item.className = 'quiet';
      item.textContent = label;
      item.addEventListener('click', async () => {
        stop();
        try {
          await action();
        } catch (error) {
          status(explain(error));
        }
      });
      return item;
    };
    const showKept = () =>
      field('candidates').replaceChildren(
        ...kept.map(({ label, result }) => {
          const row = page.createElement('li');
          row.append(
            label,
            ' ',
            button('聴く', () => play(result)),
            ' ',
            button('これを適用', () => accept(result)),
          );
          return row;
        }),
      );

    field('edition').addEventListener('click', async () => {
      stop();
      status('作成中…');
      try {
        const result = await host.accordionEdition({
          score: getScore(),
          bassButtons: Number(field('bass').value),
          rightHandChords: field('rh-chords').checked,
          rightHandFingering: field('rh-fingering').checked,
        });
        if (!result.score) throw new Error((result.diagnostics || []).map((item) => item.message || item.code).join(' / ') || '版を作れませんでした');
        await apply(result.score);
        undo.classList.add('hidden');
        const source = { written: '譜面のコード記号', proposed: '旋律から提案したコード（確認してください）', given: '指定したコード' }[result.chord_source];
        status(`版を作りました。${source || ''}を使っています。${result.voicings?.length ? `近い押さえ方にした和音: ${result.voicings.length}件。` : ''}`);
      } catch (error) {
        status(explain(error));
      }
    });
    field('preview').addEventListener('click', run(play));
    field('apply').addEventListener('click', run(accept));
    field('keep').addEventListener(
      'click',
      run(async (result) => {
        const option = field('preset').selectedOptions[0];
        kept = [...kept, { label: `${option?.textContent || field('preset').value}：${field('chords').value}`, result }].slice(-3);
        showKept();
        summary(result, '候補に残しました');
      }),
    );
    // Up to three patterns that can play these chords, to compare by ear.
    field('compare').addEventListener('click', async () => {
      stop();
      status('作成中…');
      const made = [];
      let failure = null;
      const chosen = field('preset').value;
      const options = [...field('preset').options].sort((a, b) => Number(b.value === chosen) - Number(a.value === chosen));
      for (const option of options) {
        if (made.length === 3) break;
        try {
          made.push({ label: `${option.textContent}：${field('chords').value}`, result: await candidate(option.value) });
        } catch (error) {
          failure = error;
        }
      }
      kept = made;
      showKept();
      status(made.length ? `${made.length}つの型を並べました` : explain(failure || new Error('伴奏を作れませんでした')));
    });
    field('stop').addEventListener('click', () => {
      stop();
      status('');
    });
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
        // Candidates were made from the score as it was; it may have changed.
        kept = [];
        showKept();
        dialog.showModal();
        return true;
      },
      // Another score was opened: the taken-back accompaniment no longer applies.
      reset: () => undo.classList.add('hidden'),
    };
  }

  return { chordName, chordsFromScore, parseChords, leftHandOnly, removeAccompaniment, install };
});
