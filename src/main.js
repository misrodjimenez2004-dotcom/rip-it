import Phaser from 'phaser';
import { CollectionBinder } from './binder.js';
import './store.css';
import { CARD_WIDTH, CARD_HEIGHT, createCardView, drawFoil } from './card-view.js';
import { PACK_VALUES, money, cardValue, conditionTier, generateCard, keepBest, readLedger } from './cards.js';
import { RIP_TOLERANCE, ripColor, ripResult, scoreRip } from './rip.js';

const WIDTH = 960;
const HEIGHT = 600;
const WORK = { x: 475, y: 307 };
const PACK = { w: 161, h: 242 };
const CARD = { w: CARD_WIDTH, h: CARD_HEIGHT };
const SEAM = -88;
const PRICE = 3000;
const RIP = { left: WORK.x - PACK.w / 2, right: WORK.x + PACK.w / 2, y: WORK.y + SEAM };
const BINDER = { x: 803, y: 188 };
const TRAY = { x: 803, y: 425 };
const EDITION = [
  { art: 'pigeon', name: 'Blue-Eyed White Pigeon' },
  { art: 'exhaustia', name: 'Exhaustia' },
  { art: 'hairball', name: 'Hairball' },
  { art: 'janitor', name: 'Celtic Janitor' },
  { art: 'wizard', name: 'Part-Time Wizard' },
  { art: 'lizard', name: 'Red-Eyed Black Lizard' },
  { art: 'jar', name: 'Jar of Debt' },
  { art: 'tinzo', name: 'Tinzo' },
];
const SETS = [{ name: 'Starter Set', cards: EDITION }];
const CARD_IDS = new Set(SETS.flatMap(set => set.cards.map(card => card.art)));
const CARD_NAMES = new Map(EDITION.map(card => [card.art, card.name]));
const CUES = ['crinkle', 'tear', 'slide', 'place', 'sell', 'page', 'sleeve', 'book-close', 'register', 'foil'];
const STATUS = document.querySelector('#status');
const DESK = document.querySelector('#desk');
const STORE = document.querySelector('#store');
const BUY = document.querySelector('#buy-pack');
const SHOP_PRICE = document.querySelector('#shop-price');
const PRODUCT = STORE.querySelector('.product img');
const CHECKOUT = document.querySelector('#checkout');
const clamp = Phaser.Math.Clamp;

function savedDesk() {
  try {
    return readLedger(JSON.parse(localStorage.getItem('rip-it-desk')), EDITION);
  } catch {
    return readLedger(null, EDITION);
  }
}

class CollectorDesk extends Phaser.Scene {
  preload() {
    for (const key of ['desk', 'pack', 'binder', 'tray']) {
      this.load.image(key, '/art/' + key + '.png');
    }
    for (const art of CARD_IDS) this.load.image(art, '/art/cards/' + art + '.png');
    for (const key of CUES) this.load.audio(key, '/audio/' + key + '.mp3');
  }

  create() {
    this.phase = 'shop';
    this.ledger = savedDesk();
    this.sound.mute = Boolean(this.ledger.muted);
    this.cards = [];
    this.soldCards = [];
    this.foilViews = new Set();
    this.foilReveals = new Set();
    this.nextFoilFrame = 0;
    this.add.image(WIDTH / 2, HEIGHT / 2, 'desk').setDisplaySize(1600, HEIGHT);
    this.book = new CollectionBinder(this, SETS);
    const controls = new AbortController();
    BUY.addEventListener('click', () => this.buy(), { signal: controls.signal });
    CHECKOUT.addEventListener('click', () => this.checkout(), { signal: controls.signal });

    this.cashLabel = this.label(0, 24, '', 18, '#fff0ce').setOrigin(1, 0);
    this.muteLabel = this.label(0, 47, '', 13, '#f7e6d5').setOrigin(1, 0);
    this.muteLabel.setPadding(15, 18, 0, 18).setInteractive({ useHandCursor: true });
    this.muteLabel.on('pointerdown', () => {
      this.ledger.muted = !this.ledger.muted;
      this.sound.mute = this.ledger.muted;
      this.save();
      if (!this.ledger.muted) this.play('place', 0.38);
    });

    this.binder = this.add.image(0, BINDER.y, 'binder').setScale(2).setInteractive({ useHandCursor: true });
    this.binder.on('pointerup', () => this.book.open());
    this.binderLabel = this.label(0, 313, '', 14, '#fff0e7').setOrigin(0.5);
    this.sellTray = this.add.image(0, TRAY.y + 4, 'tray').setScale(2);
    this.trayLabel = this.label(0, 521, '', 13, '#e3fff5').setOrigin(0.5);
    this.hintText = this.label(WORK.x, 548, '', 13, '#fff0ce').setOrigin(0.5).setDepth(30);
    this.layoutDesk(this.scale.gameSize);
    this.scale.on(Phaser.Scale.Events.RESIZE, this.layoutDesk, this);
    const hudObserver = new ResizeObserver(() => this.layoutControls());
    hudObserver.observe(this.game.canvas);
    this.game.canvas.addEventListener('touchcancel', () => this.cancel(), {
      capture: true, signal: controls.signal,
    });
    this.renderTray();
    this.restorePack();
    this.save();

    this.input.on('pointerdown', this.press, this);
    this.input.on('pointermove', this.move, this);
    this.input.on('pointerup', this.release, this);
    this.input.on('pointerupoutside', this.cancel, this);
    this.game.events.on(Phaser.Core.Events.BLUR, this.cancel, this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.game.events.off(Phaser.Core.Events.BLUR, this.cancel, this);
      this.scale.off(Phaser.Scale.Events.RESIZE, this.layoutDesk, this);
      controls.abort();
      hudObserver.disconnect();
    });
  }

  layoutDesk({ width }) {
    this.cancel();
    const margin = (width - WIDTH) / 2;
    const camera = this.cameras.main;
    camera.setScroll(-margin, 0);
    const previousTrayX = this.trayX;
    this.binderX = BINDER.x + margin;
    this.trayX = TRAY.x + margin;
    this.cashLabel.x = WIDTH - 42 + margin;
    this.muteLabel.x = this.cashLabel.x;
    this.binder.x = this.binderX;
    this.binderLabel.x = this.binderX;
    this.sellTray.x = this.trayX;
    this.trayLabel.x = this.trayX;
    if (this.deskInspection) {
      this.deskInspection.setX(this.inspectionX(width));
      this.deskInspectionShade.setDisplaySize(width * 0.75, HEIGHT);
    }
    this.book.layout({ left: -margin + width * 0.25, right: -margin + width });
    for (const card of this.soldCards) card.x += this.trayX - previousTrayX;
    this.layoutControls();
  }

  layoutControls() {
    const bounds = this.game.canvas.getBoundingClientRect();
    const desk = DESK.getBoundingClientRect();
    if (!bounds.width) return;
    const scale = bounds.height / HEIGHT;
    const x = bounds.left - desk.left;
    const y = bounds.top - desk.top;
    STORE.style.left = x + 'px';
    STORE.style.top = y + 'px';
    STORE.style.width = bounds.width * 0.25 + 'px';
    STORE.style.height = bounds.height + 'px';
    STORE.style.setProperty('--ui', scale + 'px');
    STORE.hidden = false;
    CHECKOUT.style.setProperty('--ui', scale + 'px');
    CHECKOUT.style.width = 172 * scale + 'px';
    CHECKOUT.style.left = x + (this.trayX - this.cameras.main.scrollX - 86) * scale + 'px';
    CHECKOUT.style.top = y + 542 * scale + 'px';
  }

  label(x, y, value, size, color) {
    return this.add.text(x, y, value, {
      fontFamily: 'DeskPixel, monospace', fontSize: size, color,
      resolution: 1, padding: { top: 2, bottom: 3 },
      shadow: { offsetX: 2, offsetY: 2, color: '#220f14', fill: true },
    });
  }

  hint(visible, spoken = visible) {
    this.hintText.setText(visible);
    this.announce(spoken);
  }

  announce(message) {
    STATUS.textContent = message;
  }

  statusText() {
    return STATUS.textContent;
  }

  update(time) {
    if (time < this.nextFoilFrame) return;
    this.nextFoilFrame = time + 33;
    for (const view of this.foilViews) {
      if (view.visible && view.parentContainer?.visible !== false) drawFoil(view, time);
    }
  }

  restorePack() {
    const pack = this.ledger.activePack;
    if (!pack) {
      this.hint('BUY A PACK TO BEGIN', 'Buy a pack to begin.');
      return;
    }
    if (pack.cards) {
      this.phase = 'settling';
      this.cards = pack.cards.map((entry, i) => this.makeCard(entry, i));
      this.settleStack();
      return;
    }
    this.pack = this.add.image(WORK.x, WORK.y, 'pack').setDisplaySize(PACK.w, PACK.h).setDepth(11);
    this.makeShadow(this.pack);
    this.readyPack();
  }

  readyPack() {
    this.phase = 'sealed';
    this.addTearGuide();
    this.hint('START LEFT · FOLLOW THE LINE', 'Start at the left end and drag across the dashed line.');
  }

  inspectionX(width = this.scale.gameSize.width) {
    return this.cameras.main.scrollX + width * 0.625;
  }

  updateControls() {
    const modal = this.book.active || Boolean(this.deskInspection);
    BUY.disabled = this.phase !== 'shop' || modal || Boolean(this.checkingOut);
    CHECKOUT.hidden = modal;
    this.hintText.setVisible(!modal);
    this.conditionLabel?.setVisible(!modal);
    CHECKOUT.disabled = modal || this.checkingOut || !this.ledger.pending.length;
    SHOP_PRICE.textContent = money(this.ledger.wallet < PRICE ? 0 : PRICE);
  }

  save() {
    if (!this.checkingOut) this.cashLabel.setText('WALLET ' + money(this.ledger.wallet));
    this.binderLabel.setText('BINDER  ' + new Set(this.ledger.collection.map(card => card.art)).size + '/' + CARD_IDS.size);
    const pending = this.ledger.pending;
    this.trayLabel.setText(pending.length + (pending.length === 1 ? ' CARD' : ' CARDS') + '  ·  ' +
      money(pending.reduce((sum, card) => sum + cardValue(card), 0)));
    this.muteLabel.setText(this.ledger.muted ? 'SOUND OFF' : 'SOUND ON');
    this.updateControls();
    try {
      localStorage.setItem('rip-it-desk', JSON.stringify(this.ledger));
    } catch {
      // Storage permission is optional.
    }
  }

  play(key, volume = 0.68, rate = 1) {
    if (!this.ledger.muted && this.cache.audio.exists(key)) this.sound.play(key, { volume, rate });
  }

  buy() {
    if (BUY.disabled) return;
    this.phase = 'arriving';
    if (this.ledger.wallet >= PRICE) this.ledger.wallet -= PRICE;
    this.ledger.activePack = { cards: null };
    this.save();
    this.hint('STARTER PACK', 'Pack purchased.');
    this.play('slide', 0.64);

    const picture = PRODUCT.getBoundingClientRect();
    const canvas = this.game.canvas.getBoundingClientRect();
    const x = (picture.left + picture.width / 2 - canvas.left) * HEIGHT / canvas.height +
      this.cameras.main.scrollX;
    const shelf = PRODUCT.closest('.products').getBoundingClientRect();
    const productY = clamp(picture.top + picture.height / 2, shelf.top + 18, shelf.bottom - 18);
    const y = (productY - canvas.top) * HEIGHT / canvas.height;
    this.pack = this.add.image(x, y, 'pack').setScale(1.15).setAngle(-11).setDepth(11);
    this.makeShadow(this.pack);
    this.tweens.add({
      targets: this.pack, x: WORK.x, y: WORK.y, angle: 0,
      scaleX: PACK.w / this.pack.width, scaleY: PACK.h / this.pack.height,
      duration: 500, ease: 'Cubic.Out', onUpdate: () => this.syncShadow(this.pack),
      onComplete: () => {
        this.play('place', 0.44);
        this.readyPack();
      },
    });
  }

  makeShadow(object) {
    const ellipse = this.add.ellipse(object.x + 8, object.y + 14, 151, 216, 0x1d1017, 0.24);
    object.dropShadow = ellipse.setDepth(object.depth - 0.1);
    this.syncShadow(object);
  }

  syncShadow(object) {
    object.dropShadow?.setPosition(object.x + 10, object.y + 13).setAngle(object.angle);
  }

  addTearGuide() {
    this.guide = this.add.graphics().setDepth(15);
    this.paintGuide();
  }

  paintGuide(color = 0xffe2b0) {
    const { left, right, y } = RIP;
    const g = this.guide.clear();
    g.fillStyle(color, 0.18).fillRect(left, y - RIP_TOLERANCE, right - left, RIP_TOLERANCE * 2);
    g.lineStyle(1, color, 0.46).lineBetween(left, y - RIP_TOLERANCE, right, y - RIP_TOLERANCE);
    g.lineStyle(1, color, 0.46).lineBetween(left, y + RIP_TOLERANCE, right, y + RIP_TOLERANCE);
    for (let x = left + 5; x < right - 4; x += 12) {
      g.fillStyle(0x38253e, 0.75).fillRect(x, y - 2, 8, 4);
      g.fillStyle(color, 0.98).fillRect(x, y - 1, 8, 3);
    }
    g.lineStyle(2, color, 0.93).strokeRect(left - 6, y - 5, 10, 10);
    g.lineStyle(2, color, 0.78).lineBetween(right, y - 6, right, y + 6);
  }

  clearGuide() {
    this.guide?.destroy();
    this.guide = null;
  }

  press(pointer) {
    if (this.gesture || this.book.active || this.deskInspection) return;
    const x = pointer.x + this.cameras.main.scrollX;
    if (this.phase === 'sealed') {
      const dx = x - this.pack.x;
      const dy = pointer.y - this.pack.y;
      if (Math.abs(pointer.y - RIP.y) <= 26 && Math.abs(x - RIP.left) <= 23) {
        this.startTear(pointer);
      } else if (Math.abs(dx) <= PACK.w / 2 && Math.abs(dy) <= PACK.h / 2) {
        this.clearGuide();
        this.play('crinkle', 0.38);
        this.gesture = { type: 'pack', id: pointer.id, x: x, y: pointer.y, lastSound: this.time.now };
      }
      return;
    }

    const card = this.cards[0];
    if (this.phase !== 'sorting' || !card ||
        Math.abs(x - WORK.x) > CARD.w / 2 + 8 ||
        Math.abs(pointer.y - WORK.y) > CARD.h / 2 + 8) return;
    this.gesture = { type: 'card', id: pointer.id, x, y: pointer.y, travel: 0 };
    this.play('slide', 0.34);
    card.revealTween?.stop();
    card.setScale(1).setDepth(26);
    card.dropShadow.setDepth(25.9).setVisible(true);
  }

  move(pointer) {
    const gesture = this.gesture;
    if (!gesture || gesture.id !== pointer.id || !pointer.isDown) return;
    if (gesture.type === 'tear') {
      this.traceTear(pointer);
      return;
    }

    const x = pointer.x + this.cameras.main.scrollX;
    const dx = x - gesture.x;
    const dy = pointer.y - gesture.y;
    if (gesture.type === 'pack') {
      this.pack.setPosition(WORK.x + clamp(dx, -185, 185), WORK.y + clamp(dy, -91, 91));
      this.pack.setAngle(clamp(dx / 12, -11, 11));
      this.syncShadow(this.pack);
      if (Math.abs(dx) + Math.abs(dy) > 16 && this.time.now - gesture.lastSound > 145) {
        this.play('crinkle', 0.28, Phaser.Math.FloatBetween(0.88, 1.15));
        gesture.lastSound = this.time.now;
      }
      return;
    }

    gesture.travel = Math.max(gesture.travel, Math.hypot(dx, dy));
    const card = this.cards[0];
    card.foilTilt = clamp(dx / 100, -1, 1);
    card.setPosition(WORK.x + clamp(dx, -330, 330), WORK.y + clamp(dy * 0.72, -145, 145));
    card.setAngle(clamp(dx / 9, -25, 25));
    this.syncShadow(card);
  }

  release(pointer) {
    const gesture = this.gesture;
    if (!gesture || gesture.id !== pointer.id) return;
    if (gesture.type === 'tear') {
      this.traceTear(pointer);
      if (this.phase === 'opening') return;
      this.gesture = null;
      this.resetTear();
      return;
    }
    this.gesture = null;
    if (gesture.type === 'pack') {
      this.returnPack();
    } else {
      const dx = pointer.x + this.cameras.main.scrollX - gesture.x;
      if (Math.abs(dx) >= 97) this.sort(dx > 0);
      else if (gesture.travel < 9 && Math.hypot(dx, pointer.y - gesture.y) < 9) this.inspectDeskCard();
      else this.returnCard();
    }
  }

  cancel() {
    const gesture = this.gesture;
    this.gesture = null;
    if (gesture?.type === 'tear') this.resetTear();
    if (gesture?.type === 'pack') this.returnPack();
    if (gesture?.type === 'card') this.returnCard();
  }

  returnPack() {
    this.phase = 'settling';
    this.tweens.add({
      targets: this.pack, ...WORK, angle: 0, duration: 270, ease: 'Back.Out',
      onUpdate: () => this.syncShadow(this.pack),
      onComplete: () => {
        this.phase = 'sealed';
        this.play('place', 0.34);
        this.addTearGuide();
      },
    });
  }

  startTear(pointer) {
    this.play('crinkle', 0.55);
    const point = this.ripPoint(pointer);
    this.gesture = { type: 'tear', id: pointer.id, tick: RIP.left - 28,
      path: [point], edge: [{ x: RIP.left, y: point.y }] };
    if (point.x > RIP.left) this.gesture.edge.push({ x: point.x, y: point.y });
    this.topShape = this.make.graphics({ add: false });
    this.baseShape = this.make.graphics({ add: false });
    this.topMask = this.topShape.createGeometryMask();
    this.baseMask = this.baseShape.createGeometryMask();
    this.flap = this.add.image(WORK.x, WORK.y, 'pack')
      .setDisplaySize(PACK.w, PACK.h).setDepth(13).setMask(this.topMask);
    this.pack.setMask(this.baseMask);
    this.tearLine = this.add.graphics().setDepth(16);
    this.redrawTear();
  }

  ripPoint(pointer) {
    return { x: pointer.x + this.cameras.main.scrollX, y: pointer.y,
      time: pointer.event?.timeStamp ?? this.time.now };
  }

  traceTear(pointer) {
    const g = this.gesture;
    const previous = g.path.at(-1);
    let point = this.ripPoint(pointer);
    if (point.x === previous.x && point.y === previous.y) return;
    if (point.x >= RIP.right && previous.x < RIP.right) {
      const ratio = (RIP.right - previous.x) / (point.x - previous.x);
      point = { x: RIP.right, y: Phaser.Math.Linear(previous.y, point.y, ratio),
        time: Phaser.Math.Linear(previous.time, point.time, ratio) };
    }
    g.path.push(point);

    // A cut can extend but cannot be undone by moving back over the foil.
    // Scoring still includes the full path, including backwards travel.
    if (point.x >= g.edge.at(-1).x) {
      const tip = g.edge.at(-1).x;
      if (previous.x < tip) {
        const ratio = (tip - previous.x) / (point.x - previous.x);
        g.edge.push({ x: tip, y: Phaser.Math.Linear(previous.y, point.y, ratio) });
      }
      g.edge.push(point);
    }
    if (point.x - g.tick >= 27) {
      this.play('crinkle', 0.40, Phaser.Math.FloatBetween(0.95, 1.23));
      g.tick = point.x;
    }
    if (point.x === RIP.right) {
      this.openPack(g.edge, scoreRip(g.path, RIP));
      return;
    }
    this.redrawTear();
  }

  redrawTear() {
    const { edge, path } = this.gesture;
    const tip = edge.at(-1);
    const intact = [{ x: RIP.right, y: tip.y }];
    const top = Math.min(WORK.y - PACK.h, ...edge.map(point => point.y)) - 2;
    const bottom = Math.max(WORK.y + PACK.h, ...edge.map(point => point.y)) + 2;
    const cut = [...edge, ...intact];
    const flapEdge = edge.map(({ x, y }) => ({ x, y: y - Math.min(5, (tip.x - x) / 8) }));
    this.baseShape.clear().fillStyle(0xffffff)
      .fillPoints([...cut, { x: RIP.right, y: bottom }, { x: RIP.left, y: bottom }], true);
    this.topShape.clear().fillStyle(0xffffff)
      .fillPoints([{ x: RIP.left, y: top }, { x: RIP.right, y: top },
        ...[...flapEdge, ...intact].reverse()], true);

    const current = path.at(-1);
    const color = ripColor(current.y - RIP.y);
    this.paintGuide(color);
    this.tearLine.clear();
    for (let i = 1; i < edge.length; i++) {
      const a = edge[i - 1];
      const b = edge[i];
      this.tearLine.lineStyle(2, ripColor((a.y + b.y) / 2 - RIP.y), 0.98).lineBetween(a.x, a.y, b.x, b.y);
    }
    this.tearLine.fillStyle(color, 0.95).fillRect(current.x - 3, current.y - 3, 6, 6);
  }

  resetTear() {
    this.cleanTear();
    this.addTearGuide();
    this.hint('START LEFT · FOLLOW THE LINE', 'Rip interrupted. Start again at the left end.');
  }

  cleanTear() {
    this.clearGuide();
    this.pack.clearMask();
    this.flap.clearMask();
    this.tearLine.destroy();
    this.flap.destroy();
    this.topMask.destroy();
    this.baseMask.destroy();
    this.topShape.destroy();
    this.baseShape.destroy();
  }

  openPack(points, quality) {
    this.phase = 'opening';
    const direction = 1;
    this.gesture = null;
    const result = ripResult(quality);
    const message = result.title + '  ' + quality + '%';
    this.hint('STARTER PACK', message + '. The cards are sliding out.');
    this.play('tear', 0.85);
    this.floatLabel(WORK.x, WORK.y - 184, message, result.color, 1480);
    if (quality >= 80) this.time.delayedCall(145, () => this.play('place', 0.30, 1.35));

    // Rasterize both irregular halves once so they can rotate independently.
    const textures = this.cutFoil(points);
    this.cleanTear();
    this.pack.setTexture(textures.base).setDisplaySize(PACK.w, PACK.h).setDepth(16);
    const scrap = this.add.image(WORK.x, WORK.y - 7, textures.top)
      .setDisplaySize(PACK.w, PACK.h).setDepth(18);
    this.sparkles(WORK.x + direction * 61, WORK.y + SEAM, 14);

    this.tweens.add({
      targets: scrap, x: WORK.x + direction * 139, y: WORK.y - 77,
      angle: direction * 19, duration: 200, ease: 'Quad.Out',
      onComplete: () => this.tweens.add({
        targets: scrap, x: WORK.x + direction * 202, y: WORK.y + 152,
        angle: direction * 54, alpha: 0, duration: 540, ease: 'Quad.In',
        onComplete: () => {
          scrap.destroy();
          this.textures.remove(textures.top);
        },
      }),
    });

    this.ledger.activePack.cards = PACK_VALUES.map(baseValue => {
      const { art } = EDITION[this.ledger.nextCard];
      this.ledger.nextCard = (this.ledger.nextCard + 1) % EDITION.length;
      return generateCard(art, baseValue, quality, this.ledger.nextId++);
    });
    this.save();
    this.cards = this.ledger.activePack.cards.map((entry, i) => this.makeCard(entry, i));
    this.time.delayedCall(155, () => {
      this.play('slide', 0.79);
      this.cards.forEach((card, i) => this.tweens.add({
        targets: card, x: WORK.x + i * 3, y: WORK.y - 90 + i * 4,
        angle: (i - 1) * -2, duration: 468, delay: i * 42, ease: 'Cubic.Out',
        onUpdate: () => this.syncShadow(card),
      }));
      this.tweens.add({
        targets: this.pack, y: WORK.y + 178, x: WORK.x - 100,
        angle: -31, alpha: 0, duration: 480, delay: 238, ease: 'Sine.In',
        onUpdate: () => {
          this.syncShadow(this.pack);
          this.pack.dropShadow.alpha = 0.45 * this.pack.alpha;
        },
        onComplete: () => {
          this.pack.dropShadow.destroy();
          this.pack.destroy();
          this.textures.remove(textures.base);
          this.settleStack();
        },
      });
    });
  }

  cutFoil(points) {
    const source = this.textures.get('pack').getSourceImage();
    const width = source.width;
    const height = source.height;
    const line = [...points].sort((a, b) => a.x - b.x).map(({ x, y }) => ({
      x: (x - WORK.x + PACK.w / 2) * width / PACK.w,
      y: (y - WORK.y + PACK.h / 2) * height / PACK.h,
    }));
    const make = (key, edge) => {
      const texture = this.textures.createCanvas(key, width, height);
      const ctx = texture.context;
      ctx.beginPath();
      ctx.moveTo(0, edge);
      ctx.lineTo(width, edge);
      for (const point of [...line].reverse()) ctx.lineTo(point.x, point.y);
      ctx.closePath();
      ctx.clip();
      ctx.drawImage(source, 0, 0);
      texture.refresh();
      return key;
    };
    return { top: make('foil-top', 0), base: make('foil-base', height) };
  }

  makeCard(entry, index) {
    const card = createCardView(this, entry, CARD.w)
      .setPosition(WORK.x, WORK.y + 42 + index * 3).setDepth(14 - index * 0.4);
    card.entry = entry;
    this.makeShadow(card);
    card.dropShadow.setVisible(false);
    return card;
  }

  settleStack() {
    this.cards.forEach((card, i) => {
      card.setDepth(20 - i);
      card.dropShadow.setDepth(19.9 - i).setVisible(i === this.cards.length - 1);
      this.tweens.add({
        targets: card, x: WORK.x + i * 3, y: WORK.y + i * 4,
        angle: i * 1.5, duration: 320, ease: 'Back.Out',
        onUpdate: () => this.syncShadow(card),
        onComplete: () => {
          if (i !== 0) return;
          this.play('place', 0.63);
          this.readyCard();
        },
      });
    });
  }

  readyCard() {
    const card = this.cards[0];
    const entry = card.entry;
    const tier = conditionTier(entry.condition);
    const value = money(cardValue(entry));
    card.foilTilt = 0;
    this.phase = 'sorting';
    this.hint('‹ KEEP   ·   TRAY ›  ' + value,
      CARD_NAMES.get(entry.art) + '. ' + tier.name + (entry.foil ? ', Foil' : '') +
      '. Tap to inspect, swipe left to keep or right to queue for ' + value + '.');
    this.conditionLabel?.destroy();
    this.conditionLabel = this.label(WORK.x, 522, tier.name.toUpperCase() + (entry.foil ? '  /  FOIL' : ''),
      11, tier.color).setOrigin(0.5).setDepth(30);
    if (entry.foil && !this.foilReveals.has(entry.id)) {
      this.foilReveals.add(entry.id);
      this.play('foil', 0.82);
      this.floatLabel(WORK.x, WORK.y - 149, 'HOLOGRAPHIC FOIL', '#ffe5ac', 1000);
      this.sparkles(WORK.x, WORK.y - 98, 18);
      card.revealTween = this.tweens.add({ targets: card, scale: 1.06, duration: 130, yoyo: true,
        ease: 'Sine.InOut', onComplete: () => { card.revealTween = null; } });
    }
  }

  floatLabel(x, y, text, color, duration) {
    const callout = this.label(x, y, text, 16, color).setOrigin(0.5).setDepth(42).setScale(0.93);
    this.tweens.add({ targets: callout, y: y - 12, scale: 1, duration: 220, ease: 'Back.Out' });
    this.tweens.add({ targets: callout, alpha: 0, duration: 200, delay: duration - 200,
      onComplete: () => callout.destroy() });
  }

  inspectDeskCard() {
    const original = this.cards[0];
    const { entry } = original;
    const tier = conditionTier(entry.condition);
    const center = this.inspectionX();
    const deskWidth = this.scale.gameSize.width * 0.75;
    const root = this.add.container(center, 300).setDepth(52);
    this.deskInspection = root;
    original.setVisible(false);
    const shade = this.add.rectangle(0, 0, deskWidth, HEIGHT, 0x35213f, 0.84).setInteractive();
    this.deskInspectionShade = shade;
    const card = createCardView(this, entry, CARD.w).setPosition(WORK.x - center, WORK.y - 300);
    const meta = this.label(-215, -15, tier.name.toUpperCase().replace(' ', '\n') +
      '\n\n' + money(cardValue(entry)), 14, tier.color).setOrigin(0.5);
    const variant = this.label(215, -15, entry.foil ? 'FOIL' : 'NORMAL', 13, '#ffebba').setOrigin(0.5);
    const back = this.label(0, 243, 'TAP TO PUT BACK', 13, '#fbe4ff').setOrigin(0.5);
    root.add([shade, card, meta, variant, back]);
    this.updateControls();
    this.conditionLabel?.setVisible(false);
    this.announce('Inspecting ' + CARD_NAMES.get(entry.art) + '. ' + tier.name +
      (entry.foil ? ', foil' : ', normal') + '. Value ' + money(cardValue(entry)) + '.');
    this.play('sleeve', 0.61);
    let moving = true;
    this.tweens.add({ targets: card, x: 0, y: 0, scale: 1.52, duration: 280, ease: 'Cubic.Out',
      onComplete: () => { moving = false; } });
    shade.on('pointermove', pointer => {
      card.foilTilt = clamp((pointer.x + this.cameras.main.scrollX - root.x) / 165, -1, 1);
    });
    shade.on('pointerup', () => {
      if (moving) return;
      moving = true;
      this.play('sleeve', 0.55);
      this.tweens.add({
        targets: card, x: WORK.x - root.x, y: WORK.y - 300, scale: 1, duration: 245, ease: 'Sine.InOut',
        onComplete: () => {
          root.destroy();
          this.deskInspection = null;
          this.deskInspectionShade = null;
          original.setVisible(true);
          this.updateControls();
          this.readyCard();
        },
      });
    });
  }

  returnCard() {
    const card = this.cards[0];
    this.phase = 'settling';
    this.tweens.add({
      targets: card, ...WORK, angle: 0, duration: 270, ease: 'Back.Out',
      onUpdate: () => this.syncShadow(card),
      onComplete: () => {
        this.play('place', 0.40);
        this.readyCard();
      },
    });
  }

  sort(selling) {
    this.conditionLabel?.destroy();
    this.conditionLabel = null;
    this.phase = 'sorting-flight';
    const card = this.cards.shift();
    this.flyCard(card, selling);
  }

  sparkles(x, y, count) {
    const colors = [0xffd178, 0xfca375, 0xffebbc];
    for (let i = 0; i < count; i++) {
      const mote = this.add.rectangle(x, y, i % 3 + 2, 2, colors[i % 3]).setDepth(28);
      this.tweens.add({
        targets: mote, x: x + Phaser.Math.Between(-48, 48), y: y + Phaser.Math.Between(-57, 28),
        alpha: 0, duration: Phaser.Math.Between(190, 440), ease: 'Quad.Out',
        onComplete: () => mote.destroy(),
      });
    }
  }

  renderTray() {
    for (const card of this.soldCards) card.destroy();
    this.soldCards = this.ledger.pending.slice(-18).map((entry, index) => {
      const x = this.trayX + ((index * 27 + 24) % 96) - 48;
      const y = TRAY.y + ((index * 17) % 41) - 20;
      return createCardView(this, entry, 48).setPosition(x, y)
        .setAngle(((index * 29 + 17) % 47) - 23);
    });
  }

  checkout() {
    if (CHECKOUT.disabled || this.gesture || !this.ledger.pending.length) return;
    this.checkingOut = true;
    const before = this.ledger.wallet;
    const amount = this.ledger.pending.reduce((sum, card) => sum + cardValue(card), 0);

    // Commit the whole transaction before any animation, with one storage write.
    this.ledger.pending = [];
    this.ledger.wallet += amount;
    this.save();
    const flying = this.soldCards;
    this.soldCards = [];
    this.play('register', 0.90);
    this.time.delayedCall(150, () => this.play('sell', 0.23));
    this.announce('Checked out ' + money(amount) + '.');
    flying.forEach((card, i) => this.tweens.add({
      targets: card, y: card.y - 48, angle: card.angle + 14, scale: 0.02, alpha: 0,
      delay: i * 16, duration: 240, ease: 'Quad.In', onComplete: () => card.destroy(),
    }));
    const payout = this.label(this.trayX, TRAY.y - 12, '+' + money(amount), 23, '#baf58c')
      .setOrigin(0.5).setDepth(40);
    this.tweens.add({
      targets: payout, y: payout.y - 100, alpha: 0, duration: 880,
      ease: 'Cubic.Out', onComplete: () => payout.destroy(),
    });
    this.sparkles(this.trayX, TRAY.y, 13);
    this.tweens.addCounter({
      from: before, to: before + amount, duration: 570, ease: 'Cubic.Out',
      onUpdate: tween => this.cashLabel.setText('WALLET ' + money(Math.round(tween.getValue()))),
      onComplete: () => {
        this.checkingOut = false;
        this.cashLabel.setText('WALLET ' + money(this.ledger.wallet));
        this.updateControls();
      },
    });
  }

  flyCard(card, selling) {
    const entry = card.entry;
    const previous = this.ledger.collection.find(item => item.art === entry.art && item.foil === entry.foil);
    const routed = !selling && previous && (previous.condition > entry.condition ||
      (previous.condition === entry.condition && cardValue(previous) >= cardValue(entry)));
    const toTray = selling || routed;
    const target = toTray ? { x: this.trayX, y: TRAY.y } : { x: this.binderX, y: BINDER.y };
    this.play('slide', 0.63);
    this.tweens.add({
      targets: card, x: toTray ? target.x - 38 : 292, y: toTray ? target.y - 118 : 151,
      scale: 0.74, angle: toTray ? 20 : -26, duration: 178, ease: 'Quad.Out',
      onUpdate: () => this.syncShadow(card),
      onComplete: () => this.tweens.add({
        targets: card, ...target, scale: 0.31, angle: toTray ? 33 : 9,
        alpha: 0.15, duration: toTray ? 225 : 340, ease: 'Cubic.InOut',
        onUpdate: () => {
          this.syncShadow(card);
          card.dropShadow.alpha = card.alpha * 0.55;
        },
        onComplete: () => {
          card.dropShadow.destroy();
          card.destroy();
          const queued = selling ? entry : keepBest(this.ledger.collection, entry);
          if (queued) {
            this.ledger.pending.push(queued);
            this.renderTray();
            if (!selling) this.floatLabel(this.trayX, TRAY.y - 33, 'DUPLICATE', '#ffdfaa', 920);
          }
          this.ledger.activePack.cards.shift();
          if (!this.ledger.activePack.cards.length) this.ledger.activePack = null;
          this.save();
          this.play('place', toTray ? 0.66 : 0.81);
          this.sparkles(target.x, target.y, toTray ? 9 : 5);
          if (this.cards.length) this.settleStack();
          else {
            this.phase = 'shop';
            this.updateControls();
            this.hint('PACK SORTED', 'Pack sorted. Buy another pack or open the binder.');
          }
        },
      }),
    });
  }
}

const viewportWidth = () => {
  const { width, height } = DESK.getBoundingClientRect();
  return clamp(Math.round(width * HEIGHT / Math.max(1, height)), 800, 1520);
};
await document.fonts.load('12px DeskPixel').catch(() => {});
const game = new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'desk',
  width: viewportWidth(),
  height: HEIGHT,
  backgroundColor: '#211219',
  pixelArt: true,
  scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
  input: { activePointers: 2, touch: { capture: true } },
  scene: CollectorDesk,
});

game.events.once(Phaser.Core.Events.READY, () => {
  const resize = new ResizeObserver(() => {
    const width = viewportWidth();
    if (game.scale.gameSize.width !== width) game.scale.setGameSize(width, HEIGHT);
  });
  resize.observe(DESK);
  game.events.once(Phaser.Core.Events.DESTROY, () => resize.disconnect());
});
