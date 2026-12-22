const test = require('node:test');
const assert = require('node:assert/strict');
const { notationLosses, summarizeDiagnostics } = require('./fidelity.cjs');

const note = (extra) => `<note><pitch><step>C</step><octave>4</octave></pitch>${extra}</note>`;

test('reports only notation that the written file lacks', () => {
  const source = note('<beam number="1">begin</beam><beam number="2">begin</beam><notations><arpeggiate/></notations>') + note('<dynamics default-x="1"><f/></dynamics>');
  const output = note('<beam number="1">begin</beam><notations><arpeggiate direction="up"/></notations>') + note('<dynamics><f/></dynamics>');
  assert.deepEqual(notationLosses(source, output).map((item) => [item.code, item.loss_reason]), [['composer.fidelity.beam2', '1 of 1 secondary beams would not be written back']]);
  assert.deepEqual(notationLosses(source, source), []);
});

test('repeated diagnostics collapse into one entry per code', () => {
  const groups = summarizeDiagnostics([{ code: 'a', severity: 'Info' }, { code: 'b', severity: 'Info' }, { code: 'a', severity: 'Info' }]);
  assert.deepEqual(groups.map((group) => [group.item.code, group.count]), [['a', 2], ['b', 1]]);
});

test('finds lost beams whatever the quoting and attribute order', () => {
  for (const beam of ["<beam number='2'>begin</beam>", '<beam number="2" color="#000000">begin</beam>', '<beam color="#000000" number="2">begin</beam>']) {
    assert.deepEqual(notationLosses(note(beam), note('')).map((item) => item.code), ['composer.fidelity.beam2'], beam);
  }
});
