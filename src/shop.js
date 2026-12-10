import { PACKS, foilOdds, packOdds, packPrice } from './packs.js';
import { money } from './cards.js';

const COLORS = {
  common: '#dad9d9', uncommon: '#8aca84', rare: '#79aef1', epic: '#bd89ee',
  legendary: '#ffd368', mythic: '#eb777c', secret: 'linear-gradient(140deg,#ffafac,#a1f5d3,#b2a2ff)',
};
const percentage = new Intl.NumberFormat('en-US', { style: 'percent', maximumFractionDigits: 6 });
const shelf = document.querySelector('.products');
const dialog = document.querySelector('#game-dialog');
const title = dialog.querySelector('h2');
const body = dialog.querySelector('.dialog-content');
const dialogClose = dialog.querySelector('.dialog-close');

export function element(tag, text, className) {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  if (className) node.className = className;
  return node;
}

export function button(text, action) {
  const control = element('button', text, 'game-button');
  control.type = 'button';
  control.addEventListener('click', action);
  return control;
}

export function openPackInfo(pack, ledger, tutorial) {
  const odds = packOdds(pack, undefined, ledger.upgrades);
  const discovered = odds.filter(card => ledger.discovered.includes(card.art)).length;
  title.textContent = pack.name;
  body.replaceChildren(
    element('p', money(packPrice(pack, ledger.wallet)) + '  ·  ' + pack.count + ' cards per pack', 'pack-metadata'),
    element('p', 'Foil chance per card  ' + percentage.format(foilOdds(pack, ledger.upgrades))),
    element('p', discovered + ' / ' + odds.length + ' discovered  ·  ' +
      percentage.format(discovered / odds.length) + ' complete'),
  );
  const list = element('ul', '', 'odds-list');
  list.setAttribute('aria-label', 'Per-card pull odds');
  list.tabIndex = 0;
  for (const card of odds) {
    const row = element('li');
    const known = ledger.discovered.includes(card.art);
    const dot = element('span', '', 'rarity-dot');
    dot.style.background = COLORS[card.rarity];
    dot.title = card.rarity;
    dot.setAttribute('role', 'img');
    dot.setAttribute('aria-label', card.rarity);
    const portrait = known ? element('img') : element('span', '?', 'mystery-thumb');
    if (known) {
      portrait.src = '/art/cards/' + card.art + '.png';
      portrait.alt = '';
    }
    const name = element('span', known ? card.name : '???');
    const chance = element('strong', percentage.format(card.probability));
    row.append(dot, portrait, name, chance);
    list.append(row);
  }
  if (tutorial?.step === 'xp' && pack.id === 'starter') {
    body.append(element('p', 'Next collection · Collector Pack unlocks at Starter Pack level 1.'),
      button('GOT IT', () => { closeWindow(); tutorial.go('done'); }));
  }
  body.append(element('h3', 'Per-card pull odds'), list);
  showDialog();
}

function showDialog() {
  if (!dialog.open) dialog.showModal();
  dialogClose.focus();
}

export function gameWindow(name, ...children) {
  title.textContent = name;
  body.replaceChildren(...children);
  showDialog();
  return body;
}

export function closeWindow() {
  dialog.close();
}

export function windowOpen() {
  return dialog.open;
}

export function bindShop(scene, signal) {
  const controls = [];
  for (const pack of Object.values(PACKS)) {
    const product = element('article', '', 'product');
    const display = element('div', '', 'product-art');
    const art = element('img');
    art.src = '/art/' + pack.texture + '.png';
    art.alt = pack.name + ' wrapper';
    art.draggable = false;
    display.append(art);
    const price = element('p', '', 'product-price');
    let suppress = false;
    let buyingSince = null;
    const buy = button('BUY PACK', () => {
      if (suppress || dialog.open) { suppress = false; return; }
      scene.buy(pack, art);
    });
    buy.addEventListener('pointerdown', () => {
      buyingSince = performance.now();
      suppress = false;
    });
    buy.addEventListener('pointerup', () => {
      if (buyingSince !== null && performance.now() - buyingSince >= 450) suppress = true;
      buyingSince = null;
    });
    buy.setAttribute('aria-label', 'Buy ' + pack.name);
    if (pack.id === 'starter') buy.id = 'buy-pack';
    else buy.id = 'buy-' + pack.id;
    const xp = element('div', '', 'pack-xp');
    xp.append(element('span'));
    xp.setAttribute('role', 'progressbar');
    xp.setAttribute('aria-valuemin', '0');
    xp.setAttribute('aria-label', pack.name + ' experience');
    const progress = element('p', '', 'pack-progress');
    const lock = element('p', '', 'pack-lock');
    display.tabIndex = 0;
    display.setAttribute('aria-label', 'Hold for ' + pack.name + ' information');
    display.addEventListener('keydown', event => {
      if (event.key !== 'Enter' && event.key !== ' ') return;
      if (event.repeat) return;
      event.preventDefault();
      openPackInfo(pack, scene.ledger, scene.tutorial);
    });
    const summary = element('div', '', 'product-summary');
    summary.append(element('h2', pack.name), price, progress, xp, lock);
    product.append(display, summary, buy);
    shelf.append(product);

    let hold;
    let timer;
    const cancel = () => { clearTimeout(timer); hold = null; };
    product.addEventListener('pointerdown', event => {
      if (event.button !== 0 || hold || event.target.closest('button')) return;
      suppress = false;
      hold = { id: event.pointerId, x: event.clientX, y: event.clientY };
      timer = setTimeout(() => {
        if (!hold) return;
        hold = null;
        openPackInfo(pack, scene.ledger, scene.tutorial);
      }, 450);
    });
    product.addEventListener('pointermove', event => {
      if (hold?.id === event.pointerId &&
        Math.hypot(hold.x - event.clientX, hold.y - event.clientY) > 11) cancel();
    });
    for (const type of ['pointerup', 'pointercancel', 'pointerleave']) product.addEventListener(type, cancel);
    product.addEventListener('contextmenu', event => event.preventDefault());
    signal.addEventListener('abort', () => { cancel(); product.remove(); }, { once: true });
    controls.push({ pack, price, buy, xp, progress, lock });
  }

  dialogClose.addEventListener('click', () => dialog.close(), { signal });
  document.querySelector('#settings').addEventListener('click', () => {
    title.textContent = 'Settings';
    body.replaceChildren(button('REPLAY TUTORIAL', () => scene.tutorial.replay()), button('RESET PROGRESS', () => {
      title.textContent = 'Reset progress?';
      body.replaceChildren(
        element('p', 'This clears your wallet, collection, discoveries, pack levels, upgrades, pending orders, grading shipments, and pending cards in this browser. Your sound setting will be kept.'),
        button('CANCEL', () => dialog.close()),
        button('YES, RESET PROGRESS', () => scene.resetOwnProgress()),
      );
      body.querySelector('button').focus();
    }));
    showDialog();
  }, { signal });
  return controls;
}
