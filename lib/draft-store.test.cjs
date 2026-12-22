const test = require('node:test');
const assert = require('node:assert/strict');
const { addDraft, createDraftStore } = require('../src/draft-store.js');

const at = (seconds) => new Date(Date.UTC(2026, 0, 1, 0, 0, seconds)).toISOString();
const memory = () => { const values = new Map(); return { getItem: (key) => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) }; };

test('saves within a minute replace the generation, later saves add one, oldest are pruned', () => {
  let drafts = addDraft([], { session: 'a', savedAt: at(0), score: 1 });
  drafts = addDraft(drafts, { session: 'a', savedAt: at(30), score: 2 });
  assert.deepEqual(drafts.map((draft) => draft.score), [2]);
  drafts = addDraft(drafts, { session: 'a', savedAt: at(61), score: 3 });
  assert.deepEqual(drafts.map((draft) => draft.score), [2, 3]);
  for (let index = 0; index < 20; index += 1) drafts = addDraft(drafts, { session: 'a', savedAt: at(200 + index * 61), score: 10 + index });
  assert.equal(drafts.length, 10);
  assert.equal(drafts.at(-1).score, 29);
});

test('clearing one tab keeps the drafts of other tabs', async () => {
  const storage = memory();
  const first = createDraftStore({ storage, session: 'a' });
  const second = createDraftStore({ storage, session: 'b' });
  await first.save({ name: 'a.musicxml', score: 1, savedAt: at(0) });
  await second.save({ name: 'b.musicxml', score: 2, savedAt: at(1) });
  assert.deepEqual((await first.list()).map((draft) => draft.name), ['b.musicxml', 'a.musicxml']);
  await second.clear();
  assert.deepEqual((await first.list()).map((draft) => draft.name), ['a.musicxml']);
});

test('a clear is not overtaken by an earlier save', async () => {
  const store = createDraftStore({ storage: memory(), session: 'a' });
  store.save({ name: 'x', score: 1 });
  await store.clear();
  assert.deepEqual(await store.list(), []);
});
