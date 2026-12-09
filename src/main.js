import Phaser from 'phaser';
import { CollectionBinder } from './binder.js';
import './store.css';

const WIDTH = 960;
const HEIGHT = 600;
const WORK = { x: 475, y: 307 };
const PACK = { w: 161, h: 242 };
const CARD = { w: 196, h: 196 * 502 / 374 };
const SEAM = -88;
const PRICE = 30;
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
const PACK_VALUES = [12, 22, 16];
const SETS = [{ name: 'Starter Set', cards: EDITION }];
const CARD_IDS = new Set(SETS.flatMap(set => set.cards.map(card => card.art)));
const CUES = ['crinkle', 'tear', 'slide', 'place', 'sell', 'page', 'sleeve', 'book-close', 'register'];
const STATUS = document.querySelector('#status');
const DESK = document.querySelector('#desk');
const STORE = document.querySelector('#store');
const BUY = document.querySelector('#buy-pack');
const SHOP_PRICE = document.querySelector('#shop-price');
const PRODUCT = STORE.querySelector('.product img');
const CHECKOUT = document.querySelector('#checkout');
const dollars = new Intl.NumberFormat('en-US', {
  style: 'currency', currency: 'USD', maximumFractionDigits: 0,
});
const money = value => dollars.format(value);
const clamp = Phaser.Math.Clamp;

function savedDesk() {
  try {
    const record = JSON.parse(localStorage.getItem('rip-it-desk'));
    if (Number.isSafeInteger(record?.credits) && record.credits >= 0) {
      return {
        credits: record.credits,
        kept: Number.isSafeInteger(record.kept) && record.kept >= 0 ? record.kept : 0,
        muted: Boolean(record.muted),
        collection: Array.isArray(record.collection)
          ? [...new Set(record.collection.filter(art => CARD_IDS.has(art)))] : [],
        pending: Array.isArray(record.pending)
          ? record.pending.filter(card => CARD_IDS.has(card?.art) && PACK_VALUES.includes(card.value)) : [],
      };
    }
  } catch {
    // The desk remains playable when storage is unavailable.
  }
  return { credits: 90, kept: 0, muted: false, collection: [], pending: [] };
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
    this.nextCard = 0;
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
    this.renderTray();
    this.hint('BUY A PACK TO BEGIN', 'Buy a pack to begin.');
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

  updateControls() {
    BUY.disabled = this.phase !== 'shop' || this.book.active || Boolean(this.checkingOut);
    CHECKOUT.hidden = this.book.active;
    this.hintText.setVisible(!this.book.active);
    CHECKOUT.disabled = this.book.active || this.checkingOut || !this.ledger.pending.length;
    SHOP_PRICE.textContent = money(this.ledger.credits < PRICE ? 0 : PRICE);
  }

  save() {
    if (!this.checkingOut) this.cashLabel.setText('WALLET ' + money(this.ledger.credits));
    this.binderLabel.setText('BINDER  ' + this.ledger.collection.length + '/' + CARD_IDS.size);
    const pending = this.ledger.pending;
    this.trayLabel.setText(pending.length + (pending.length === 1 ? ' CARD' : ' CARDS') + '  ·  ' +
      money(pending.reduce((sum, card) => sum + card.value, 0)));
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
    if (this.ledger.credits >= PRICE) this.ledger.credits -= PRICE;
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
        this.phase = 'sealed';
        this.addTearGuide();
        this.hint('TEAR ACROSS THE TOP', 'Drag across the top seam to open the pack.');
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
    this.guide = this.add.graphics().setDepth(12);
    for (let offset = -66; offset <= 66; offset += 12) {
      this.guide.fillStyle(0xffedba, 0.83).fillRect(WORK.x + offset, WORK.y + SEAM, 6, 2);
    }
    for (const side of [-1, 1]) {
      const x = WORK.x + side * 91;
      const y = WORK.y + SEAM + 1;
      this.guide.fillStyle(0xffdb8e, 1).fillTriangle(x, y, x + side * 7, y - 5, x + side * 7, y + 5);
    }
    this.guidePulse = this.tweens.add({
      targets: this.guide, alpha: 0.45, duration: 660, ease: 'Sine.InOut', yoyo: true, repeat: -1,
    });
  }

  clearGuide() {
    this.guidePulse?.stop();
    this.guide?.destroy();
    this.guide = null;
    this.guidePulse = null;
  }

  press(pointer) {
    if (this.gesture || this.book.active) return;
    const x = pointer.x + this.cameras.main.scrollX;
    if (this.phase === 'sealed') {
      const dx = x - this.pack.x;
      const dy = pointer.y - this.pack.y;
      if (Math.abs(dy - SEAM) <= 27 && Math.abs(dx) >= 43 && Math.abs(dx) <= 108) {
        this.startTear(pointer, dx < 0 ? 1 : -1);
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
    this.gesture = { type: 'card', id: pointer.id, x: x, y: pointer.y };
    this.play('slide', 0.34);
    card.setDepth(26);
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

    const card = this.cards[0];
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

  startTear(pointer, direction) {
    this.clearGuide();
    this.play('crinkle', 0.55);
    const left = WORK.x - PACK.w / 2;
    const right = WORK.x + PACK.w / 2;
    const y = WORK.y + SEAM;
    this.gesture = {
      type: 'tear', id: pointer.id, direction, start: direction > 0 ? left : right,
      reached: 0, tick: -30, points: [{ x: direction > 0 ? left : right, y }],
    };

    this.topShape = this.make.graphics({ add: false });
    this.baseShape = this.make.graphics({ add: false });
    this.topMask = this.topShape.createGeometryMask();
    this.baseMask = this.baseShape.createGeometryMask();
    this.flap = this.add.image(WORK.x, WORK.y, 'pack')
      .setDisplaySize(PACK.w, PACK.h).setDepth(13).setMask(this.topMask);
    this.pack.setMask(this.baseMask);
    this.tearLine = this.add.graphics().setDepth(14);
    this.traceTear(pointer);
  }

  traceTear(pointer) {
    const g = this.gesture;
    const x = pointer.x + this.cameras.main.scrollX;
    const progress = clamp((x - g.start) * g.direction, 0, PACK.w);
    const bandY = WORK.y + SEAM;
    if (progress < g.reached || Math.abs(pointer.y - bandY) > 58) return;
    while (g.reached + 5 <= progress) {
      g.reached += 5;
      g.points.push({
        x: g.start + g.reached * g.direction,
        y: bandY + clamp((pointer.y - bandY) * 0.43, -15, 15) + Phaser.Math.Between(-3, 3),
      });
    }
    if (g.reached - g.tick >= 27) {
      this.play('crinkle', 0.44, Phaser.Math.FloatBetween(0.95, 1.23));
      g.tick = g.reached;
    }

    if (progress >= PACK.w - 8) {
      g.points.push({ x: g.start + PACK.w * g.direction, y: g.points.at(-1).y });
      this.redrawTear(g, 8);
      this.openPack(g.points);
      return;
    }
    this.redrawTear(g, 1 + g.reached / 26);
  }

  redrawTear(g, lift) {
    const left = WORK.x - PACK.w / 2;
    const right = WORK.x + PACK.w / 2;
    const top = WORK.y - PACK.h / 2 - 15;
    const bottom = WORK.y + PACK.h / 2 + 2;
    const bandY = WORK.y + SEAM;
    const torn = g.points.map(({ x, y }) => {
      const behindTip = g.reached - (x - g.start) * g.direction;
      return { x, y: y - lift * clamp(behindTip / 24, 0, 1) };
    });
    const tip = g.points.at(-1);
    const intact = g.reached < PACK.w - 8
      ? [{ x: tip.x + g.direction * Math.min(14, PACK.w - g.reached), y: bandY },
        { x: g.direction > 0 ? right : left, y: bandY }]
      : [];
    const points = [...g.points, ...intact].sort((a, b) => a.x - b.x);
    const upperEdge = [...torn, ...intact].sort((a, b) => b.x - a.x);
    this.baseShape.clear().fillStyle(0xffffff)
      .fillPoints([...points, { x: right, y: bottom }, { x: left, y: bottom }], true);
    this.topShape.clear().fillStyle(0xffffff)
      .fillPoints([{ x: left, y: top }, { x: right, y: top }, ...upperEdge], true);

    this.tearLine.clear().lineStyle(2, 0xffe1a4, 0.95).strokePoints(g.points, false);
    for (const point of g.points.slice(-8, -1).filter((_, i) => i % 3 === 0)) {
      const fold = { x: point.x - g.direction * 8, y: point.y + 12 };
      this.tearLine.lineStyle(1, 0x402138, 0.7).lineBetween(point.x, point.y + 2, fold.x, fold.y);
      this.tearLine.lineStyle(1, 0xffba94, 0.7).lineBetween(point.x + 2, point.y + 4, fold.x + 2, fold.y);
    }
  }

  resetTear() {
    this.cleanTear();
    this.addTearGuide();
    this.hint('TEAR ACROSS THE TOP', 'Start again at either end of the top seam.');
  }

  cleanTear() {
    this.pack.clearMask();
    this.flap.clearMask();
    this.tearLine.destroy();
    this.flap.destroy();
    this.topMask.destroy();
    this.baseMask.destroy();
    this.topShape.destroy();
    this.baseShape.destroy();
  }

  openPack(points) {
    this.phase = 'opening';
    const direction = this.gesture.direction;
    this.gesture = null;
    this.hint('STARTER PACK', 'Wrapper opened. The cards are sliding out.');
    this.play('tear', 0.85);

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

    this.cards = PACK_VALUES.map((value, i) => {
      const entry = EDITION[this.nextCard];
      this.nextCard = (this.nextCard + 1) % EDITION.length;
      return this.makeCard({ ...entry, value }, i);
    });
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
    const face = this.add.image(0, 0, entry.art).setDisplaySize(CARD.w, CARD.h);
    const card = this.add.container(WORK.x, WORK.y + 42 + index * 3, [face])
      .setDepth(14 - index * 0.4);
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
    const entry = this.cards[0].entry;
    this.phase = 'sorting';
    this.hint('‹ KEEP   ·   TRAY ›  ' + money(entry.value),
      entry.name + '. Swipe left to keep or right to queue for ' + money(entry.value) + '.');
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
      return this.add.image(x, y, entry.art).setDisplaySize(48, 48 * 502 / 374)
        .setAngle(((index * 29 + 17) % 47) - 23);
    });
  }

  checkout() {
    if (CHECKOUT.disabled || this.gesture || !this.ledger.pending.length) return;
    this.checkingOut = true;
    const before = this.ledger.credits;
    const amount = this.ledger.pending.reduce((sum, card) => sum + card.value, 0);

    // Commit the whole transaction before any animation, with one storage write.
    this.ledger.pending = [];
    this.ledger.credits += amount;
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
        this.cashLabel.setText('WALLET ' + money(this.ledger.credits));
        this.updateControls();
      },
    });
  }

  flyCard(card, selling) {
    const target = selling ? { x: this.trayX, y: TRAY.y } : { x: this.binderX, y: BINDER.y };
    this.play('slide', 0.63);
    this.tweens.add({
      targets: card, x: selling ? target.x - 38 : 292, y: selling ? target.y - 118 : 151,
      scale: 0.74, angle: selling ? 20 : -26, duration: 178, ease: 'Quad.Out',
      onUpdate: () => this.syncShadow(card),
      onComplete: () => this.tweens.add({
        targets: card, ...target, scale: 0.31, angle: selling ? 33 : 9,
        alpha: 0.15, duration: selling ? 225 : 340, ease: 'Cubic.InOut',
        onUpdate: () => {
          this.syncShadow(card);
          card.dropShadow.alpha = card.alpha * 0.55;
        },
        onComplete: () => {
          card.dropShadow.destroy();
          card.destroy();
          if (selling) {
            this.ledger.pending.push({ art: card.entry.art, value: card.entry.value });
            this.renderTray();
          } else {
            this.ledger.kept++;
            if (!this.ledger.collection.includes(card.entry.art)) this.ledger.collection.push(card.entry.art);
          }
          this.save();
          this.play('place', selling ? 0.66 : 0.81);
          this.sparkles(target.x, target.y, selling ? 9 : 5);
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
