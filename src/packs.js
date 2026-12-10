import { foilBonus, rarityBonus } from './progression.js';

const original = [
  { art: 'pigeon', name: 'Blue-Eyed White Pigeon', rarity: 'common', baseValue: 300 },
  { art: 'exhaustia', name: 'Exhaustia', rarity: 'uncommon', baseValue: 600 },
  { art: 'hairball', name: 'Hairball', rarity: 'common', baseValue: 100 },
  { art: 'janitor', name: 'Celtic Janitor', rarity: 'common', baseValue: 200 },
  { art: 'wizard', name: 'Part-Time Wizard', rarity: 'uncommon', baseValue: 500 },
  { art: 'lizard', name: 'Red-Eyed Black Lizard', rarity: 'uncommon', baseValue: 500 },
  { art: 'jar', name: 'Jar of Debt', rarity: 'uncommon', baseValue: 400 },
  { art: 'tinzo', name: 'Tinzo', rarity: 'common', baseValue: 300 },
];

const additions = [
  { art: 'kuribroke', name: 'Kuribroke', rarity: 'common', baseValue: 200 },
  { art: 'baby-debt-dragon', name: 'Baby Debt Dragon', rarity: 'common', baseValue: 300 },
  { art: 'mild-swordsman', name: 'Swordsman of Mild Inconvenience', rarity: 'common', baseValue: 200 },
  { art: 'space-toaster', name: 'Mystical Space Toaster', rarity: 'common', baseValue: 100 },
  { art: 'summoned-intern', name: 'Summoned Intern', rarity: 'uncommon', baseValue: 500 },
  { art: 'barrel-hamster', name: 'Barrel Hamster', rarity: 'uncommon', baseValue: 600 },
  { art: 'buster-blunder', name: 'Buster Blunder', rarity: 'rare', baseValue: 1800 },
  { art: 'dark-magiciant', name: 'Dark Magician’t', rarity: 'rare', baseValue: 2200 },
  { art: 'winged-kuriball', name: 'Winged Kuriball', rarity: 'common', baseValue: 200 },
  { art: 'houseplant', name: 'Man-Eater Houseplant', rarity: 'common', baseValue: 300 },
  { art: 'penguin', name: 'Penguin Soldiern’t', rarity: 'common', baseValue: 200 },
  { art: 'germaphobe', name: 'Giant Germaphobe', rarity: 'common', baseValue: 100 },
  { art: 'restriction-notice', name: 'Thousand-Eyes Restriction Notice', rarity: 'uncommon', baseValue: 500 },
  { art: 'tax-force', name: 'Goblin Tax Force', rarity: 'uncommon', baseValue: 600 },
  { art: 'slacker-dragon', name: 'Slacker the Sky Dragon', rarity: 'rare', baseValue: 2500 },
  { art: 'obelisk-unemployed', name: 'Obelisk the Unemployed', rarity: 'rare', baseValue: 3000 },
];
export const SETS = [
  { name: 'Starter Set', cards: original },
  { name: 'Set 2', cards: additions.slice(0, 8) },
  { name: 'Set 3', cards: additions.slice(8) },
];
export const EDITION = SETS.flatMap(set => set.cards);

export const PACKS = {
  starter: { id: 'starter', name: 'Starter Pack', texture: 'pack', price: 700,
    count: 3, pattern: 'straight', foilChance: 0.01, weights: { common: 80, uncommon: 20 } },
  collector: { id: 'collector', name: 'Collector Pack', texture: 'pack-collector', price: 1500,
    unlock: ['starter', 1], count: 4, pattern: 'wave', foilChance: 0.025, weights: { common: 60, uncommon: 35, rare: 5 } },
  premium: { id: 'premium', name: 'Premium Pack', texture: 'pack-premium', price: 3000,
    unlock: ['collector', 3], count: 4, pattern: 'doubleWave', foilChance: 0.04, weights: { common: 40, uncommon: 45, rare: 15 } },
  elite: { id: 'elite', name: 'Elite Pack', texture: 'pack-elite', price: 6000,
    unlock: ['premium', 5], count: 5, pattern: 'roundedZigzag', foilChance: 0.06, weights: { common: 20, uncommon: 50, rare: 30 } },
};

const rarityXP = { common: 1, uncommon: 3, rare: 8 };
export const xpRequired = level => Math.round(100 * 1.6 ** level);
export const packProgress = (ledger, id) => ledger.packLevels?.[id] ?? { level: 0, xp: 0 };
export const packUnlocked = (ledger, pack) => !pack.unlock || packProgress(ledger, pack.unlock[0]).level >= pack.unlock[1];
export const unlockRequirement = pack => PACKS[pack.unlock[0]].name + ' level ' + pack.unlock[1];

export function grantRevealXP(ledger, card) {
  const id = ledger.activePack?.packId;
  if (!PACKS[id] || card.xpAwarded) return null;
  const before = Object.values(PACKS).filter(pack => !packUnlocked(ledger, pack));
  const current = packProgress(ledger, id);
  const rarity = EDITION.find(entry => entry.art === card.art).rarity;
  const factor = card.condition >= 95 ? 1.5 : card.condition >= 83 ? 1.25 :
    card.condition >= 64 ? 1 : card.condition >= 42 ? 0.75 : 0.5;
  let { level, xp } = current;
  xp += rarityXP[rarity] * factor * (card.foil ? 2 : 1);
  while (xp >= xpRequired(level)) {
    xp -= xpRequired(level);
    level++;
  }
  ledger.packLevels[id] = { level, xp };
  card.xpAwarded = true;
  return level > current.level ? { pack: PACKS[id], level, unlock: before.find(pack => packUnlocked(ledger, pack)) } : null;
}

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
