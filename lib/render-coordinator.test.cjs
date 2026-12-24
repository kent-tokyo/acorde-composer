const test = require('node:test');
const assert = require('node:assert/strict');
const { RenderCoordinator } = require('../src/render-coordinator.js');

test('requests made during a render share one following render', async () => {
  const coordinator = new RenderCoordinator();
  const applied = [];
  let releaseFirst;
  const first = coordinator.render(() => new Promise((resolve) => { releaseFirst = resolve; }), (value) => applied.push(value));
  const second = coordinator.render(async () => { throw new Error('replaced before it started'); }, () => {});
  const third = coordinator.render(async () => 'newest', (value) => applied.push(value));
  releaseFirst('older');
  assert.deepEqual(await first, { applied: true, value: 'older' });
  assert.deepEqual(await second, { applied: true, value: 'newest' });
  assert.deepEqual(await third, { applied: true, value: 'newest' });
  assert.deepEqual(applied, ['older', 'newest']);
});

test('a direct score load invalidates pending rendering before committing its SVG', async () => {
  const coordinator = new RenderCoordinator();
  let release;
  const pending = coordinator.render(() => new Promise((resolve) => { release = resolve; }), () => { throw new Error('stale render must not overwrite loaded score'); });
  const committed = [];
  coordinator.commit('<svg id="loaded"/>', (value) => committed.push(value));
  release('<svg id="stale"/>');
  assert.deepEqual(await pending, { applied: false, value: null });
  assert.deepEqual(committed, ['<svg id="loaded"/>']);
});
