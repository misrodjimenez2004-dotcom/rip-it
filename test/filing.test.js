import test from 'node:test';
import assert from 'node:assert/strict';
import { sortingSwipe, trackCardDrag } from '../src/card-gesture.js';
import { finishFiling, readLedger } from '../src/cards.js';

function gesture(points) {
  const drag = { x: 0, y: 0, travel: 0 };
  for (const [x, y] of points.slice(0, -1)) trackCardDrag(drag, x, y);
  return sortingSwipe(drag, ...points.at(-1));
}

test('intentional horizontal swipes sort in either direction', () => {
  assert.equal(gesture([[41, 8], [126, 36]]), 'sell');
  assert.equal(gesture([[-42, -5], [-122, -18]]), 'keep');
});

test('vertical or diagonal exploration and short drags cannot sort a card', () => {
  for (const path of [
    [[0, -150]], [[0, 150]], [[53, 6]], [[-53, 6]], [[140, 125]], [[-140, -125]],
    [[22, 64], [148, 22]], [[-18, -50], [-150, -18]], [[34, 0], [45, 145], [155, 1]],
  ]) assert.equal(gesture(path), null);
});

test('filing transfers records once, keeps both variants and preserves replaced copies', () => {
  const base = { art: 'pigeon', baseValue: 1200 };
  const older = { ...base, id: 1, condition: 70, foil: false };
  const upgraded = { ...base, id: 2, condition: 98, foil: false };
  const foil = { ...base, id: 3, condition: 70, foil: true };
  const inferior = { ...base, id: 4, condition: 65, foil: false };
  const edition = [base];
  const before = readLedger({ collection: [older], filing: [upgraded, foil, inferior] }, edition);
  assert.equal(finishFiling(before, foil.id), false);
  assert.equal(finishFiling(before, upgraded.id), true);
  assert.equal(finishFiling(before, upgraded.id), false);
  const resumed = readLedger(JSON.parse(JSON.stringify(before)), edition);
  assert.deepEqual(resumed, before);
  assert.equal(finishFiling(resumed, foil.id), true);
  assert.equal(finishFiling(resumed, inferior.id), false);
  assert.equal(finishFiling(resumed, inferior.id, true), true);
  assert.deepEqual(resumed.collection, [upgraded, foil]);
  assert.deepEqual(resumed.pending, [older, inferior]);
  assert.deepEqual(resumed.filing, []);
});
