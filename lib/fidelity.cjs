// Compares the notation in an opened MusicXML file with what Composer would
// write back for it, so losses are known before the user saves over the file.
// Acorde's own diagnostics do not report all of them (kent-tokyo/acorde#733, #734).

const PATTERNS = Object.freeze({
  notes: ['pitched notes', /<pitch[\s>]/g],
  slur: ['slur marks', /<slur\b/g],
  tie: ['tie marks', /<tie\b/g],
  lyric: ['lyric syllables', /<lyric[\s/>]/g],
  beam1: ['primary beams', null],
  beam2: ['secondary beams', null],
  beam3: ['third-level beams', null],
  arpeggiate: ['arpeggio marks', /<arpeggiate\b/g],
  dynamics: ['dynamics', /<dynamics[\s/>]/g],
  wedge: ['hairpin ends', /<wedge\b/g],
});

// Removes `open … close` spans in one pass. A regular expression rescans to the
// end of the file for every opening mark that is never closed, so a small
// crafted file could stop the page for minutes.
function withoutSpans(source, spans) {
  const kept = [];
  const next = spans.map(([open]) => source.indexOf(open));
  let position = 0;
  for (;;) {
    let first = -1;
    next.forEach((at, index) => {
      if (at >= 0 && (first < 0 || at < next[first])) first = index;
    });
    if (first < 0) break;
    const [open, close] = spans[first];
    const start = next[first];
    const end = source.indexOf(close, start + open.length);
    if (end < 0) {
      // Never closed, so no later one of this kind is closed either.
      next[first] = -1;
      continue;
    }
    kept.push(source.slice(position, start));
    position = end + close.length;
    next.forEach((at, index) => {
      if (at >= 0 && at < position) next[index] = source.indexOf(spans[index][0], position);
    });
  }
  kept.push(source.slice(position));
  return kept.join('');
}
const COMMENT = Object.freeze(['<!--', '-->']);

// Attributes may come in any order and with either quote.
function countBeams(xml) {
  const levels = [0, 0, 0];
  for (const [, attributes] of xml.matchAll(/<beam((?:\s[^<>]*)?)>/g)) {
    const number = Number(attributes.match(/(?:^|\s)number\s*=\s*["'](\d+)["']/)?.[1] ?? 1);
    levels[Math.min(number, 3) - 1] += 1;
  }
  return { beam1: levels[0], beam2: levels[1], beam3: levels[2] };
}

function countNotation(source) {
  const xml = withoutSpans(String(source), [COMMENT]);
  const beams = countBeams(xml);
  return Object.fromEntries(Object.entries(PATTERNS).map(([key, [, pattern]]) => [key, pattern ? (xml.match(pattern) || []).length : beams[key]]));
}

// Counts alone miss a changed pitch or a mark moved to another bar, so the
// written file is also compared event by event: each note, chord symbol, lyric
// and mark, keyed by part, bar and position. Bars and parts are compared by
// order because Acorde renumbers implicit bars and part ids.
function parseXml(source) {
  const xml = withoutSpans(String(source), [COMMENT, ['<?', '?>'], ['<!DOCTYPE', '>']]);
  const root = { name: '#root', attributes: '', children: [], text: '' };
  const stack = [root];
  for (const [, closing, name, attributes, selfClosing, text] of xml.matchAll(/<(\/?)([\w:-]+)((?:\s+[\w:-]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>|([^<]+)/g)) {
    if (text !== undefined) stack.at(-1).text += text;
    else if (closing) stack.pop();
    else {
      const node = { name, attributes, children: [], text: '' };
      stack.at(-1).children.push(node);
      if (!selfClosing) stack.push(node);
    }
  }
  return root;
}

const child = (node, name) => node?.children.find((item) => item.name === name);
const all = (node, name) => (node ? node.children.filter((item) => item.name === name) : []);
const value = (node, name) => child(node, name)?.text.trim() || '';
const attribute = (node, name) => node?.attributes.match(new RegExp(`(?:^|\\s)${name}\\s*=\\s*["']([^"']*)["']`))?.[1] ?? '';

const EVENT_KINDS = Object.freeze({ note: 'notes or rests', lyric: 'lyrics', harmony: 'chord symbols', mark: 'dynamics or hairpins' });

function scoreEvents(source) {
  const events = [];
  const score = child(parseXml(source), 'score-partwise');
  all(score, 'part').forEach((part, partIndex) => {
    let divisions = 1;
    const lengths = [];
    const marks = [];
    all(part, 'measure').forEach((measure, measureIndex) => {
      let position = 0;
      let previousStart = 0;
      let length = 0;
      const add = (kind, at, detail) => events.push({ kind, bar: measureIndex + 1, key: `${kind}|${partIndex}|${measureIndex}|${Math.round(at * 96)}|${detail}` });
      for (const item of measure.children) {
        const duration = Number(value(item, 'duration') || 0) / divisions;
        if (item.name === 'attributes') divisions = Number(value(item, 'divisions') || divisions);
        else if (item.name === 'backup') position -= duration;
        else if (item.name === 'forward') position += duration;
        else if (item.name === 'note') {
          const start = child(item, 'chord') ? previousStart : position;
          const pitch = child(item, 'pitch');
          const height = pitch ? `${value(pitch, 'step')}${Number(value(pitch, 'alter') || 0)}/${value(pitch, 'octave')}` : child(item, 'rest') ? 'rest' : 'unpitched';
          add('note', start, `${height}|${Math.round(duration * 96)}|${child(item, 'grace') ? 'grace' : ''}`);
          for (const lyric of all(item, 'lyric'))
            add(
              'lyric',
              start,
              `${attribute(lyric, 'number') || 1}|${all(lyric, 'text')
                .map((text) => text.text)
                .join('_')}`,
            );
          if (!child(item, 'chord')) {
            previousStart = start;
            position += duration;
            length = Math.max(length, position);
          }
        } else if (item.name === 'harmony') {
          const root = (name) => {
            const node = child(item, name);
            return node ? `${value(node, `${name}-step`)}${Number(value(node, `${name}-alter`) || 0)}` : '';
          };
          add('harmony', position + Number(value(item, 'offset') || 0) / divisions, `${root('root')}|${value(item, 'kind')}|${root('bass')}`);
        } else if (item.name === 'direction') {
          const at = position + Number(value(item, 'offset') || 0) / divisions;
          for (const type of all(item, 'direction-type')) {
            for (const dynamics of all(type, 'dynamics')) for (const mark of dynamics.children) marks.push([measureIndex, at, `${mark.name}${mark.text.trim()}`]);
            for (const wedge of all(type, 'wedge')) marks.push([measureIndex, at, `wedge-${attribute(wedge, 'type')}`]);
          }
        }
      }
      lengths.push(length);
    });
    // An <offset> may reach into another bar, and writing the mark in that bar
    // instead is the same music, so both are compared where the mark sounds.
    for (let [bar, at, detail] of marks) {
      while (at < 0 && bar > 0) at += lengths[(bar -= 1)];
      while (at > lengths[bar] + 1e-9 && bar + 1 < lengths.length) at -= lengths[bar++];
      events.push({ kind: 'mark', bar: bar + 1, key: `mark|${partIndex}|${bar}|${Math.round(at * 96)}|${detail}` });
    }
  });
  return events;
}

/** Diagnostics for notes, chords, lyrics and marks that would be written back differently. */
function contentChanges(source, output) {
  const remaining = new Map();
  for (const { key } of scoreEvents(output)) remaining.set(key, (remaining.get(key) || 0) + 1);
  const changed = {};
  for (const { kind, bar, key } of scoreEvents(source)) {
    if (remaining.get(key)) remaining.set(key, remaining.get(key) - 1);
    else (changed[kind] ||= []).push(bar);
  }
  return Object.entries(changed).map(([kind, bars]) => ({
    code: `composer.fidelity.content.${kind}`,
    severity: 'Warning',
    loss_reason: `${bars.length} ${EVENT_KINDS[kind]} would be written back differently (first in bar ${bars[0]})`,
  }));
}

/** The diagnostic used when the comparison itself fails: losses are then unknown. */
function uncheckedLoss(error) {
  return {
    code: 'composer.fidelity.unchecked',
    severity: 'Warning',
    loss_reason: `notation could not be checked (${error?.message || error})`,
  };
}

/** Diagnostics for notation that is in `source` but missing from `output`. */
function notationLosses(source, output) {
  const before = countNotation(source);
  const after = countNotation(output);
  return Object.entries(PATTERNS)
    .filter(([key]) => after[key] < before[key])
    .map(([key, [label]]) => ({
      code: `composer.fidelity.${key}`,
      severity: 'Warning',
      loss_reason: `${before[key] - after[key]} of ${before[key]} ${label} would not be written back`,
    }));
}

// Repeated diagnostics (thousands on a real score) collapse to one line per code.
function summarizeDiagnostics(diagnostics = []) {
  const groups = new Map();
  for (const item of diagnostics) {
    const key = `${item?.severity || 'Info'}|${item?.code || 'unknown'}`;
    if (groups.has(key)) groups.get(key).count += 1;
    else groups.set(key, { item: item || {}, count: 1 });
  }
  return [...groups.values()];
}

module.exports = { contentChanges, countNotation, notationLosses, summarizeDiagnostics, uncheckedLoss };
if (typeof window === 'object') window.AcordeFidelity = module.exports;
