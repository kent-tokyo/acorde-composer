// Compares the notation in an opened MusicXML file with what Composer would
// write back for it, so losses are known before the user saves over the file.
// Acorde's own diagnostics do not report all of them (kent-tokyo/acorde#733, #734).

const PATTERNS = Object.freeze({
  notes: ['pitched notes', /<pitch[\s>]/g],
  slur: ['slur marks', /<slur\b/g],
  tie: ['tie marks', /<tie\b/g],
  lyric: ['lyric syllables', /<lyric[\s>]/g],
  beam1: ['primary beams', /<beam(?:\s+number="1")?\s*>/g],
  beam2: ['secondary beams', /<beam\s+number="2"\s*>/g],
  beam3: ['third-level beams', /<beam\s+number="(?:[3-9])"\s*>/g],
  arpeggiate: ['arpeggio marks', /<arpeggiate\b/g],
  dynamics: ['dynamics', /<dynamics[\s>]/g],
  wedge: ['hairpin ends', /<wedge\b/g],
});

function countNotation(xml) {
  return Object.fromEntries(Object.entries(PATTERNS).map(([key, [, pattern]]) => [key, (String(xml).match(pattern) || []).length]));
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

module.exports = { countNotation, notationLosses, summarizeDiagnostics };
if (typeof window === 'object') window.AcordeFidelity = module.exports;
