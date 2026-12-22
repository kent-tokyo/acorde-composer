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

// Attributes may come in any order and with either quote.
function countBeams(xml) {
  const levels = [0, 0, 0];
  for (const [, attributes] of xml.matchAll(/<beam((?:\s[^>]*)?)>/g)) {
    const number = Number(attributes.match(/(?:^|\s)number\s*=\s*["'](\d+)["']/)?.[1] ?? 1);
    levels[Math.min(number, 3) - 1] += 1;
  }
  return { beam1: levels[0], beam2: levels[1], beam3: levels[2] };
}

function countNotation(source) {
  const xml = String(source).replace(/<!--[\s\S]*?-->/g, '');
  const beams = countBeams(xml);
  return Object.fromEntries(Object.entries(PATTERNS).map(([key, [, pattern]]) => [key, pattern ? (xml.match(pattern) || []).length : beams[key]]));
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

module.exports = { countNotation, notationLosses, summarizeDiagnostics, uncheckedLoss };
if (typeof window === 'object') window.AcordeFidelity = module.exports;
