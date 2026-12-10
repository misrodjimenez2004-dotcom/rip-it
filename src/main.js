import { EDITION, PACKS, SETS, foilOdds, grantRevealXP, packOdds, packPrice, packProgress, packUnlocked, pullCard, unlockRequirement, xpRequired } from './packs.js';
import { DeskObjects } from './desk-objects.js';
import { Tutorial } from './tutorial.js';
import { perspectiveCard } from './perspective-card.js';
import { ServiceDesk } from './service-desk.js';
import { advanceDeliveries, canRecover, completeRecovery, submitGrading, toleranceBonus } from './progression.js';
import { bindShop, element, gameWindow } from './shop.js';
import Phaser from 'phaser';
import { CollectionBinder } from './binder.js';
import './store.css';
import './launch.js';
import { CARD_WIDTH, CARD_HEIGHT, createCardView, drawFoil } from './card-view.js';
import { money, cardValue, conditionTier, generateCard, readLedger, recordDiscovery, resetProgress } from './cards.js';
import { sortingSwipe, trackCardDrag } from './card-gesture.js';
import { ripColor, ripDistance, ripPattern, ripResult, scoreRip } from './rip.js';

const WIDTH = 960;
const HEIGHT = 600;
const WORK = { x: 475, y: 307 };
const PACK = { w: 161, h: 242 };
const CARD = { w: CARD_WIDTH, h: CARD_HEIGHT };
const SEAM = -88;
const RIP = { left: WORK.x - PACK.w / 2, right: WORK.x + PACK.w / 2, y: WORK.y + SEAM };
const BINDER = { x: 803, y: 188 };
const TRAY = { x: 803, y: 425 };
const CARD_IDS = new Set(SETS.flatMap(set => set.cards.map(card => card.art)));
const CARD_NAMES = new Map(EDITION.map(card => [card.art, card.name]));
const CUES = ['crinkle', 'tear', 'slide', 'place', 'sell', 'page', 'sleeve', 'book-close', 'register', 'foil', 'discovery', 'box-open', 'level-up'];
const STATUS = document.querySelector('#status');
const DESK = document.querySelector('#desk');
const STORE = document.querySelector('#store');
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
    for (const key of ['desk', 'binder', 'tray', 'ship-computer', 'shipping-box', 'shipping-open', 'gcc-envelope', 'gcc-envelope-open', 'gcc-slab', ...Object.values(PACKS).map(pack => pack.texture)]) {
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
    this.coverCards = [];
    this.add.image(WIDTH / 2, HEIGHT / 2, 'desk').setDisplaySize(1600, HEIGHT);
    this.book = new CollectionBinder(this, SETS);
    const controls = new AbortController();
    this.shopControls = bindShop(this, controls.signal);
    this.service = new ServiceDesk(this, controls.signal);
    this.objects = new DeskObjects(this);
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
    this.waitingLabel = this.label(0, 289, '', 11, '#d9ffb8').setOrigin(0.5).setDepth(4);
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
    const cancelOutsideCanvas = event => {
      if (event.target !== this.game.canvas) this.cancel();
    };
    for (const event of ['mouseup', 'touchend', 'touchcancel']) {
      window.addEventListener(event, cancelOutsideCanvas, { signal: controls.signal });
    }
    this.tutorial = new Tutorial(this);
    this.renderTray();
    this.renderCoverStack();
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
    this.waitingLabel.x = this.binderX;
    for (const item of this.coverCards) {
      item.x = this.coverPosition(item.index).x;
      item.dropShadow.x = item.x + 4;
    }
    this.sellTray.x = this.trayX;
    this.trayLabel.x = this.trayX;
    if (this.deskInspection) {
      this.deskInspection.setX(this.inspectionX(width));
      this.deskInspectionShade.setDisplaySize(width * 0.75, HEIGHT);
    }
    this.deskLeft = -margin + width * 0.25;
    this.book.layout({ left: this.deskLeft, right: -margin + width });
    for (const card of this.soldCards) card.x += this.trayX - previousTrayX;
    this.layoutControls();
    this.objects.layout();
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
    this.service.layout(this.deskLeft, x + (WORK.x - this.cameras.main.scrollX) * scale,
      y + 458 * scale, scale);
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
    this.tutorial.update(time);
    for (const view of this.foilViews) {
      if (view.visible && view.parentContainer?.visible !== false) drawFoil(view, time);
    }
  }

  restorePack() {
    const pack = this.ledger.activePack;
    if (!pack) {
      if (this.ledger.filing.length) this.startFiling();
      else this.shopHint('BUY A PACK TO BEGIN', 'Buy a pack to begin.');
      return;
    }
    if (pack.cards) {
      this.phase = 'settling';
      this.cards = pack.cards.map((entry, i) => this.makeCard(entry, i));
      this.settleStack();
      return;
    }
    this.pack = this.add.image(WORK.x, WORK.y, PACKS[pack.packId].texture).setDisplaySize(PACK.w, PACK.h).setDepth(11);
    this.makeShadow(this.pack);
    this.readyPack();
  }

  readyPack() {
    this.phase = 'sealed';
    this.refreshRipPattern();
    this.addTearGuide();
    this.hint('START LEFT · FOLLOW THE LINE', this.ledger.activePack.recovery
      ? 'Recovery rip. Complete this practice wrapper to restore enough for a Starter Pack.'
      : 'Start at the left end and drag across the dashed line.');
  }

  refreshRipPattern() {
    const pack = PACKS[this.ledger.activePack?.packId];
    if (!pack) return;
    this.cutPattern = ripPattern(RIP, pack.pattern, toleranceBonus(this.ledger.upgrades));
    if (this.guide) this.paintGuide();
  }

  shopHint(text, spoken) {
    if (this.ledger.deskObjects.some(object => object.kind === 'pack' && this.objects.views.get(object.id)?.visible)) {
      this.hint('TAP A PACK TO OPEN', 'Choose an unopened pack on the desk.');
    } else if (canRecover(this.ledger, PACKS.starter.price)) {
      this.hint('RECOVERY RIP AVAILABLE', 'Recovery rip available. Restore your wallet to the Starter Pack price.');
    } else this.hint(text, spoken);
  }

  inspectionX(width = this.scale.gameSize.width) {
    return this.cameras.main.scrollX + width * 0.625;
  }

  updateControls() {
    const modal = this.book.active || Boolean(this.deskInspection);
    for (const { pack, price, buy, xp, progress, lock } of this.shopControls) {
      const recovery = pack.id === 'starter' && canRecover(this.ledger, pack.price);
      const cost = packPrice(pack);
      price.textContent = money(cost);
      const unlocked = packUnlocked(this.ledger, pack);
      const { level, xp: earned } = packProgress(this.ledger, pack.id);
      const required = xpRequired(level);
      xp.setAttribute('aria-valuemax', required);
      xp.setAttribute('aria-valuenow', earned);
      const fill = xp.firstElementChild;
      const width = (earned / required * 100) + '%';
      if (xp.dataset.level !== undefined && Number(xp.dataset.level) < level) {
        fill.animate([
          { width: fill.style.width },
          { width: '100%', offset: 0.68 },
          { width: '100%', offset: 0.86 },
          { width },
        ], { duration: 750, easing: 'steps(12)' });
      }
      xp.dataset.level = level;
      fill.style.width = width;
      progress.textContent = 'LV ' + level + ' · ' + earned + ' / ' + required + ' XP';
      lock.textContent = unlocked ? '' : 'Unlocks at ' + unlockRequirement(pack);
      lock.hidden = unlocked;
      buy.textContent = !unlocked ? 'LOCK' : recovery ? 'RECOVER' : 'BUY';
      buy.setAttribute('aria-label', recovery ? 'Start recovery rip' : 'Buy ' + pack.name);
      const lesson = this.tutorial?.step;
      const guided = ['welcome', 'buy', 'rip', 'inspect', 'keep', 'sell', 'checkout', 'file', 'computer', 'grading', 'xp'].includes(lesson);
      const lessonAllows = !guided || (lesson === 'buy' && pack.id === 'starter');
      buy.disabled = !lessonAllows || !unlocked || (recovery && this.phase !== 'shop') || modal || Boolean(this.checkingOut) ||
        this.ledger.filing.length > 0 || (!recovery && cost > this.ledger.wallet);
    }
    CHECKOUT.hidden = modal;
    this.hintText.setVisible(!modal);
    this.conditionLabel?.setVisible(!modal);
    this.waitingLabel.setVisible(!this.book.active && this.ledger.filing.length > 0);
    CHECKOUT.disabled = modal || this.checkingOut || !this.ledger.pending.length;
    this.service.update();
  }

  save() {
    this.objects.sync();
    if (!this.checkingOut) this.cashLabel.setText('WALLET ' + money(this.ledger.wallet));
    this.binderLabel.setText('BINDER  ' + new Set(this.ledger.collection.map(card => card.art)).size + '/' + CARD_IDS.size);
    this.waitingLabel.setText(this.ledger.filing.length + ' TO FILE');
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

  resetOwnProgress() {
    this.scene.pause();
    this.ledger = resetProgress(this.ledger);
    this.save();
    window.location.reload();
  }

  buy(pack, productImage) {
    const control = this.shopControls.find(item => item.pack === pack);
    if (!control || control.buy.disabled) return;
    const recovery = pack.id === 'starter' && canRecover(this.ledger, pack.price);
    if (recovery) {
      this.activatePack(pack, { x: this.deskLeft + 55, y: 200 }, true);
      return;
    }
    const picture = productImage.getBoundingClientRect();
    const canvas = this.game.canvas.getBoundingClientRect();
    const origin = {
      x: (picture.left + picture.width / 2 - canvas.left) * HEIGHT / canvas.height + this.cameras.main.scrollX,
      y: (picture.top + picture.height / 2 - canvas.top) * HEIGHT / canvas.height,
    };
    const record = this.objects.add('pack', pack.id, origin);
    if (!record) {
      this.hint('DESK FULL', 'Open a pack or collect a delivery to free a spot.');
      return;
    }
    this.ledger.wallet -= packPrice(pack);
    if (this.tutorial.step === 'buy') {
      this.tutorial.go('rip', false);
      this.objects.remove(record);
      this.activatePack(pack, { ...origin, id: record.id });
    } else {
      this.save();
      this.play('slide', 0.64);
      if (this.phase === 'shop') this.hint('TAP A PACK TO OPEN', pack.name + ' is on the desk.');
    }
  }

  selectPack(record) {
    if (this.phase !== 'shop' || this.book.active || this.deskInspection || this.ledger.activePack) return;
    this.objects.remove(record);
    this.activatePack(PACKS[record.ref], record);
  }

  activatePack(pack, origin, recovery = false) {
    this.phase = 'arriving';
    this.ledger.activePack = { packId: pack.id, cards: null, ...(origin.id ? { id: origin.id } : {}), ...(recovery ? { recovery: true } : {}) };
    this.save();
    this.play('slide', 0.64);
    this.pack = this.add.image(origin.x, origin.y, pack.texture).setScale(0.72)
      .setAngle(origin.angle ?? -11).setDepth(11);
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
    const shadow = object.dropShadow;
    if (!shadow) return;
    const sx = object.entry ? object.scaleX : 1;
    const sy = object.entry ? object.scaleY : 1;
    shadow.setPosition(object.x + 10 * sx, object.y + 13 * sy).setAngle(object.angle);
    if (object.entry) shadow.setDisplaySize(151 * sx, 216 * sy);
    this.positionBadge(object);
  }

  addTearGuide() {
    this.guide = this.add.graphics().setDepth(15);
    this.paintGuide();
  }

  paintGuide(color = 0xffe2b0) {
    const { left, right, pointAt, points, tolerance } = this.cutPattern;
    const g = this.guide.clear();
    // Offset perpendicular to the same sampled path that scores the cut.
    const edges = [-1, 1].map(side => points.map(({ x, y }) => {
      const run = Math.min(right, x + 1) - Math.max(left, x - 1);
      const slope = (pointAt(x + 1) - pointAt(x - 1)) / run;
      const delta = side * tolerance / Math.hypot(1, slope);
      return { x: x - slope * delta, y: y + delta };
    }));
    g.fillStyle(color, 0.20).fillPoints([...edges[0], ...edges[1].slice().reverse()], true);
    for (const edge of edges) g.lineStyle(1, color, 0.52).strokePoints(edge);
    for (let x = left + 5; x < right - 4; x += 12) {
      g.lineStyle(4, 0x38253e, 0.76).lineBetween(x, pointAt(x), x + 8, pointAt(x + 8));
      g.lineStyle(2, color, 0.98).lineBetween(x, pointAt(x), x + 8, pointAt(x + 8));
    }
    g.lineStyle(2, color, 0.93).strokeRect(left - 6, pointAt(left) - 5, 10, 10);
    g.lineStyle(2, color, 0.78).lineBetween(right, pointAt(right) - 6, right, pointAt(right) + 6);
  }

  clearGuide() {
    this.guide?.destroy();
    this.guide = null;
  }

  press(pointer) {
    if (this.objects.press(pointer)) return;
    if (this.book.filing) { this.book.pressFile(pointer); return; }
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
    this.updateControls();
    this.play('slide', 0.34);
    card.revealTween?.stop();
    card.setScale(1).setDepth(36);
    card.dropShadow.setDepth(35.9).setVisible(true);
  }

  move(pointer) {
    if (this.objects.move(pointer)) return;
    if (this.book.filing) { this.book.moveFile(pointer); return; }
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

    const previousY = gesture.lastY ?? gesture.y;
    gesture.lastY = pointer.y;
    trackCardDrag(gesture, x, pointer.y);
    const card = this.cards[0];
    const left = this.cameras.main.scrollX + this.scale.gameSize.width * 0.25;
    const right = this.cameras.main.scrollX + this.scale.gameSize.width;
    card.setPosition(clamp(WORK.x + dx, left + 47, right - 47), clamp(WORK.y + dy, 75, HEIGHT - 75));
    card.setAngle(clamp(dx * 0.105 + dy * 0.026, -21, 21));
    card.setScale(1 - Math.min(0.075, Math.abs(dx) * 0.00046),
      1 - Math.min(0.115, Math.abs(dy) * 0.00072));
    card.foilTilt = clamp(dx / 124, -1, 1);
    card.foilLift = clamp(dy / 100, -1.35, 1.35);
    card.foilEnergy = clamp(Math.abs(dy) / 170 + Math.abs(pointer.y - previousY) / 45, 0, 1);
    this.syncShadow(card);
  }

  release(pointer) {
    if (this.objects.release(pointer)) return;
    if (this.book.filing) { this.book.releaseFile(pointer); return; }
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
      const x = pointer.x + this.cameras.main.scrollX;
      const sort = sortingSwipe(gesture, x, pointer.y);
      if (sort) this.sort(sort === 'sell');
      else if (gesture.travel < 9) this.inspectDeskCard();
      else this.returnCard();
    }
  }

  cancel() {
    this.objects?.cancel();
    this.book?.cancelFile();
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
    this.flap = this.add.image(WORK.x, WORK.y, this.pack.texture.key)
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
      this.openPack(g.edge, scoreRip(g.path, this.cutPattern));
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
    const pattern = this.cutPattern;
    const color = ripColor(ripDistance(current, pattern), pattern.tolerance);
    this.paintGuide(color);
    this.tearLine.clear();
    for (let i = 1; i < edge.length; i++) {
      const a = edge[i - 1];
      const b = edge[i];
      this.tearLine.lineStyle(2, ripColor(ripDistance({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, pattern), pattern.tolerance), 0.98).lineBetween(a.x, a.y, b.x, b.y);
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
    const pack = PACKS[this.ledger.activePack.packId];
    const recovery = this.ledger.activePack.recovery;
    const result = ripResult(quality);
    const message = result.title + '  ' + quality + '%';
    this.hint(pack.name.toUpperCase(), message + (recovery ? '. Practice rip completed.' : '. The cards are sliding out.'));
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

    if (recovery) {
      completeRecovery(this.ledger, PACKS.starter.price);
      this.save();
    } else {
      const odds = packOdds(pack, EDITION, this.ledger.upgrades);
      this.ledger.activePack.cards = Array.from({ length: pack.count }, () => {
        const card = pullCard(odds);
        return generateCard(card.art, card.baseValue, quality, this.ledger.nextId++,
          Math.random, foilOdds(pack, this.ledger.upgrades));
      });
      // The card stack and advancement are committed together, before the reveal.
      advanceDeliveries(this.ledger);
      if (this.tutorial.step === 'rip') this.tutorial.go('inspect', false);
      this.save();
      this.cards = this.ledger.activePack.cards.map((entry, i) => this.makeCard(entry, i));
    }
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
          if (recovery) {
            this.phase = 'shop';
            this.hint('STARTER PACK FUNDED', 'Your wallet covers one Starter Pack.');
            this.updateControls();
          } else this.settleStack();
        },
      });
    });
  }

  cutFoil(points) {
    const source = this.pack.texture.getSourceImage();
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
    card.foilTilt = card.foilLift = card.foilEnergy = 0;
    this.phase = 'sorting';
    this.updateControls();
    this.hint('‹ KEEP   ·   TRAY ›  ' + value,
      CARD_NAMES.get(entry.art) + '. ' + tier.name + (entry.foil ? ', Foil' : '') +
      '. Tap to inspect, swipe left to keep or right to queue for ' + value + '.');
    this.conditionLabel?.destroy();
    this.conditionLabel = this.label(WORK.x, 522, tier.name.toUpperCase() + (entry.foil ? '  /  FOIL' : ''),
      11, tier.color).setOrigin(0.5).setDepth(30);
    const earned = !entry.xpAwarded;
    const levelUp = grantRevealXP(this.ledger, entry);
    const discovered = recordDiscovery(this.ledger, entry);
    if (earned || discovered) this.save();
    if (levelUp) {
      this.play('level-up', 0.7);
      const notice = this.label(WORK.x, 72,
        levelUp.pack.name.toUpperCase() + '  ·  LEVEL UP!', 12, '#aeffab').setOrigin(0.5).setDepth(46);
      this.tweens.add({ targets: notice, y: 51, alpha: 0, duration: 530, delay: 1450,
        onComplete: () => notice.destroy() });
      if (levelUp.unlock) {
        const wrapper = element('img', '', 'unlock-wrapper');
        wrapper.src = '/art/' + levelUp.unlock.texture + '.png';
        wrapper.alt = levelUp.unlock.name;
        gameWindow('PACK UNLOCKED', wrapper, element('p', levelUp.unlock.name + ' is now available.'));
      }
    }
    if (discovered) {
      this.play('discovery', 0.76);
      this.announce((entry.discovery === 'foil' ? 'New foil! ' : 'New! ') + this.statusText());
    }
    if (entry.discovery && !card.discoveryBadge) this.makeDiscoveryBadge(card);
    if (entry.foil && !this.foilReveals.has(entry.id)) {
      this.foilReveals.add(entry.id);
      this.play('foil', 0.64);
      card.revealTween = this.tweens.add({ targets: card, scale: 1.045, duration: 155, yoyo: true,
        ease: 'Sine.InOut', onComplete: () => { card.revealTween = null; } });
    }
  }

  makeDiscoveryBadge(card) {
    const isFoil = card.entry.discovery === 'foil';
    const width = isFoil ? 160 : 91;
    const x = -width / 2;
    const badge = this.add.container(0, 0).setDepth(41).setScale(0.56);
    const bubble = this.add.graphics();
    bubble.fillStyle(0x382736).fillRect(x + 4, -18, width - 8, 36)
      .fillRect(x, -14, width, 28).fillRect(x + 13, 14, 11, 13);
    bubble.fillStyle(isFoil ? 0xffe399 : 0xffe8ad).fillRect(x + 6, -14, width - 12, 28)
      .fillRect(x + 4, -10, width - 8, 20).fillRect(x + 15, 10, 5, 11);
    const label = this.label(0, 0, isFoil ? 'NEW FOIL!' : 'NEW!', 14, '#483141').setOrigin(0.5).setShadow(0, 0);
    badge.add([bubble, label]);
    card.discoveryBadge = badge;
    card.once('destroy', () => badge.destroy());
    badge.once('destroy', () => this.tweens.killTweensOf(badge));
    this.positionBadge(card);
    this.tweens.add({
      targets: badge, scale: 1, duration: 255, ease: 'Back.Out',
      onComplete: () => {
        if (!badge.active) return;
        this.tweens.add({ targets: badge, scale: 1.045, duration: 510, ease: 'Sine.InOut', yoyo: true, repeat: -1 });
      },
    });
  }

  positionBadge(card) {
    if (!card.discoveryBadge) return;
    const x = card.x + CARD.w / 2 + 17;
    const right = this.cameras.main.scrollX + this.scale.gameSize.width;
    card.discoveryBadge.setPosition(Math.min(x, right - 83), Math.max(32, card.y - CARD.h / 2 - 23));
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
    root.add([shade, card, meta, variant]);
    this.updateControls();
    this.conditionLabel?.setVisible(false);
    this.announce('Inspecting ' + CARD_NAMES.get(entry.art) + '. ' + tier.name +
      (entry.foil ? ', foil' : ', normal') + '. Value ' + money(cardValue(entry)) + '.');
    this.play('sleeve', 0.61);
    let moving = true;
    let removePerspective;
    this.tweens.add({ targets: card, x: 0, y: 0, scale: 1.52, duration: 280, ease: 'Cubic.Out',
      onComplete: () => {
        moving = false;
        card.setVisible(false);
        removePerspective = perspectiveCard(this, entry, () => root.x, () => root.y, CARD.w * 1.52, () => {
          if (this.tutorial.step === 'inspect') this.tutorial.go('keep');
        }, close);
      },
    });
    const close = () => {
      if (moving) return;
      moving = true;
      removePerspective?.();
      card.setVisible(true);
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
    };
    shade.on('pointerup', close);
  }

  returnCard() {
    const card = this.cards[0];
    this.phase = 'settling';
    this.updateControls();
    this.tweens.add({
      targets: card, ...WORK, angle: 0, scaleX: 1, scaleY: 1,
      foilTilt: 0, foilLift: 0, foilEnergy: 0, duration: 270, ease: 'Back.Out',
      onUpdate: () => this.syncShadow(card),
      onComplete: () => {
        this.play('place', 0.40);
        this.readyCard();
      },
    });
  }

  liftTopCard() {
    this.conditionLabel?.destroy();
    this.conditionLabel = null;
    this.phase = 'sorting-flight';
    this.updateControls();
    const card = this.cards.shift();
    card.discoveryBadge?.destroy();
    card.discoveryBadge = null;
    this.foilReveals.delete(card.entry.id);
    return card;
  }

  sort(selling) {
    const lesson = this.tutorial.step;
    if (lesson === 'inspect' || lesson === 'checkout' || (lesson === 'keep' && selling) ||
        (lesson === 'sell' && !selling)) {
      this.returnCard();
      return;
    }
    this.flyCard(this.liftTopCard(), selling);
  }

  sendForGrading(id) {
    if (this.phase !== 'sorting' || this.gesture || this.cards[0]?.entry.id !== id) return false;
    const certification = 'GCC-' + crypto.randomUUID().slice(0, 8).toUpperCase() + '-' + id.toString(36).toUpperCase();
    if (!submitGrading(this.ledger, id, certification)) return false;
    const card = this.liftTopCard();
    this.save();
    const envelope = this.add.image(WORK.x + 58, WORK.y - 12, 'gcc-envelope-open').setScale(1.35)
      .setDepth(38).setAlpha(0).setAngle(4);
    this.play('page', 0.63);
    this.announce('Card submitted to Official GCC.');
    this.tweens.add({ targets: envelope, alpha: 1, y: WORK.y + 25, duration: 230, ease: 'Cubic.Out' });
    this.tweens.add({
      targets: card, x: WORK.x + 58, y: WORK.y + 25, scale: 0.37, angle: 4,
      duration: 320, ease: 'Cubic.InOut', onUpdate: () => this.syncShadow(card),
      onComplete: () => {
        card.dropShadow.destroy();
        card.destroy();
        envelope.setTexture('gcc-envelope');
        this.play('sleeve', 0.76);
        this.tweens.add({
          targets: envelope, x: this.service.computer.x, y: 424, angle: -18, scale: 0.34, alpha: 0,
          duration: 335, ease: 'Cubic.In',
          onComplete: () => { envelope.destroy(); this.afterSort(); },
        });
      },
    });
    return true;
  }

  afterSort() {
    if (this.cards.length) this.settleStack();
    else if (this.ledger.filing.length) this.startFiling();
    else {
      this.phase = 'shop';
      this.updateControls();
      this.shopHint('PACK SORTED', 'Pack sorted. Buy another pack or open the binder.');
    }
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
      const view = entry.grade
        ? this.add.container(0, 0, [
          createCardView(this, entry, 30).setY(8),
          this.add.image(0, 0, 'gcc-slab').setDisplaySize(46, 69),
          this.label(0, -22, 'GCC ' + entry.grade, 5, '#542e56').setOrigin(0.5).setShadow(0, 0),
        ])
        : createCardView(this, entry, 48);
      return view.setPosition(x, y).setAngle(((index * 29 + 17) % 47) - 23);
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
    if (this.tutorial.step === 'checkout') this.tutorial.go('file', false);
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

  coverPosition(index) {
    return { x: this.binderX - 11 + (index % 5) * 8, y: BINDER.y + 14 - (index % 5) * 5 };
  }

  renderCoverStack(hidden = this.book.active) {
    for (const card of this.coverCards) {
      card.dropShadow.destroy();
      card.destroy();
    }
    this.coverCards = hidden ? [] : this.ledger.filing.slice(-8).map(entry => {
      const index = this.ledger.filing.indexOf(entry);
      const { x, y } = this.coverPosition(index);
      const card = createCardView(this, entry, 77).setPosition(x, y)
        .setAngle((index * 13 + 3) % 25 - 12).setDepth(2 + (index % 8) * 0.01);
      card.index = index;
      card.dropShadow = this.add.ellipse(x + 4, y + 8, 67, 91, 0x211826, 0.27)
        .setDepth(card.depth - 0.002).setAngle(card.angle);
      return card;
    });
  }

  startFiling() {
    this.phase = 'filing';
    this.updateControls();
    this.book.open(true);
  }

  filingClosed() {
    this.phase = 'shop';
    this.shopHint('PACK SORTED', 'Filing complete. Buy another pack or open the binder.');
    this.updateControls();
  }

  flyCard(card, selling) {
    const entry = card.entry;
    const target = selling ? { x: this.trayX, y: TRAY.y } : this.coverPosition(this.ledger.filing.length);
    this.play('slide', 0.63);
    this.tweens.add({
      targets: card, x: selling ? target.x - 38 : 292, y: selling ? target.y - 118 : 151,
      scale: 0.74, angle: selling ? 20 : -26, duration: 178, ease: 'Quad.Out',
      onUpdate: () => this.syncShadow(card),
      onComplete: () => this.tweens.add({
        targets: card, ...target, scale: selling ? 0.31 : 77 / CARD.w,
        angle: selling ? 33 : (this.ledger.filing.length * 13 + 3) % 25 - 12,
        alpha: selling ? 0.15 : 1, duration: selling ? 225 : 340, ease: 'Cubic.InOut',
        onUpdate: () => {
          this.syncShadow(card);
          card.dropShadow.alpha = card.alpha * (selling ? 0.55 : 0.4);
        },
        onComplete: () => {
          card.dropShadow.destroy();
          card.destroy();
          const lesson = this.tutorial.step;
          if (selling && lesson === 'sell') this.tutorial.go('checkout', false);
          if (!selling && lesson === 'keep') this.tutorial.go('sell', false);
          if (selling) {
            this.ledger.pending.push(entry);
            this.renderTray();
          } else {
            this.ledger.filing.push(entry);
            this.renderCoverStack();
          }
          this.ledger.activePack.cards.shift();
          if (!this.ledger.activePack.cards.length) this.ledger.activePack = null;
          this.save();
          this.play('place', selling ? 0.66 : 0.81);
          this.sparkles(target.x, target.y, selling ? 9 : 5);
          this.afterSort();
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
  input: { activePointers: 2, windowEvents: false, touch: { capture: true } },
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
