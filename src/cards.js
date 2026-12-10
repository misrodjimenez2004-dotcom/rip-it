import { UPGRADES, GRADE_RATES } from './progression.js';
import { PACKS, xpRequired } from './packs.js';

export const PACK_VALUES = [1200, 2200, 1600];
export const FOIL_CHANCE = 0.01;
export const NEAR_MINT = 72;
const TIERS = [
  { min: 95, name: 'Gem Mint', rate: 150, wear: 0, color: '#c3f5a4' },
  { min: 83, name: 'Mint', rate: 125, wear: 1, color: '#cbeac2' },
  { min: 64, name: 'Near Mint', rate: 100, wear: 2, color: '#ffdfae' },
  { min: 42, name: 'Lightly Played', rate: 75, wear: 3, color: '#ffc29b' },
  { min: 0, name: 'Damaged', rate: 40, wear: 4, color: '#ffacaa' },
];

const currency = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });
export const money = cents => currency.format(cents / 100).replace(/\.00$/, '');
export const conditionTier = condition => TIERS.find(tier => condition >= tier.min);
export const ungradedValue = card => Math.round(card.baseValue * conditionTier(card.condition).rate * (card.foil ? 5 : 1) / 100);

export const cardValue = card => Math.round(ungradedValue(card) * (GRADE_RATES[card.grade] ?? 100) / 100);

export function generateCard(art, baseValue, ripQuality, id, random = Math.random, foilChance = FOIL_CHANCE) {
  // Always draw foil independently, before applying condition variation.
  const foil = random() < foilChance;
  const variation = Math.floor(random() * 7) - 3;
  const condition = Math.min(100, Math.max(ripQuality >= 95 ? 95 : 0, ripQuality + variation));
  return { id, art, baseValue, condition, foil };
}

export function variantsFor(collection, art) {
  return collection.filter(card => card.art === art);
}

export function isBetterCopy(incoming, previous) {
  return !previous || incoming.condition > previous.condition ||
    (incoming.condition === previous.condition && cardValue(incoming) > cardValue(previous));
}

export function keepBest(collection, incoming) {
  const index = collection.findIndex(card => card.art === incoming.art && card.foil === incoming.foil);
  if (index < 0) {
    collection.push(incoming);
    return null;
  }
  const previous = collection[index];
  if (!isBetterCopy(incoming, previous)) return incoming;
  collection[index] = incoming;
  return previous;
}

export function finishFiling(ledger, id, toTray = false) {
  const card = ledger.filing[0];
  if (!card || card.id !== id) return false;
  const previous = ledger.collection.find(item => item.art === card.art && item.foil === card.foil);
  if (!toTray && !isBetterCopy(card, previous)) return false;
  const queued = toTray ? card : keepBest(ledger.collection, card);
  ledger.filing.shift();
  if (queued) ledger.pending.push(queued);
  return true;
}

export function readLedger(record, edition) {
  const defaults = { wallet: 9000, muted: false, collection: [], pending: [], filing: [], activePack: null, discovered: [], foilDiscovered: [], grading: [], graded: [], upgrades: {}, upgradeOrders: [], packLevels: {}, nextId: 1, nextDeskId: 1, deskObjects: [], tutorial: 'welcome' };
  if (!record) return defaults;
  const cards = new Map(edition.map(({ art, baseValue }, index) => [art, baseValue ?? PACK_VALUES[index % PACK_VALUES.length]]));
  const seen = new Set();
  let nextId = Number.isSafeInteger(record.nextId) && record.nextId > 0 &&
    record.nextId < Number.MAX_SAFE_INTEGER - 1024 ? record.nextId : 1;
  // Allocate missing IDs above every saved ID, including other destinations.
  for (const group of [record.pending, record.collection, record.filing, record.activePack?.cards, record.graded,
    Array.isArray(record.grading) ? record.grading.map(item => item?.card) : undefined]) {
    if (!Array.isArray(group)) continue;
    for (const entry of group) {
      if (Number.isSafeInteger(entry?.id) && entry.id > 0 && entry.id < Number.MAX_SAFE_INTEGER - 1024) {
        nextId = Math.max(nextId, entry.id + 1);
      }
    }
  }
  function normalize(entry) {
    const item = typeof entry === 'string' ? { art: entry } : entry;
    if (!cards.has(item?.art)) return null;
    const id = Number.isSafeInteger(item.id) && item.id > 0 && item.id < Number.MAX_SAFE_INTEGER - 1024
      ? item.id
      : nextId++;
    if (seen.has(id)) return null;
    seen.add(id);
    nextId = Math.max(nextId, id + 1);
    // Use the current price catalog for every saved copy without changing its identity.
    const baseValue = cards.get(item.art);
    const hasCondition = Number.isInteger(item.condition) && item.condition >= 0 && item.condition <= 100;
    const condition = hasCondition ? item.condition : NEAR_MINT;
    const card = { id, art: item.art, baseValue, condition, foil: hasCondition && item.foil === true };
    if (Number.isInteger(item.grade) && item.grade >= 1 && item.grade <= 10 &&
        typeof item.certificate === 'string' && /^GCC-[A-Z0-9-]+$/.test(item.certificate)) {
      card.grade = item.grade;
      card.certificate = item.certificate;
    }
    if (item.discovery === 'new' || item.discovery === 'foil') card.discovery = item.discovery;
    if (item.xpAwarded === true) card.xpAwarded = true;
    return card;
  }
  const collection = [];
  const pending = Array.isArray(record.pending) ? record.pending.map(normalize).filter(Boolean) : [];
  for (const entry of Array.isArray(record.collection) ? record.collection : []) {
    const card = normalize(entry);
    if (!card) continue;
    const duplicate = keepBest(collection, card);
    if (duplicate) pending.push(duplicate);
  }
  const filing = Array.isArray(record.filing) ? record.filing.map(normalize).filter(Boolean) : [];
  const graded = Array.isArray(record.graded) ? record.graded.map(normalize).filter(card => card?.grade) : [];
  const grading = Array.isArray(record.grading) ? record.grading.flatMap(item => {
    if (!Number.isInteger(item?.required) || item.required < 3 || item.required > 6 ||
       !Number.isInteger(item.remaining) || item.remaining < 0 || item.remaining > item.required) return [];
    const card = normalize(item.card);
    return card?.grade ? [{ card, remaining: item.remaining, required: item.required, ...(item.opened === true ? { opened: true } : {}) }] : [];
  }) : [];
  const upgrades = {};
  for (const [id, upgrade] of Object.entries(UPGRADES)) {
    const level = record.upgrades?.[id];
    if (Number.isInteger(level) && level > 0) upgrades[id] = Math.min(level, upgrade.max);
  }
  const upgradeOrders = [];
  for (const order of Array.isArray(record.upgradeOrders) ? record.upgradeOrders : []) {
    if (order && Object.hasOwn(UPGRADES, order.id) && order.level === (upgrades[order.id] ?? 0) + 1 &&
        order.level <= UPGRADES[order.id].max && !upgradeOrders.some(item => item.id === order.id)) {
      upgradeOrders.push({ id: order.id, level: order.level });
    }
  }
  const packLevels = {};
  for (const id of Object.keys(PACKS)) {
    const progress = record.packLevels?.[id];
    if (Number.isInteger(progress?.level) && progress.level >= 0 && progress.level <= 60 &&
        Number.isFinite(progress.xp) && progress.xp >= 0 && progress.xp < xpRequired(progress.level)) {
      packLevels[id] = { level: progress.level, xp: progress.xp };
    }
  }
  const activeCards = Array.isArray(record.activePack?.cards)
    ? record.activePack.cards.map(normalize).filter(Boolean)
    : null;
  const retiredPrice = new Map([['premium', 3000], ['elite', 6000]]).get(record.activePack?.packId);
  const refund = retiredPrice && !activeCards ? retiredPrice : 0;
  const packId = Object.hasOwn(PACKS, record.activePack?.packId) ? record.activePack.packId :
    retiredPrice || record.activePack?.packId === null ? null : 'starter';
  const activePack = record.activePack && !refund && (!activeCards || activeCards.length)
    ? { packId, cards: activeCards, ...(/^desk-[1-9]\d*$/.test(record.activePack.id) ? { id: record.activePack.id } : {}), ...(record.activePack.recovery && !activeCards ? { recovery: true } : {}) } : null;
  const owned = [...collection, ...pending, ...filing, ...graded, ...grading.map(item => item.card)];
  const known = list => Array.isArray(list) ? list.filter(art => cards.has(art)) : [];
  const foilDiscovered = [...new Set([...known(record.foilDiscovered),
    ...owned.filter(card => card.foil).map(card => card.art)])];
  const discovered = [...new Set([...known(record.discovered), ...foilDiscovered, ...owned.map(card => card.art)])];
  const wallet = Number.isSafeInteger(record.wallet) && record.wallet >= 0 ? record.wallet :
    Number.isSafeInteger(record.credits) && record.credits >= 0 &&
    record.credits <= Number.MAX_SAFE_INTEGER / 100 ? record.credits * 100 : defaults.wallet;
  const deskObjects = [];
  for (const object of Array.isArray(record.deskObjects) ? record.deskObjects : []) {
    if (!object || !/^desk-[1-9]\d*$/.test(object.id) || deskObjects.some(saved => saved.id === object.id) ||
        ![object.x, object.y, object.angle].every(Number.isFinite)) continue;
    const valid = object.kind === 'pack' ? Object.hasOwn(PACKS, object.ref) :
      object.kind === 'grading' ? grading.some(item => item.remaining === 0 && item.card.id === object.ref) :
      object.kind === 'upgrade' && upgradeOrders.some(item => item.id === object.ref);
    if (valid) deskObjects.push({ id: object.id, kind: object.kind, ref: object.ref,
      x: object.x, y: object.y, angle: object.angle });
  }
  const nextDeskId = Math.max(1, Number.isSafeInteger(record.nextDeskId) ? record.nextDeskId : 1,
    ...deskObjects.map(object => Number(object.id.slice(5)) + 1));
  const steps = ['welcome', 'buy', 'rip', 'inspect', 'keep', 'sell', 'checkout', 'file',
    'computer', 'grading', 'xp', 'done'];
  const tutorial = steps.includes(record.tutorial) ? record.tutorial : null;
  return {
    deskObjects, nextDeskId, tutorial, wallet: wallet + refund, muted: Boolean(record.muted), collection, pending, filing, activePack, nextId, discovered, foilDiscovered, grading, graded, upgrades, upgradeOrders, packLevels,
  };
}

export function recordDiscovery(ledger, card) {
  const first = !ledger.discovered.includes(card.art);
  const firstFoil = card.foil && !ledger.foilDiscovered.includes(card.art);
  if (first) ledger.discovered.push(card.art);
  if (firstFoil) ledger.foilDiscovered.push(card.art);
  if (firstFoil || first) card.discovery = firstFoil ? 'foil' : 'new';
  return firstFoil || first;
}

export function resetProgress(ledger) {
  return { ...readLedger(null, []), muted: ledger.muted };
}
