const test = require('node:test');
const assert = require('node:assert/strict');
const { contentChanges, notationLosses, summarizeDiagnostics } = require('./fidelity.cjs');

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

test('finds changes that leave the element counts alone', () => {
  const score = (body) => `<score-partwise><part id="P1"><measure number="1"><attributes><divisions>1</divisions></attributes>${body}</measure><measure number="2"/></part></score-partwise>`;
  const note = (step, duration = 1) => `<note><pitch><step>${step}</step><octave>4</octave></pitch><duration>${duration}</duration></note>`;
  const chord = (kind) => `<harmony><root><root-step>C</root-step></root><kind>${kind}</kind></harmony>`;
  const source = score(`${chord('dominant')}<direction><direction-type><dynamics><p/></dynamics></direction-type></direction>${note('C')}<note><rest/><duration>2</duration></note>`);
  const changed = score(`${chord('major')}${note('D')}<note><rest/><duration>1</duration></note><direction><direction-type><dynamics><p/></dynamics></direction-type></direction>`);
  assert.deepEqual(contentChanges(source, source), []);
  assert.deepEqual(contentChanges(source, changed).map((item) => item.code.split('.').at(-1)).sort(), ['harmony', 'mark', 'note']);
});

test('a mark written in another bar with an offset is the same mark', () => {
  const measure = (body) => `<measure><attributes><divisions>1</divisions></attributes>${body}<note><rest/><duration>2</duration></note></measure>`;
  const score = (first, second) => `<score-partwise><part id="P1">${measure(first)}${measure(second)}</part></score-partwise>`;
  const pp = (offset) => `<direction><direction-type><dynamics><pp/></dynamics></direction-type><offset>${offset}</offset></direction>`;
  assert.deepEqual(contentChanges(score('', pp(-1)), score(pp(1), '')), []);
  assert.equal(contentChanges(score('', pp(-1)), score('', pp(0))).length, 1);
});
