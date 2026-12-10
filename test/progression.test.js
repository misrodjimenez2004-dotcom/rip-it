import test from 'node:test';
import assert from 'node:assert/strict';
import { cardValue, generateCard, keepBest, readLedger, recordDiscovery, resetProgress, ungradedValue } from '../src/cards.js';
import { EDITION, PACKS, foilOdds, grantRevealXP, packOdds, packUnlocked, pullCard } from '../src/packs.js';
import { advanceDeliveries, buyUpgrade, canRecover, capacity, completeRecovery, deliveryPacks,
  GRADE_LABELS, gradeRange, moveGradedCard, openGradingPackage, openUpgrade, rollGrade, submitGrading, toleranceBonus, UPGRADES, upgradePrice } from '../src/progression.js';
import { ripPattern, scoreRip, ripColor, ripDistance } from '../src/rip.js';

test('all upgrades spend cents, escalate, cap, and affect their actual mechanics', () => {
  const ledger = readLedger({ wallet: 100_000_000 }, EDITION);
  for (const [key, upgrade] of Object.entries(UPGRADES)) {
    let previous = 0;
    for (let level = 0; level < upgrade.max; level++) {
      const cost = upgradePrice(key, level), before = ledger.wallet;
      assert(cost > previous);
      assert(buyUpgrade(ledger, key));
      assert.equal(ledger.wallet, before - cost);
      assert.equal(ledger.upgrades[key] ?? 0, level);
      assert(!buyUpgrade(ledger, key));
      assert(openUpgrade(ledger, key));
      assert(!openUpgrade(ledger, key));
      previous = cost;
    }
    assert.equal(ledger.upgrades[key], upgrade.max);
    assert(!buyUpgrade(ledger, key));
  }
  assert(!buyUpgrade({ wallet: 50, upgrades: {} }, 'steady'));
  assert.equal(capacity(ledger.upgrades), 8);
  assert.equal(deliveryPacks(ledger.upgrades), 3);
  assert.equal(toleranceBonus(ledger.upgrades), 2);
  for (const pack of Object.values(PACKS)) {
    const odds = packOdds(pack, EDITION, ledger.upgrades);
    assert.equal(odds.length, pack.id === 'collector' ? 16 : 8);
    assert(Math.abs(odds.reduce((sum, card) => sum + card.probability, 0) - 1) < 1e-10);
    assert(odds.find(card => card.rarity === 'uncommon').probability >
      packOdds(pack).find(card => card.rarity === 'uncommon').probability);
    assert(Math.abs(foilOdds(pack, ledger.upgrades) - pack.foilChance - 0.015) < 1e-10);
  }
});

test('collector cuts require the curve and upgrades expand scoring and feedback', () => {
  const bounds = { left: 0, right: 161, y: 219 };
  const path = (pattern, shift = 0) => pattern.points.map((point, i) => ({ ...point, y: point.y + shift, time: i * 25 }));
  const straight = ripPattern(bounds, 'straight');
  const curve = ripPattern(bounds, 'wave');
  const improved = ripPattern(bounds, 'wave', toleranceBonus({ steady: 5 }));
  assert.equal(scoreRip(path(straight), straight), 100);
  assert.equal(scoreRip(path(curve), curve), 100);
  assert(scoreRip(path(straight), curve) < 90);
  assert(scoreRip(path(curve, 9), improved) > scoreRip(path(curve, 9), curve));
  const distance = ripDistance({ x: 40, y: curve.pointAt(40) + 7 }, curve);
  assert.notEqual(ripColor(distance, curve.tolerance), ripColor(distance, improved.tolerance));
});

const item = (id, condition = 98, art = 'exhaustia', foil = false) => ({
  id, art, condition, baseValue: EDITION.find(card => card.art === art).baseValue, foil,
});

test('submissions deduct fees once, capacity includes ready deliveries, and results survive refresh', () => {
  const ledger = readLedger({ wallet: 4500, activePack: { cards: [item(1), item(2, 81), item(3)] } }, EDITION);
  recordDiscovery(ledger, ledger.activePack.cards[0]);
  assert(submitGrading(ledger, 1, 'GCC-FIRST', () => 0.99));
  assert(!submitGrading(ledger, 1, 'GCC-REPEAT', () => 0.99));
  advanceDeliveries(ledger);
  ledger.upgrades.express = 3;
  assert(submitGrading(ledger, 2, 'GCC-SECOND', () => 0.99));
  assert(!submitGrading(ledger, 3, 'GCC-THIRD', () => 0.99));
  assert.equal(ledger.wallet, 3500);
  for (let i = 0; i < 3; i++) advanceDeliveries(ledger);
  assert.deepEqual(ledger.grading.map(({ remaining, required }) => [remaining, required]), [[2, 6], [0, 3]]);
  assert(!submitGrading(ledger, 3, 'GCC-THIRD', () => 0.99));
  const recovered = readLedger(JSON.parse(JSON.stringify(ledger)), EDITION);
  assert.deepEqual(recovered, ledger);
  assert(!moveGradedCard(recovered, 2, 'storage'));
  assert(openGradingPackage(recovered, 2));
  assert(moveGradedCard(recovered, 2, 'storage'));
  assert(!moveGradedCard(recovered, 2, 'storage'));
  assert(moveGradedCard(recovered, 2, 'tray'));
  assert(!moveGradedCard(recovered, 2, 'tray'));
  assert.equal(recovered.pending[0].condition, 81);
  assert.equal(recovered.pending[0].certificate, 'GCC-SECOND');
  const restarted = resetProgress(recovered);
  assert.deepEqual(restarted.grading, []);
  assert.deepEqual(restarted.graded, []);
  assert.deepEqual(restarted.upgrades, {});
});

test('grade ranges, canonical prices, and sale amounts stay consistent', () => {
  for (let c = 0; c <= 100; c++) {
    const range = gradeRange(c);
    for (const random of [0, 0.5, 0.999]) {
      const grade = rollGrade(c, () => random);
      assert(grade >= range.min && grade <= range.max);
      if (grade === 10) assert(c >= 95);
    }
  }
  const foil = { ...item(1, 100, 'exhaustia', true), baseValue: 2200, grade: 10, certificate: 'GCC-EXAMPLE' };
  const migrated = readLedger({ pending: [foil] }, EDITION).pending[0];
  assert.equal(migrated.baseValue, 600);
  assert.equal(ungradedValue(migrated), 4500);
  assert.equal(cardValue(migrated), 22500);
  assert.equal(cardValue({ ...item(4, 30), grade: 3 }), 180);
});

test('recovery funds at most one Starter purchase without cards, discoveries, or advancement', () => {
  const ledger = readLedger({ wallet: 120, grading: [{ card: { ...item(5), grade: 9,
    certificate: 'GCC-FIVE' }, remaining: 3, required: 6 }] }, EDITION);
  assert(canRecover(ledger, PACKS.starter.price));
  ledger.activePack = { packId: 'starter', cards: null, recovery: true };
  assert(completeRecovery(ledger, PACKS.starter.price));
  assert(!completeRecovery(ledger, PACKS.starter.price));
  assert.equal(ledger.wallet, 700);
  assert.equal(ledger.grading[0].remaining, 3);
  ledger.wallet = 50;
  ledger.pending.push(item(7));
  assert(!canRecover(ledger, PACKS.starter.price));
});

test('extended simulated runs keep all strategies playable without fast max-outs', () => {
  function simulate(quality, keepRate, gradeCards) {
    const runs = [];
    for (let seed = 1; seed <= 32; seed++) {
      let state = seed * 5431;
      const rand = () => {
        state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
        return state / 2 ** 32;
      };
      const ledger = readLedger(null, EDITION);
      let recoveries = 0, collector = 0, voidPacks = 0, greenery = 0, cinder = 0, graded = 0;
      for (let packCount = 0; packCount < 650; packCount++) {
        if (canRecover(ledger, PACKS.starter.price)) {
          ledger.activePack = { packId: 'starter', recovery: true };
          completeRecovery(ledger, PACKS.starter.price);
          recoveries++;
        }
        const best = Object.values(PACKS).findLast(option => packUnlocked(ledger, option) && ledger.wallet >= option.price + 1400);
        const pack = rand() < 0.74 ? best ?? PACKS.starter : PACKS.starter;
        assert(ledger.wallet >= pack.price);
        if (pack === PACKS.collector) collector++;
        if (pack === PACKS.void) voidPacks++;
        if (pack === PACKS.greenery) greenery++;
        if (pack === PACKS.cinder) cinder++;
        ledger.wallet -= pack.price;
        advanceDeliveries(ledger);
        for (const shipment of [...ledger.grading]) {
          if (shipment.remaining) continue;
          openGradingPackage(ledger, shipment.card.id);
          moveGradedCard(ledger, shipment.card.id, 'tray');
          graded++;
        }
        const odds = packOdds(pack, EDITION, ledger.upgrades);
        ledger.activePack = { packId: pack.id, cards: Array.from({ length: pack.count }, () => {
          const drawn = pullCard(odds, rand);
          return generateCard(drawn.art, drawn.baseValue, quality(rand), ledger.nextId++, rand, foilOdds(pack, ledger.upgrades));
        }) };
        while (ledger.activePack?.cards.length) {
          const card = ledger.activePack.cards[0];
          grantRevealXP(ledger, card);
          const mayGrade = gradeCards && card.condition >= 83 && card.baseValue >= 300 && ledger.wallet > 2100;
          if (mayGrade && submitGrading(ledger, card.id, 'GCC-' + card.id, rand)) continue;
          ledger.activePack.cards.shift();
          const selling = rand() < keepRate ? keepBest(ledger.collection, card) : card;
          if (selling) ledger.pending.push(selling);
        }
        ledger.activePack = null;
        ledger.wallet += ledger.pending.reduce((sum, card) => sum + cardValue(card), 0);
        ledger.pending.length = 0;
        for (const key of ['steady', 'lucky', 'foil', 'capacity', 'express']) {
          if (ledger.wallet > upgradePrice(key, ledger.upgrades[key] ?? 0) + 3500 && buyUpgrade(ledger, key)) openUpgrade(ledger, key);
        }
        if (packCount === 199) assert((ledger.upgrades.steady ?? 0) < UPGRADES.steady.max);
      }
      runs.push({ recoveries, collector, voidPacks, greenery, cinder, graded, wallet: ledger.wallet, steady: ledger.upgrades.steady ?? 0 });
    }
    return Object.fromEntries(Object.keys(runs[0]).map(key => [key,
      Math.round(runs.reduce((sum, run) => sum + run[key], 0) / runs.length * 10) / 10]));
  }
  const ordinary = simulate(rand => 69 + Math.floor(rand() * 21), 0.05, false);
  const skilled = simulate(rand => 92 + Math.floor(rand() * 9), 0.07, true);
  const keeper = simulate(rand => 66 + Math.floor(rand() * 23), 0.48, false);
  assert(ordinary.steady >= 1);
  assert(ordinary.cinder > 0);
  assert(skilled.graded > 20);
  const rough = simulate(rand => 20 + Math.floor(rand() * 18), 0.7, false);
  assert(keeper.steady <= ordinary.steady);
  assert(rough.recoveries > ordinary.recoveries);
  console.log('Economy averages over 32 runs of 650 packs each', { ordinary, skilled, keeper, rough });
});

test('pack XP is fractional, unique per reveal across refresh, and unlocks the next pack', () => {
  let ledger = readLedger({ packLevels: { starter: { level: 0, xp: 99 } },
    activePack: { packId: 'starter', cards: [item(1, 98, 'pigeon')] } }, EDITION);
  assert(!packUnlocked(ledger, PACKS.collector));
  const result = grantRevealXP(ledger, ledger.activePack.cards[0]);
  assert.equal(result.unlock, PACKS.collector);
  assert.deepEqual(ledger.packLevels.starter, { level: 1, xp: 0.5 });
  ledger = readLedger(JSON.parse(JSON.stringify(ledger)), EDITION);
  assert.equal(grantRevealXP(ledger, ledger.activePack.cards[0]), null);
  assert.equal(ledger.packLevels.starter.xp, 0.5);
  assert(packUnlocked(ledger, PACKS.collector));
  assert(!packUnlocked(ledger, PACKS.void));
  assert(packOdds(PACKS.starter, EDITION, { lucky: 10 }).every(card => card.rarity !== 'rare'));
  assert.equal(EDITION.length, 48);
});

test('grading scale and one-time unboxing persist alongside pending upgrades', () => {
  assert.deepEqual(GRADE_LABELS.slice(1), [
    'Damaged', 'Poor', 'Heavily Played', 'Lightly Played', 'Lightly Played',
    'Near Mint', 'Near Mint', 'Mint', 'Mint', 'Gem Mint',
  ]);
  const ledger = readLedger({ grading: [{ card: { ...item(8, 54), grade: 5,
    certificate: 'GCC-EIGHT' }, remaining: 0, required: 6 }] }, EDITION);
  assert(buyUpgrade(ledger, 'steady'));
  assert(openGradingPackage(ledger, 8));
  const restored = readLedger(JSON.parse(JSON.stringify(ledger)), EDITION);
  assert.equal(restored.upgrades.steady, undefined);
  assert(!buyUpgrade(restored, 'steady'));
  assert(openUpgrade(restored, 'steady'));
  assert(!openGradingPackage(restored, 8));
  assert.equal(restored.grading[0].card.condition, 54);
});

test('all five paths are traceable and benefit from Steady Rip', () => {
  let previous = Infinity;
  for (const { pattern } of Object.values(PACKS)) {
    const bounds = { left: 0, right: 161, y: 219 };
    const guide = ripPattern(bounds, pattern);
    assert(guide.tolerance < previous);
    previous = guide.tolerance;
    assert.equal(scoreRip(guide.points.map((point, i) => ({ ...point, time: i * 25 })), guide), 100);
    assert(ripPattern(bounds, pattern, toleranceBonus({ steady: 1 })).tolerance > guide.tolerance);
  }
});
