import { button, closeWindow, element, gameWindow, windowOpen } from './shop.js';
import { EDITION } from './packs.js';
import { cardValue, conditionTier, money, ungradedValue } from './cards.js';
import { enableCardTilt, inspectionFace } from './perspective-card.js';
import { buyUpgrade, capacity, deliveryPacks, GRADE_LABELS, GRADING_FEE, gradeRange,
  levelOf, moveGradedCard, UPGRADES, upgradePrice } from './progression.js';

const NAMES = new Map(EDITION.map(card => [card.art, card.name]));
const GRADE = document.querySelector('#grade-card');
const upgradeEffect = {
  steady: level => '+' + level * 10 + '% cutting tolerance',
  lucky: level => '+' + level * 5 + '% weight for uncommon and above',
  foil: level => '+' + (level * 0.15).toFixed(2) + ' percentage points of foil chance',
  capacity: level => 2 + level + ' grading slots',
  express: level => 6 - level + ' packs per future submission',
};

function image(asset, alt, className) {
  const artwork = element('img', '', className);
  artwork.src = '/art/' + asset + '.png';
  artwork.alt = alt;
  return artwork;
}

function group(className, ...nodes) {
  const block = element('div', '', className);
  block.append(...nodes);
  return block;
}

export class ServiceDesk {
  constructor(scene, signal) {
    this.scene = scene;
    this.computer = scene.add.image(0, 493, 'ship-computer').setScale(1.72).setDepth(3)
      .setInteractive({ useHandCursor: true });
    this.computer.on('pointerup', () => this.openComputer());
    this.parcel = scene.add.image(0, 440, 'shipping-box').setScale(1.42).setDepth(5)
      .setVisible(false).setInteractive({ useHandCursor: true });
    this.parcel.on('pointerup', () => this.openParcel());
    this.progress = scene.label(0, 565, '', 10, '#ffdfac').setOrigin(0.5).setDepth(4);
    GRADE.addEventListener('click', () => this.gradeDialog(), { signal });
  }

  layout(left, checkoutX, checkoutY, scale, trayX) {
    this.computer.x = left + 80;
    this.progress.x = this.computer.x;
    this.parcelX = trayX - 140;
    if (!this.arriving && !this.opening) this.parcel.x = this.parcelX;
    GRADE.style.left = checkoutX + 'px';
    GRADE.style.top = checkoutY + 'px';
    GRADE.style.setProperty('--ui', scale + 'px');
  }

  update() {
    const { scene } = this;
    const idle = scene.phase === 'shop' && !scene.book.active && !scene.deskInspection;
    GRADE.hidden = scene.phase !== 'sorting' || scene.book.active || Boolean(scene.deskInspection) || Boolean(scene.gesture);
    const deliveries = scene.ledger.grading;
    const ready = deliveries.filter(item => item.remaining === 0).length;
    const working = deliveries.find(item => item.remaining > 0);
    this.progress.setText(ready ? ready + (ready === 1 ? ' GCC DELIVERY' : ' GCC DELIVERIES') :
      working ? (working.required - working.remaining) + '/' + working.required + ' PACKS OPENED' : '');
    if (idle && ready && !this.parcel.visible && !this.opening) {
      this.arriving = true;
      this.parcel.setPosition(this.parcelX + 66, -60).setTexture('shipping-box')
        .setAngle(12).setVisible(true);
      scene.play('page', 0.42, 0.83);
      scene.tweens.add({
        targets: this.parcel, x: this.parcelX, y: 440, angle: -5, duration: 480, ease: 'Back.Out',
        onComplete: () => {
          this.arriving = false;
          this.parcel.x = this.parcelX;
          scene.play('book-close', 0.44);
        },
      });
    } else if (!ready && !this.opening) {
      this.parcel.setVisible(false);
    }
  }

  openComputer() {
    const { scene } = this;
    if (this.computerBusy || windowOpen() || scene.book.active || scene.deskInspection ||
        scene.gesture || !['shop', 'sealed', 'sorting'].includes(scene.phase)) return;
    this.computerBusy = true;
    scene.play('place', 0.45, 1.2);
    scene.tweens.add({
      targets: this.computer, scale: 1.91, duration: 112, yoyo: true, ease: 'Sine.InOut',
      onComplete: () => {
        this.computerBusy = false;
        if (!windowOpen()) this.upgradeShop();
      },
    });
  }

  upgradeShop(confirmed = '') {
    const { scene } = this;
    const wallet = element('p', 'Wallet ' + money(scene.ledger.wallet), 'pack-metadata');
    const list = group('upgrade-list');
    const previousScroll = document.querySelector('.upgrade-list')?.scrollTop ?? 0;
    for (const [id, upgrade] of Object.entries(UPGRADES)) {
      const level = levelOf(scene.ledger.upgrades, id);
      const atMax = level >= upgrade.max;
      const price = upgradePrice(id, level);
      const purchase = button(atMax ? 'MAX LEVEL' : 'BUY ' + money(price), () => {
        if (!buyUpgrade(scene.ledger, id)) return;
        scene.refreshRipPattern();
        scene.save();
        scene.play('register', 0.48, 1.08);
        this.upgradeShop(upgrade.name + ' upgraded!');
      });
      purchase.disabled = atMax || scene.ledger.wallet < price;
      purchase.setAttribute('aria-label', 'Upgrade ' + upgrade.name + ' for ' + money(price));
      const panel = group('upgrade-row',
        element('h3', upgrade.name + ' · ' + level + ' / ' + upgrade.max),
        element('p', 'Current  ' + upgradeEffect[id](level)),
        element('p', atMax ? 'Fully upgraded' : 'Next  ' + upgradeEffect[id](level + 1)), purchase);
      list.append(panel);
    }
    const tabs = group('service-actions',
      button('GCC SHIPMENTS', () => this.shipments()),
      button('GRADED STORAGE', () => this.storage()));
    const confirmation = element('p', confirmed, confirmed ? 'upgrade-confirmation' : '');
    gameWindow('SHIP & RIP', wallet, tabs, confirmation, list);
    list.scrollTop = previousScroll;
  }

  gradeDialog() {
    const { scene } = this;
    if (windowOpen() || scene.phase !== 'sorting' || scene.book.active || scene.deskInspection ||
        scene.gesture || !scene.cards.length) return;
    const card = scene.cards[0].entry;
    const range = gradeRange(card.condition);
    const slots = capacity(scene.ledger.upgrades);
    const used = scene.ledger.grading.length;
    const usedText = (slots - used) + ' / ' + slots + ' grading slots available';
    const confirm = button('SUBMIT FOR ' + money(GRADING_FEE), () => {
      if (!scene.sendForGrading(card.id)) return;
      closeWindow();
    });
    confirm.disabled = card.grade || scene.ledger.wallet < GRADING_FEE || used >= slots;
    gameWindow('Official GCC · Submit card',
      group('grading-submit',
        image('gcc-envelope', 'Official GCC envelope'),
        group('grade-facts',
          element('h3', NAMES.get(card.art)),
          element('p', conditionTier(card.condition).name + (card.foil ? ' · Foil' : '')),
          element('p', 'Ungraded value  ' + money(ungradedValue(card))),
          element('p', 'Grading fee  ' + money(GRADING_FEE)),
          element('p', 'Estimated grade  ' + range.min + '–' + range.max),
          element('p', usedText),
          element('p', 'Delivery after ' + deliveryPacks(scene.ledger.upgrades) + ' more completed packs'),
          confirm)));
  }

  shipments() {
    const list = group('upgrade-list');
    const shipments = this.scene.ledger.grading;
    if (!shipments.length) list.append(element('p', 'No cards at Official GCC.'));
    for (const item of shipments) {
      list.append(group('upgrade-row', element('h3', NAMES.get(item.card.art)),
        element('p', item.remaining === 0 ? 'Delivered to your desk' :
          (item.required - item.remaining) + '/' + item.required + ' PACKS OPENED')));
    }
    gameWindow('Official GCC · Shipments',
      element('p', shipments.length + ' / ' + capacity(this.scene.ledger.upgrades) + ' grading slots occupied'), list,
      button('BACK TO SHIP & RIP', () => this.upgradeShop()));
  }

  openParcel() {
    const { scene } = this;
    if (this.opening || this.arriving || windowOpen() || scene.phase !== 'shop' ||
        scene.book.active || scene.deskInspection || !scene.ledger.grading.some(item => item.remaining === 0)) return;
    this.opening = true;
    scene.play('box-open', 0.71);
    scene.tweens.add({
      targets: this.parcel, angle: 4, scale: 1.58, duration: 180, ease: 'Cubic.Out',
      onComplete: () => {
        this.parcel.setTexture('shipping-open').setScale(1.42).setAngle(-5);
        this.opening = false;
        this.envelopeWindow();
      },
    });
  }

  envelopeWindow() {
    const envelope = button('', () => {
      if (envelope.disabled) return;
      envelope.disabled = true;
      envelope.classList.add('unsealing');
      this.scene.play('page', 0.82);
      this.scene.time.delayedCall(135, () => {
        if (envelope.isConnected) envelope.querySelector('img').src = '/art/gcc-envelope-open.png';
      });
      this.scene.time.delayedCall(330, () => {
        if (envelope.isConnected && windowOpen()) this.showNextDelivery();
      });
    });
    envelope.classList.add('gcc-envelope-button');
    envelope.setAttribute('aria-label', 'Open Official GCC envelope');
    envelope.append(image('gcc-envelope', ''), element('strong', 'OPEN ENVELOPE'));
    gameWindow('Official GCC · Delivery',
      group('delivery-contents',
        image('shipping-open', 'Opened shipping box', 'delivery-box'),
        element('h3', 'OFFICIAL GCC'),
        element('p', 'OFFICIAL GRADING CARD COMPANY'), envelope));
  }

  showNextDelivery() {
    const shipment = this.scene.ledger.grading.find(item => item.remaining === 0);
    if (!shipment) {
      this.scene.play('place', 0.55);
      closeWindow();
      return;
    }
    this.slabWindow(shipment.card, true);
  }

  storage() {
    const list = group('upgrade-list');
    if (!this.scene.ledger.graded.length) list.append(element('p', 'No slabs stored yet.'));
    for (const card of this.scene.ledger.graded) {
      list.append(group('upgrade-row',
        element('h3', NAMES.get(card.art) + ' · ' + card.grade),
        element('p', card.certificate + ' · ' + money(cardValue(card))),
        button('INSPECT SLAB', () => this.slabWindow(card, false))));
    }
    gameWindow('Official GCC · Graded storage', list, button('BACK TO SHIP & RIP', () => this.upgradeShop()));
  }

  slabWindow(card, delivery) {
    const { scene } = this;
    const rig = group('inspection-rig slab-rig');
    rig.setAttribute('aria-label', 'Drag to tilt graded slab');
    const slab = group('inspection-face slab-face',
      inspectionFace(scene, card),
      image('gcc-slab', 'Transparent Official GCC grading slab', 'slab-frame'),
      group('slab-label',
        element('b', 'OFFICIAL GCC'),
        element('strong', NAMES.get(card.art)),
        element('span', GRADE_LABELS[card.grade]),
        element('span', card.certificate),
        element('em', String(card.grade))));
    rig.append(slab);
    enableCardTilt(rig, slab);
    const choose = destination => {
      if (!moveGradedCard(scene.ledger, card.id, destination)) return;
      scene.renderTray();
      scene.save();
      scene.play('place', 0.62);
      if (delivery) this.showNextDelivery();
      else this.storage();
    };
    const details = group('grade-facts',
      element('h3', NAMES.get(card.art)),
      element('p', 'GRADE ' + card.grade + ' · ' + GRADE_LABELS[card.grade], 'grade-result'),
      element('p', conditionTier(card.condition).name + (card.foil ? ' · Foil' : '')),
      element('p', 'Ungraded  ' + money(ungradedValue(card))),
      element('p', 'Graded value  ' + money(cardValue(card))),
      element('p', card.certificate),
      button('SEND TO TRAY', () => choose('tray')));
    if (delivery) details.append(button('KEEP SLAB', () => choose('storage')));
    else details.append(button('BACK TO STORAGE', () => this.storage()));
    if (delivery) scene.play(card.grade >= 9 ? 'foil' : 'sleeve', card.grade >= 9 ? 0.76 : 0.62);
    gameWindow('Official GCC · Grading result', group('slab-result' + (card.grade >= 9 ? ' high-grade' : ''), rig, details));
  }
}
