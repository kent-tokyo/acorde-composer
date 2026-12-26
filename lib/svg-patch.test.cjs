const test = require('node:test');
const assert = require('node:assert/strict');

const svg = (body) => `<svg width="10" height="10"><title>t</title><g class="acorde-score">${body}</g></svg>`;

test('a rendering is sent as the changes to the one before', async () => {
  const { createPatcher, splitScore } = await import('../src/engine/svg-patch.js');
  assert.deepEqual(splitScore(svg('<line a=">"/><g><g/>x</g><text>y</text>')).children, ['<line a=">"/>', '<g><g/>x</g>', '<text>y</text>']);
  const patch = createPatcher();
  const first = patch(svg('<a/><b/><c/><d/>'), null);
  assert.equal(first.count, 4);
  const second = patch(svg('<a/><e/><c/><d/>'), first.revision);
  assert.deepEqual(second.ops, [[0, 1], '<e/>', [2, 2]]);
  // A drawing the editor no longer shows cannot be patched.
  assert.equal(patch(svg('<a/>'), first.revision).count, 1);
});

test('a new patcher can number its drawings apart from an earlier one', async () => {
  const { createPatcher } = await import('../src/engine/svg-patch.js');
  const drawing = '<svg><g class="acorde-score"><a/></g></svg>';
  const old = createPatcher(100)(drawing, null);
  const next = createPatcher(200);
  next(drawing, null);
  assert.equal(next(drawing, old.revision).ops, undefined, 'a drawing from another worker is not a base');
});
