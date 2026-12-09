import test from 'node:test';
import assert from 'node:assert/strict';
import { resampleRip, ripColor, ripResult, scoreRip } from '../src/rip.js';
import { cardValue, generateCard, keepBest, money, readLedger } from '../src/cards.js';

const target = { left: 0, right: 160, y: 0 };
const line = (segments, time, y = 0, end = 160) => Array.from({ length: segments + 1 }, (_, i) => ({
  x: end * i / segments, y, time: time * i / segments,
}));
const draws = (...values) => () => values.shift();

test('spatial resampling is independent of event count on the same path', () => {
  const sparse = line(2, 700, 9);
  const dense = line(80, 700, 9);
  assert.deepEqual(resampleRip(sparse).map(({ x, y }) => [x, y]), resampleRip(dense).map(({ x, y }) => [x, y]));
  assert.equal(scoreRip(sparse, target), scoreRip(dense, target));
});

test('accuracy dominates pace and slow, careful rips stay perfect', () => {
  assert.equal(scoreRip(line(25, 3800), target), 100);
  assert(scoreRip(line(25, 70), target) >= 94);
  assert(scoreRip(line(25, 540, 33), target) < 40);
  assert(scoreRip(line(25, 540, 0, 80), target) < 95);
  const doubledBack = [{ x: 0, y: 0, time: 0 }, { x: 120, y: 0, time: 200 },
    { x: 44, y: 0, time: 450 }, { x: 160, y: 0, time: 700 }];
  assert(scoreRip(doubledBack, target) < 90);
  assert.equal(ripColor(0), 0x9bf1ac);
  assert.equal(ripColor(10), 0xffdb76);
  assert.equal(ripColor(30), 0xff8d87);
  assert.equal(ripResult(95).title, 'PERFECT RIP');
  assert.equal(ripResult(39).title, 'BAD RIP');
});

test('foil rolls are independent of quality and checkout uses integer cents', () => {
  const gemFoil = generateCard('pigeon', 1200, 100, 1, draws(0.00999, 0));
  const mint = generateCard('pigeon', 2200, 88, 2, draws(0.01, 0.5));
  const damagedFoil = generateCard('pigeon', 1200, 12, 3, draws(0, 0.999));
  assert.equal(gemFoil.foil, true);
  assert.equal(mint.foil, false);
  assert.equal(damagedFoil.foil, true);
  assert.equal(cardValue(gemFoil), 9000);
  assert.equal(cardValue(mint), 2750);
  assert.equal(cardValue(damagedFoil), 2400);
  assert.equal(money(cardValue({ ...damagedFoil, foil: false })), '$4.80');
  assert.equal(cardValue({ ...mint, condition: 52 }), 1650);
});

test('best foil and normal can share a slot and every duplicate is returned', () => {
  const record = (id, condition, foil) => ({ id, art: 'pigeon', baseValue: 1200, condition, foil });
  const normal = record(1, 67, false);
  const foil = record(2, 56, true);
  const upgrade = record(3, 96, false);
  const duplicate = record(4, 94, false);
  const collection = [normal, foil];
  assert.deepEqual(keepBest(collection, upgrade), normal);
  assert.deepEqual(keepBest(collection, duplicate), duplicate);
  assert.deepEqual(collection, [upgrade, foil]);
});

test('older cards migrate and an unfinished pack preserves every generated card', () => {
  const edition = [{ art: 'pigeon' }, { art: 'owl' }];
  const foil = generateCard('pigeon', 1200, 88, 1, draws(0, 0.5));
  const ledger = readLedger({ credits: 75, collection: ['pigeon'],
    pending: [{ art: 'owl', value: 22, foil: true }], activePack: { cards: [foil] } }, edition);
  assert.equal(ledger.wallet, 7500);
  assert.equal(ledger.collection[0].condition, 72);
  assert.equal(ledger.collection[0].foil, false);
  assert.equal(ledger.pending[0].foil, false);
  assert.equal(cardValue(ledger.pending[0]), 2200);
  assert.deepEqual(ledger.activePack.cards, [foil]);
  assert.deepEqual(readLedger(JSON.parse(JSON.stringify(ledger)), edition), ledger);
  assert.deepEqual(readLedger({ credits: 60, activePack: { cards: null } }, edition).activePack,
    { packId: 'starter', cards: null });
});
