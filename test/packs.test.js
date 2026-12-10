import test from 'node:test';
import assert from 'node:assert/strict';
import { EDITION, PACKS, SETS, packOdds, packPrice, pullCard } from '../src/packs.js';
import { generateCard, recordDiscovery, readLedger, resetProgress } from '../src/cards.js';

test('each pack draws from its eligible rarities and advertised odds total 100%', () => {
  for (const pack of Object.values(PACKS)) {
    const odds = packOdds(pack);
    const eligible = pack.sets.flatMap(index => SETS[index].cards).filter(card => pack.weights[card.rarity]);
    assert.deepEqual(odds.map(card => card.art), eligible.map(card => card.art));
    assert.deepEqual(packOdds(pack, EDITION, { lucky: 10 }).map(card => card.art), eligible.map(card => card.art));
    for (const [rarity, weight] of Object.entries(pack.weights)) {
      const actual = odds.filter(card => card.rarity === rarity).reduce((sum, card) => sum + card.probability, 0);
      assert(Math.abs(actual - weight / 100) < 1e-10);
    }
    assert(Math.abs(odds.reduce((total, card) => total + card.probability, 0) - 1) < 1e-10);
    let previous = 0;
    for (const card of odds) {
      assert.equal(pullCard(odds, () => previous + card.probability / 2).art, card.art);
      previous += card.probability;
    }
  }
  assert(packOdds(PACKS.collector).find(card => card.rarity === 'uncommon').probability >
    packOdds(PACKS.starter).find(card => card.rarity === 'uncommon').probability);
  assert(packPrice(PACKS.collector, 9000) > packPrice(PACKS.starter, 9000));
});

test('additional rarity weights only count if eligible cards exist', () => {
  const pack = { weights: { common: 55, uncommon: 45, epic: 10 } };
  assert.deepEqual(packOdds(pack), packOdds({ weights: { common: 55, uncommon: 45 } }));
  const future = packOdds(pack, [...EDITION, { art: 'future', rarity: 'epic' }]);
  assert.equal(future.at(-1).probability, 10 / 110);
});

test('foil rolls are independent and selected by pack', () => {
  const draw = pack => generateCard('pigeon', 1200, 92, 1, () => 0.02, pack.foilChance);
  assert.equal(draw(PACKS.starter).foil, false);
  assert.equal(draw(PACKS.collector).foil, true);
  assert.equal(draw(PACKS.starter).condition, draw(PACKS.collector).condition);
});

test('discoveries survive even when sold, foil history is separate and reset keeps mute', () => {
  const record = { id: 1, art: 'tinzo', baseValue: 1200, condition: 85, foil: false };
  const save = readLedger({ muted: true, activePack: { packId: 'collector', cards: [record] } }, EDITION);
  const card = save.activePack.cards[0];
  assert(recordDiscovery(save, card));
  assert.equal(card.discovery, 'new');
  const recovered = readLedger(JSON.parse(JSON.stringify(save)), EDITION);
  assert(!recordDiscovery(recovered, recovered.activePack.cards[0]));
  const foil = { ...record, id: 2, foil: true };
  assert(recordDiscovery(recovered, foil));
  assert.equal(foil.discovery, 'foil');
  recovered.activePack = null;
  assert.deepEqual(readLedger(recovered, EDITION).discovered, ['tinzo']);
  assert.deepEqual(readLedger(recovered, EDITION).foilDiscovered, ['tinzo']);
  assert.deepEqual(resetProgress(recovered), { ...readLedger(null, EDITION), muted: true });
});

test('retired wrappers refund exactly once and opened cards remain sortable', () => {
  for (const [id, price] of [['premium', 3000], ['elite', 6000]]) {
    const old = { wallet: 800, activePack: { packId: id, cards: null },
      packLevels: { starter: { level: 2, xp: 7 }, collector: { level: 4, xp: 12 }, [id]: { level: 3, xp: 1 } } };
    const migrated = readLedger(old, EDITION);
    assert.equal(migrated.wallet, 800 + price);
    assert.equal(migrated.activePack, null);
    assert.equal(migrated.tutorial, null);
    assert.deepEqual(migrated.packLevels, { starter: old.packLevels.starter, collector: old.packLevels.collector });
    assert.equal(readLedger(migrated, EDITION).wallet, 800 + price);
    old.activePack.cards = [{ id: 7, art: 'obelisk-unemployed', condition: 96, foil: true }];
    const opened = readLedger(old, EDITION);
    assert.equal(opened.wallet, 800);
    assert.equal(opened.activePack.packId, null);
    assert.equal(opened.activePack.cards[0].id, 7);
    assert.equal(readLedger(opened, EDITION).activePack.cards[0].art, 'obelisk-unemployed');
  }
});

test('physical objects preserve unique packs, positions and delivery associations on reload', () => {
  const pack = { id: 'desk-2', kind: 'pack', ref: 'void', x: 320, y: 180, angle: -4 };
  const box = { id: 'desk-4', kind: 'upgrade', ref: 'steady', x: 618, y: 208, angle: 3 };
  const ledger = readLedger({
    wallet: 3500,
    activePack: { id: 'desk-1', packId: 'starter', cards: null },
    deskObjects: [pack, box, { ...pack, id: 'desk-3', ref: 'collector', y: 300 }],
    upgradeOrders: [{ id: 'steady', level: 1 }],
  }, EDITION);
  assert.equal(ledger.activePack.id, 'desk-1');
  assert.equal(ledger.nextDeskId, 5);
  assert.deepEqual(ledger.deskObjects, [pack, box, { ...pack, id: 'desk-3', ref: 'collector', y: 300 }]);
  assert.deepEqual(readLedger(JSON.parse(JSON.stringify(ledger)), EDITION), ledger);
});
