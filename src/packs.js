export const EDITION = [
  { art: 'pigeon', name: 'Blue-Eyed White Pigeon', rarity: 'common' },
  { art: 'exhaustia', name: 'Exhaustia', rarity: 'uncommon' },
  { art: 'hairball', name: 'Hairball', rarity: 'common' },
  { art: 'janitor', name: 'Celtic Janitor', rarity: 'common' },
  { art: 'wizard', name: 'Part-Time Wizard', rarity: 'uncommon' },
  { art: 'lizard', name: 'Red-Eyed Black Lizard', rarity: 'uncommon' },
  { art: 'jar', name: 'Jar of Debt', rarity: 'uncommon' },
  { art: 'tinzo', name: 'Tinzo', rarity: 'common' },
];

export const PACKS = {
  starter: { id: 'starter', name: 'Starter Pack', texture: 'pack', price: 3000,
    count: 3, foilChance: 0.01, weights: { common: 80, uncommon: 20 } },
  collector: { id: 'collector', name: 'Collector Pack', texture: 'pack-collector', price: 5500,
    count: 3, foilChance: 0.04, weights: { common: 55, uncommon: 45 } },
};

export const packPrice = (pack, wallet) =>
  pack.id === 'starter' && wallet < pack.price ? 0 : pack.price;

export function packOdds(pack, edition = EDITION) {
  const count = new Map();
  for (const card of edition) count.set(card.rarity, (count.get(card.rarity) ?? 0) + 1);
  const weight = rarity => Math.max(0, pack.weights[rarity] || 0);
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
