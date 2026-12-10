import { foilBonus, rarityBonus } from './progression.js';

export const EDITION = [
  { art: 'pigeon', name: 'Blue-Eyed White Pigeon', rarity: 'common', baseValue: 300 },
  { art: 'exhaustia', name: 'Exhaustia', rarity: 'uncommon', baseValue: 600 },
  { art: 'hairball', name: 'Hairball', rarity: 'common', baseValue: 100 },
  { art: 'janitor', name: 'Celtic Janitor', rarity: 'common', baseValue: 200 },
  { art: 'wizard', name: 'Part-Time Wizard', rarity: 'uncommon', baseValue: 500 },
  { art: 'lizard', name: 'Red-Eyed Black Lizard', rarity: 'uncommon', baseValue: 500 },
  { art: 'jar', name: 'Jar of Debt', rarity: 'uncommon', baseValue: 400 },
  { art: 'tinzo', name: 'Tinzo', rarity: 'common', baseValue: 300 },
];

export const PACKS = {
  starter: { id: 'starter', name: 'Starter Pack', texture: 'pack', price: 700,
    count: 3, pattern: 'straight', foilChance: 0.01, weights: { common: 80, uncommon: 20 } },
  collector: { id: 'collector', name: 'Collector Pack', texture: 'pack-collector', price: 2500,
    count: 3, pattern: 'wave', foilChance: 0.04, weights: { common: 55, uncommon: 45 } },
};

export const packPrice = pack => pack.price;
export const foilOdds = (pack, upgrades) => Math.min(1, pack.foilChance + foilBonus(upgrades));

export function packOdds(pack, edition = EDITION, upgrades) {
  const count = new Map();
  for (const card of edition) count.set(card.rarity, (count.get(card.rarity) ?? 0) + 1);
  const weight = rarity => Math.max(0, pack.weights[rarity] || 0) * (rarity === 'common' ? 1 : rarityBonus(upgrades));
  const total = [...count.keys()].reduce((sum, rarity) => sum + weight(rarity), 0);
  return edition.flatMap(card => weight(card.rarity) && total
    ? [{ ...card, probability: weight(card.rarity) / total / count.get(card.rarity) }]
    : []);
}

export function pullCard(odds, random = Math.random) {
  let roll = random();
  for (const card of odds) {
    roll -= card.probability;
    if (roll < 0) return card;
  }
  return odds.at(-1);
}
