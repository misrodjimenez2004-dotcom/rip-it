import { perspectiveCard } from './perspective-card.js';
import { BinderFiling } from './binder-filing.js';
import { CARD_WIDTH, createCardView } from './card-view.js';
import { cardValue, conditionTier, money, variantsFor } from './cards.js';

const FILING = { y: 252, scale: 0.88 };
const BOOK = { width: 538, height: 450, y: 301 };
const PAGE_WIDTH = 253;
const SLOT_WIDTH = 91;
const INSPECT_WIDTH = 294;
const paper = 0xf0e4cb;

function bevel(graphics, x, y, w, h, color, corner = 4) {
  return graphics.fillStyle(color).fillPoints([
    { x: x + corner, y }, { x: x + w - corner, y },
    { x: x + w, y: y + corner }, { x: x + w, y: y + h - corner },
    { x: x + w - corner, y: y + h }, { x: x + corner, y: y + h },
    { x, y: y + h - corner }, { x, y: y + corner },
  ], true);
}

export class CollectionBinder {
  constructor(scene, sets) {
    this.scene = scene;
    this.spreads = [{ name: 'Collection index' }];
    this.sections = [];
    for (const set of sets) {
      this.sections.push({ set, first: this.spreads.length });
      for (let i = 0; i < set.cards.length; i += 8) {
        this.spreads.push({ set, cards: set.cards.slice(i, i + 8) });
      }
    }
  }

  get active() {
    return Boolean(this.root);
  }

  layout({ left, right }) {
    this.desk = { left, right };
    this.center = (left + right) / 2;
    this.root?.setX(this.center);
    this.shade?.setPosition(this.center, 300).setDisplaySize(right - left, 600);
  }

  spreadFor(art) {
    return this.spreads.findIndex(spread => spread.cards?.some(card => card.art === art));
  }

  pressFile(pointer) { this.filer?.press(pointer); }
  moveFile(pointer) { this.filer?.move(pointer); }
  releaseFile(pointer) { this.filer?.release(pointer); }
  cancelFile() { this.filer?.cancel(); }

  open(filing = false) {
    const scene = this.scene;
    if (this.active || scene.gesture || scene.deskInspection) return;
    if (filing ? scene.phase !== 'filing' :
      scene.ledger.filing.length || !['shop', 'sealed', 'sorting'].includes(scene.phase)) return;
    this.busy = true;
    this.filing = filing;
    this.filer = filing ? new BinderFiling(this) : null;
    this.index = filing ? this.spreadFor(scene.ledger.filing[0].art) : 1;
    const position = filing ? FILING : { y: BOOK.y, scale: 1 };
    this.restoreStatus = scene.statusText();
    scene.announce('Opening the collection binder.');
    this.shade = scene.add.rectangle(this.center, 300, this.desk.right - this.desk.left, 600, 0x342331, 0)
      .setDepth(49).setInteractive();
    this.shade.on('pointerup', pointer => this.inspectAt(pointer));
    this.root = scene.add.container(this.center, position.y).setScale(position.scale).setDepth(52).setVisible(false);
    scene.binder.setVisible(false);
    scene.updateControls();
    this.closed = scene.add.image(scene.binderX, scene.binder.y, 'binder').setScale(2).setDepth(53);
    scene.play('slide', 0.52);
    scene.tweens.add({
      targets: this.shade, fillAlpha: 0.38, duration: 260,
    });
    scene.tweens.add({
      targets: this.closed, x: this.center, y: position.y, scale: 2.63 * position.scale,
      duration: 285, ease: 'Cubic.Out',
      onUpdate: () => {
        for (const item of scene.coverCards) {
          const home = scene.coverPosition(item.index);
          item.setPosition(this.closed.x + home.x - scene.binderX, this.closed.y + home.y - scene.binder.y)
            .setDepth(54 + (item.index % 8) * 0.01);
          item.dropShadow.setPosition(item.x + 4, item.y + 8).setDepth(item.depth - 0.002);
        }
      },
      onComplete: () => {
        this.closed.destroy();
        scene.renderCoverStack(true);
        this.makeBook();
        this.root.setVisible(true);
        this.pages.left.setVisible(false);
        this.navigation.setVisible(false);
        this.foldCover(false, () => {
          this.busy = false;
          if (this.filing) this.filer.present();
          else this.showSpreadStatus();
        });
      },
    });
  }

  close() {
    if (!this.active || this.busy || this.inspected || (this.filing && this.scene.ledger.filing.length)) return;
    this.busy = true;
    const scene = this.scene;
    scene.announce('Closing the collection binder.');
    this.navigation.setVisible(false);
    this.foldCover(true, () => {
      this.root.setVisible(false);
      this.closed = scene.add.image(this.center, this.root.y, 'binder').setScale(2.63 * this.root.scaleX).setDepth(53);
      scene.play('book-close', 0.76);
      scene.tweens.add({ targets: this.shade, fillAlpha: 0, duration: 320 });
      scene.tweens.add({
        targets: this.closed, x: scene.binderX, y: scene.binder.y,
        scale: 2, duration: 320, ease: 'Sine.InOut',
        onComplete: () => {
          this.closed.destroy();
          this.root.destroy();
          this.shade.destroy();
          this.root = null;
          this.shade = null;
          scene.binder.setVisible(true);
          const filed = this.filing;
          this.filing = false;
          this.filer = null;
          if (filed) scene.filingClosed();
          else {
            scene.announce(this.restoreStatus);
            scene.updateControls();
          }
        },
      });
    });
  }

  makeBook() {
    const scene = this.scene;
    const cover = scene.add.graphics();
    bevel(cover, -BOOK.width / 2 + 5, -218, BOOK.width, BOOK.height, 0x322535, 12);
    bevel(cover, -BOOK.width / 2, -225, BOOK.width, BOOK.height, 0x51345f, 12);
    bevel(cover, -BOOK.width / 2 + 4, -222, BOOK.width - 8, BOOK.height - 8, 0x8f68ab, 10);
    bevel(cover, -BOOK.width / 2 + 10, -217, BOOK.width - 20, BOOK.height - 17, 0x72528a, 8);
    cover.fillStyle(0x56376a).fillRect(-14, -219, 28, 432);
    cover.fillStyle(0xa47fb9).fillRect(-12, -212, 2, 410);
    this.root.add(cover);

    this.pages = { left: scene.add.container(-133, 0), right: scene.add.container(133, 0) };
    this.root.add([this.pages.left, this.pages.right]);

    const rings = scene.add.graphics();
    for (const y of [-144, 0, 144]) {
      rings.fillStyle(0x51495b).fillEllipse(0, y + 5, 53, 13);
      rings.lineStyle(6, 0x6d697e).strokeEllipse(0, y, 49, 16);
      rings.lineStyle(3, 0xd9dae2).strokeEllipse(0, y - 2, 48, 14);
      rings.fillStyle(0xf6ede1).fillRect(-11, y - 10, 20, 2);
    }
    this.root.add(rings);
    this.navigation = scene.add.container(0, 0);
    this.root.add(this.navigation);
    this.renderSpread();
  }

  pagePaper(page) {
    const g = this.scene.add.graphics();
    bevel(g, -PAGE_WIDTH / 2, -204, PAGE_WIDTH, 421, 0x8e7680, 5);
    bevel(g, -PAGE_WIDTH / 2, -208, PAGE_WIDTH, 421, 0xbbaa98, 5);
    bevel(g, -PAGE_WIDTH / 2, -210, PAGE_WIDTH, 418, paper, 5);
    for (const y of [208, 212]) g.lineStyle(2, 0xd4bfa4).lineBetween(-119, y, 120, y);
    g.fillStyle(0xdac8b4).fillRect(page.x < 0 ? 118 : -124, -205, 5, 404);
    return g;
  }

  putLabel(container, x, y, text, size, color = '#594370') {
    const label = this.scene.label(x, y, text, size, color).setOrigin(0.5).setShadow(0, 0);
    container.add(label);
    return label;
  }

  button(container, x, y, w, name, callback) {
    const button = this.scene.add.container(x, y);
    const face = this.scene.add.graphics();
    bevel(face, -w / 2, -19, w, 39, 0x402d50, 4);
    bevel(face, -w / 2 + 2, -17, w - 4, 32, 0xa387bd, 3);
    face.fillStyle(0xc6add9).fillRect(-w / 2 + 6, -16, w - 12, 2);
    button.add(face);
    this.putLabel(button, 0, -1, name, 12, '#302138');
    button.setSize(w, 46).setInteractive({ useHandCursor: true }).on('pointerup', callback);
    container.add(button);
  }

  renderSpread() {
    const spread = this.spreads[this.index];
    const { left, right } = this.pages;
    for (const page of [left, right]) {
      page.removeAll(true);
      page.add(this.pagePaper(page));
    }
    this.slots = new Map();
    this.navigation.removeAll(true);
    this.navigation.setVisible(!this.filing);

    if (spread.cards) {
      this.putLabel(left, 0, -181, spread.set.name.toUpperCase(), 13);
      this.putLabel(right, 0, -181, this.count(spread.set) + ' / ' + spread.set.cards.length + ' COLLECTED', 12);
      spread.cards.forEach((entry, i) => this.slot(i < 4 ? left : right, entry, i % 4));
    } else {
      this.putLabel(left, 0, -156, 'RIP IT', 27);
      this.putLabel(left, 0, -110, 'COLLECTION INDEX', 11);
      this.putLabel(left, 0, 144, 'SET DIRECTORY', 10);
      this.putLabel(right, 0, -174, 'CARD SETS', 14);
      this.sections.slice(0, 5).forEach(({ set, first }, i) => {
        const y = -115 + i * 66;
        this.button(right, 0, y, 194, set.name.toUpperCase(), () => this.turn(first));
        this.putLabel(right, 0, y + 31, this.count(set) + ' / ' + set.cards.length + ' COLLECTED', 9);
      });
    }

    if (this.filing) return;
    this.button(this.navigation, 0, 250, 166, 'CLOSE BINDER', () => this.close());
    if (this.index > 0) this.button(this.navigation, -189, 250, 128, '‹ PREV', () => this.turn(this.index - 1));
    if (this.index < this.spreads.length - 1) {
      this.button(this.navigation, 189, 250, 128, 'NEXT ›', () => this.turn(this.index + 1));
    }
  }

  slot(page, entry, i) {
    const scene = this.scene;
    const x = i % 2 === 0 ? -58 : 58;
    const y = i < 2 ? -81 : 73;
    const slot = scene.add.container(x, y);
    const pocket = scene.add.graphics();
    bevel(pocket, -53, -67, 106, 137, 0xd5c5c1, 5);
    bevel(pocket, -51, -64, 102, 131, 0xc3b5bc, 4);
    slot.add(pocket);
    const variants = variantsFor(scene.ledger.collection, entry.art)
      .sort((a, b) => Number(a.foil) - Number(b.foil));
    let view;
    if (variants.length) {
      view = createCardView(scene, variants[0], SLOT_WIDTH);
      slot.add(view);
      if (variants.length === 2) {
        const flag = scene.add.graphics();
        bevel(flag, 25, -61, 25, 18, 0x5e437a, 2);
        slot.add(flag);
        this.putLabel(slot, 37, -52, 'F', 10, '#fff2b2');
      }
    } else {
      const silhouette = scene.add.graphics();
      bevel(silhouette, -45, -60, 90, 120, 0x594a61, 5);
      bevel(silhouette, -40, -55, 80, 110, 0x625269, 4);
      slot.add(silhouette);
      this.putLabel(slot, 2, 3, '?', 28, '#c5aeca');
    }
    const plastic = scene.add.graphics();
    plastic.fillStyle(0xfff8f2, 0.07).fillRect(-48, -61, 96, 124);
    plastic.lineStyle(2, 0xfff9ed, 0.63).lineBetween(-47, -63, 46, -63);
    plastic.lineStyle(2, 0xfff9ed, 0.47).lineBetween(49, -57, 49, -39);
    plastic.lineStyle(2, 0xfff9ed, 0.30).lineBetween(-49, 47, -49, 60);
    plastic.fillStyle(0xffffff, 0.22).fillTriangle(26, -60, 46, -60, 46, -40);
    slot.add(plastic);
    page.add(slot);
    this.slots.set(entry.art, { node: slot, plastic, view, record: variants[0], entry, variants, pageX: page.x, x: page.x + x, y, name: entry.name });
  }

  inspectAt(pointer) {
    if (this.filing || this.busy || this.inspected || !this.root) return;
    const x = (pointer.x + this.scene.cameras.main.scrollX - this.root.x) / this.root.scaleX;
    const y = (pointer.y - this.root.y) / this.root.scaleY;
    for (const slot of this.slots.values()) {
      if (!slot.view || Math.abs(x - slot.x) > 51 || Math.abs(y - slot.y) > 66) continue;
      this.inspect(slot.entry, slot.variants, slot.node, slot.pageX, slot.view);
      return;
    }
  }

  foldCover(closing, done) {
    const scene = this.scene;
    const flap = scene.add.graphics();
    bevel(flap, 0, -221, 264, 443, 0x4d315e, 9);
    bevel(flap, 4, -216, 254, 431, 0x946daf, 8);
    bevel(flap, 14, -204, 233, 404, 0x795792, 7);
    flap.lineStyle(3, 0xb492ca).strokeRect(38, -137, 176, 272);
    this.root.add(flap);
    flap.scaleX = closing ? -1 : 1;
    if (closing) this.pages.left.setVisible(false);
    scene.play('page', 0.65);
    scene.tweens.add({
      targets: flap, scaleX: closing ? 1 : -1, duration: 380, ease: 'Sine.InOut',
      onComplete: () => {
        flap.destroy();
        if (!closing) {
          this.pages.left.setVisible(true);
          this.navigation.setVisible(!this.filing);
        }
        done();
      },
    });
  }

  turn(index, done = () => this.showSpreadStatus()) {
    if (this.busy || this.inspected || !this.spreads[index] || index === this.index) return;
    this.busy = true;
    const scene = this.scene;
    const direction = Math.sign(index - this.index);
    const moving = scene.add.container(0, 0).setScale(direction, 1);
    const leaf = scene.add.graphics();
    bevel(leaf, 5, -209, 253, 420, 0xaf9b8c, 6);
    bevel(leaf, 5, -211, 250, 416, 0xf5e8d0, 6);
    for (let y of [-144, 0, 144]) {
      leaf.fillStyle(0xa494a4).fillRect(10, y - 3, 6, 6);
    }
    leaf.lineStyle(2, 0xd6c0a8).lineBetween(247, -194, 247, 188);
    moving.add(leaf);
    this.root.add(moving);
    scene.play('page', 0.80);
    scene.tweens.add({
      targets: moving, scaleX: direction * 0.02, y: -12, duration: 205, ease: 'Sine.In',
      onComplete: () => {
        this.index = index;
        this.renderSpread();
        scene.tweens.add({
          targets: moving, scaleX: -direction, y: 0, duration: 235, ease: 'Sine.Out',
          onComplete: () => {
            moving.destroy();
            this.busy = false;
            done();
          },
        });
      },
    });
  }

  inspect(entry, variants, slot, pageX, original) {
    if (this.busy || this.inspected) return;
    this.busy = true;
    const scene = this.scene;
    const overlay = scene.add.container();
    const veil = scene.add.rectangle(0, 0, 536, 450, 0x35213f, 0.88).setInteractive();
    overlay.add(veil);
    this.root.add(overlay);
    original.setVisible(false);
    const card = createCardView(scene, variants[0], SLOT_WIDTH).setPosition(pageX + slot.x, slot.y);
    overlay.add(card);
    const details = scene.add.container();
    overlay.add(details);
    this.inspected = { card, overlay, details, original, entry, variants, index: 0, x: card.x, y: card.y };
    this.button(overlay, 0, 250, 214, 'CLOSE INSPECTION', () => this.returnCard());
    this.navigation.setVisible(false);
    scene.play('sleeve', 0.82);
    scene.tweens.add({
      targets: card, x: 0, y: 1, scale: INSPECT_WIDTH / CARD_WIDTH,
      duration: 350, ease: 'Cubic.Out',
      onComplete: () => {
        this.busy = false;
        this.inspectDetails();
        this.showPerspective();
      },
    });
  }

  showPerspective() {
    const state = this.inspected;
    state.card.setVisible(false);
    state.disposePerspective = perspectiveCard(this.scene, state.variants[state.index],
      () => this.root.x, () => this.root.y + 1, INSPECT_WIDTH);
  }

  hidePerspective() {
    const state = this.inspected;
    state.disposePerspective?.();
    state.disposePerspective = null;
    state.card.setVisible(true);
  }

  inspectDetails() {
    const { details, variants, index, entry } = this.inspected;
    const record = variants[index];
    const condition = conditionTier(record.condition);
    details.removeAll(true);
    this.putLabel(details, -206, -49, 'CONDITION', 10, '#e0c8e7');
    this.putLabel(details, -206, -17, condition.name.toUpperCase().replace(' ', '\n'), 11, condition.color);
    this.putLabel(details, -206, 37, 'SELL VALUE', 9, '#e0c8e7');
    this.putLabel(details, -206, 60, money(cardValue(record)), 14, '#ffebba');
    this.putLabel(details, 206, -52, record.foil ? 'FOIL' : 'NORMAL', 13, '#ffebba');
    if (variants.length === 2) {
      this.button(details, 206, 8, 105, record.foil ? 'NORMAL' : 'FOIL ›', () => this.switchVariant());
    }
    this.scene.announce('Inspecting ' + entry.name + '. ' + condition.name + ', ' +
      (record.foil ? 'foil' : 'normal') + '. Value ' + money(cardValue(record)) + '.');
  }

  switchVariant() {
    if (this.busy || !this.inspected) return;
    this.busy = true;
    const scene = this.scene;
    const state = this.inspected;
    this.hidePerspective();
    scene.play('sleeve', 0.65);
    scene.tweens.add({
      targets: state.card, scaleX: 0.25, duration: 115, ease: 'Sine.In',
      onComplete: () => {
        state.card.destroy();
        state.index = 1 - state.index;
        state.card = createCardView(scene, state.variants[state.index], INSPECT_WIDTH).setPosition(0, 1);
        state.card.scaleX = 0.25;
        state.overlay.addAt(state.card, 1);
        this.inspectDetails();
        scene.tweens.add({
          targets: state.card, scaleX: INSPECT_WIDTH / CARD_WIDTH, duration: 150, ease: 'Sine.Out',
          onComplete: () => { this.busy = false; this.showPerspective(); },
        });
      },
    });
  }

  returnCard() {
    if (this.busy || !this.inspected) return;
    this.busy = true;
    const scene = this.scene;
    const { card, overlay, original, x, y } = this.inspected;
    this.hidePerspective();
    scene.play('sleeve', 0.66, 0.94);
    scene.tweens.add({
      targets: card, x, y, scale: SLOT_WIDTH / CARD_WIDTH, duration: 290, ease: 'Sine.InOut',
      onComplete: () => {
        original.setVisible(true);
        overlay.destroy();
        this.inspected = null;
        this.navigation.setVisible(true);
        this.busy = false;
        this.showSpreadStatus();
      },
    });
  }

  count(spread) {
    return spread.cards.filter(({ art }) => variantsFor(this.scene.ledger.collection, art).length).length;
  }

  showSpreadStatus() {
    const spread = this.spreads[this.index];
    this.scene.announce(spread.cards
      ? spread.set.name + '. ' + this.count(spread.set) + ' of ' + spread.set.cards.length + ' cards collected.'
      : 'Collection index.');
  }
}
