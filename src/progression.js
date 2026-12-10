export const UPGRADES = {
  steady: { name: 'Steady Rip', price: 3500, max: 10 },
  lucky: { name: 'Lucky Pull', price: 10000, max: 10 },
  foil: { name: 'Foil Finder', price: 15000, max: 10 },
  capacity: { name: 'Grading Capacity', price: 12500, max: 6 },
  express: { name: 'Express Shipping', price: 25000, max: 3 },
};
export const GRADING_FEE = 500;
export const levelOf = (upgrades, id) => upgrades?.[id] ?? 0;
export const toleranceBonus = upgrades => 1 + levelOf(upgrades, 'steady') * 0.10;
export const rarityBonus = upgrades => 1 + levelOf(upgrades, 'lucky') * 0.05;
export const foilBonus = upgrades => levelOf(upgrades, 'foil') * 0.0015;
export const capacity = upgrades => 2 + levelOf(upgrades, 'capacity');
export const deliveryPacks = upgrades => Math.max(3, 6 - levelOf(upgrades, 'express'));

export function upgradePrice(id, level) {
  let price = UPGRADES[id].price;
  for (let i = 0; i < level; i++) price = Math.round(price * 1.8 / 100) * 100;
  return price;
}

export function buyUpgrade(ledger, id) {
  if (!Object.hasOwn(UPGRADES, id)) return false;
  const level = levelOf(ledger.upgrades, id);
  const { max } = UPGRADES[id];
  const price = upgradePrice(id, level);
  const order = { id, level: level + 1 };
  const queue = ledger.upgradeOrders ??= [];
  if (level >= max || ledger.wallet < price || queue.some(item => item.id === id)) return false;
  ledger.wallet -= price;
  queue.push(order);
  return true;
}

export function openUpgrade(ledger, id) {
  const index = ledger.upgradeOrders.findIndex(item => item.id === id);
  if (index < 0) return false;
  const order = ledger.upgradeOrders[index];
  if (order.level !== levelOf(ledger.upgrades, id) + 1 || order.level > UPGRADES[id].max) return false;
  ledger.upgradeOrders.splice(index, 1);
  ledger.upgrades[id] = order.level;
  return true;
}

const GRADE_RANGES = [
  { threshold: 95, min: 9, max: 10 },
  { threshold: 83, min: 8, max: 9 },
  { threshold: 64, min: 6, max: 8 },
  { threshold: 42, min: 4, max: 6 },
  { threshold: 0, min: 1, max: 4 },
];
export const gradeRange = condition => GRADE_RANGES.find(range => condition >= range.threshold);
export const GRADE_RATES = [0, 75, 75, 75, 75, 100, 100, 150, 200, 300, 500];
export const GRADE_LABELS = ['', 'Damaged', 'Poor', 'Heavily Played', 'Lightly Played',
  'Lightly Played', 'Near Mint', 'Near Mint', 'Mint', 'Mint', 'Gem Mint'];

export function openGradingPackage(ledger, id) {
  const item = ledger.grading.find(shipment => shipment.remaining === 0 && shipment.card.id === id);
  if (!item || item.opened) return false;
  item.opened = true;
  return true;
}

export function rollGrade(condition, random = Math.random) {
  const { threshold, min, max } = gradeRange(condition);
  const next = GRADE_RANGES.findLast(range => range.threshold > threshold)?.threshold ?? 101;
  const position = (condition - threshold) / (next - threshold);
  return Math.min(max, Math.max(min, Math.round(min + (max - min) * (position * 0.63 + random() * 0.37))));
}

export function submitGrading(ledger, id, certificate, random = Math.random) {
  const card = ledger.activePack?.cards?.[0];
  if (!card || card.id !== id || card.grade || ledger.wallet < GRADING_FEE ||
      ledger.grading.length >= capacity(ledger.upgrades)) return null;
  const required = deliveryPacks(ledger.upgrades);
  const submission = { card: { ...card, grade: rollGrade(card.condition, random), certificate }, remaining: required, required };
  ledger.wallet -= GRADING_FEE;
  ledger.activePack.cards.shift();
  if (!ledger.activePack.cards.length) ledger.activePack = null;
  ledger.grading.push(submission);
  return submission;
}

export function advanceDeliveries(ledger) {
  for (const shipment of ledger.grading) {
    if (shipment.remaining > 0) shipment.remaining--;
  }
}

export function moveGradedCard(ledger, id, destination) {
  const delivery = ledger.grading.findIndex(item => item.remaining === 0 && item.opened && item.card.id === id);
  const stored = ledger.graded.findIndex(card => card.id === id);
  if (delivery < 0 && (stored < 0 || destination !== 'tray')) return false;
  const card = delivery >= 0 ? ledger.grading.splice(delivery, 1)[0].card : ledger.graded.splice(stored, 1)[0];
  (destination === 'tray' ? ledger.pending : ledger.graded).push(card);
  return true;
}

export function canRecover(ledger, starterPrice) {
  return ledger.wallet < starterPrice && !ledger.deskObjects?.some(object => object.kind === 'pack') && !ledger.activePack && !ledger.pending.length &&
    !ledger.filing.length && !ledger.graded.length && !ledger.grading.some(item => item.remaining === 0);
}

export function completeRecovery(ledger, starterPrice) {
  if (!ledger.activePack?.recovery) return false;
  ledger.wallet = Math.max(ledger.wallet, starterPrice);
  ledger.activePack = null;
  return true;
}
