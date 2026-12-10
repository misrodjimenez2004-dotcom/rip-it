import test from 'node:test';
import assert from 'node:assert/strict';
import { EDITION, PACKS, packOdds, packPrice, pullCard } from '../src/packs.js';
import { generateCard, recordDiscovery, readLedger, resetProgress } from '../src/cards.js';

test('each pack draws from its eligible rarities and advertised odds total 100%', () => {
  for (const pack of Object.values(PACKS)) {
    const odds = packOdds(pack);
    assert.deepEqual(odds.map(card => card.art), EDITION.filter(card => pack.weights[card.rarity]).map(card => card.art));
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
  const pack = { ...PACKS.collector, weights: { common: 55, uncommon: 45, epic: 10 } };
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
