import { CARD_WIDTH, createCardView } from './card-view.js';
import { cardValue, conditionTier, finishFiling, isBetterCopy, money } from './cards.js';

const HOME = { x: 0, y: 309 };
const WIDTH = 91;

export class BinderFiling {
  constructor(book) {
    this.book = book;
    this.scene = book.scene;
  }

  present() {
    const { book, scene } = this;
    this.clear();
    this.entry = scene.ledger.filing[0];
    if (!this.entry) {
      book.close();
      return;
    }

    const index = book.spreadFor(this.entry.art);
    if (book.index !== index) {
      book.turn(index, () => this.present());
      return;
    }

    const sleeve = book.slots.get(this.entry.art);
    const { x, y } = sleeve;
    this.target = sleeve;
    this.previous = scene.ledger.collection.find(card =>
      card.art === this.entry.art && card.foil === this.entry.foil);
    this.inferior = !isBetterCopy(this.entry, this.previous);
    this.panel = scene.add.container();
    book.root.add(this.panel);

    const outline = scene.add.graphics().lineStyle(5, 0x9bfb80, 0.28)
      .strokeRect(x - 58, y - 73, 116, 146)
      .lineStyle(2, 0xbaff91, 0.98).strokeRect(x - 54, y - 69, 108, 138);
    this.panel.add(outline);
    this.pulse = scene.tweens.add({
      targets: outline, alpha: 0.54, duration: 545, ease: 'Sine.InOut', yoyo: true, repeat: -1,
    });

    const remaining = scene.ledger.filing.length;
    const tier = conditionTier(this.entry.condition);
    const label = this.inferior ? 'BETTER COPY IN BINDER' : this.previous ? 'DRAG TO REPLACE COPY' : 'DRAG TO THE GLOWING SLEEVE';
    const prompt = scene.label(0, 238, label, 12, this.inferior ? '#ffd3a4' : '#ceffaf').setOrigin(0.5);
    const count = scene.label(-144, 292, remaining + ' TO FILE', 13, '#fff0ce').setOrigin(0.5);
    const quality = scene.label(-144, 322, tier.name.toUpperCase().replace(' ', '\n') +
      (this.entry.foil ? '\nFOIL' : ''), 10, tier.color).setOrigin(0.5);
    this.panel.add([prompt, count, quality]);
    const pad = scene.add.graphics().fillStyle(0x231a26, 0.39).fillEllipse(5, HOME.y + 16, 106, 114);
    this.panel.add(pad);
    scene.ledger.filing.slice(1, 4).reverse().forEach((card, i) => {
      this.panel.add(createCardView(scene, card, 83).setPosition(-14 + i * 5, HOME.y + i * 3)
        .setAngle(-12 + i * 4));
    });
    this.card = createCardView(scene, this.entry, WIDTH).setPosition(HOME.x, HOME.y).setAngle(4);
    this.panel.add(this.card);

    if (this.inferior) {
      book.button(this.panel, 161, 302, 176, 'SEND TO TRAY', () => this.redirect());
      const value = scene.label(161, 335, money(cardValue(this.entry)), 12, '#d6f6ae').setOrigin(0.5);
      this.panel.add(value);
    }
    this.announce();
  }

  announce() {
    const name = this.target.name;
    this.scene.announce(this.inferior
      ? 'A better ' + name + ' is in this sleeve. Send this copy to the tray.'
      : 'File ' + name + '. Drag the waiting card into the highlighted sleeve.');
  }

  clear() {
    this.pulse?.stop();
    this.pulse = null;
    this.panel?.destroy();
    this.panel = null;
    this.card = null;
    this.drag = null;
  }

  point(pointer) {
    const { root } = this.book;
    return { x: (pointer.x + this.scene.cameras.main.scrollX - root.x) / root.scaleX,
      y: (pointer.y - root.y) / root.scaleY };
  }

  press(pointer) {
    if (this.book.busy || this.drag || !this.card) return;
    const { x, y } = this.point(pointer);
    if (Math.abs(x - this.card.x) > 51 || Math.abs(y - this.card.y) > 68) return;
    this.drag = { id: pointer.id, offsetX: this.card.x - x, offsetY: this.card.y - y };
    this.panel.bringToTop(this.card);
    this.scene.play('slide', 0.32);
  }

  move(pointer) {
    if (this.drag?.id !== pointer.id) return;
    const { x, y } = this.point(pointer);
    this.card.setPosition(x + this.drag.offsetX, y + this.drag.offsetY)
      .setAngle(Math.max(-13, Math.min(13, x / 20)));
    this.card.foilLift = Math.max(-1.35, Math.min(1.35, (y - HOME.y) / 150));
    this.card.foilTilt = x / 210;
    this.card.foilEnergy = 0.5;
  }

  release(pointer) {
    if (this.drag?.id !== pointer.id) return;
    this.move(pointer);
    this.drag = null;
    const { x, y } = this.point(pointer);
    const { target } = this;
    if (!this.inferior && Math.abs(x - target.x) <= 53 && Math.abs(y - target.y) <= 67) this.insert();
    else this.returnToStack(this.inferior
      ? 'A better copy is already filed. Use Send to Tray.'
      : 'Wrong sleeve. Drop the card in the highlighted sleeve.');
  }

  cancel() {
    if (!this.drag) return;
    this.drag = null;
    this.returnToStack();
  }

  returnToStack(message) {
    this.book.busy = true;
    if (message) this.scene.announce(message);
    this.scene.tweens.add({
      targets: this.card, ...HOME, angle: 4, foilTilt: 0, foilLift: 0, foilEnergy: 0,
      duration: 220, ease: 'Back.Out',
      onComplete: () => { this.book.busy = false; },
    });
  }

  insert() {
    const { book, scene, target, card, previous } = this;
    book.busy = true;
    scene.announce('Sliding ' + target.name + ' into its sleeve.');
    if (previous) {
      if (target.record?.id === previous.id) target.view.setVisible(false);
      const outgoing = createCardView(scene, previous, WIDTH).setPosition(target.x, target.y);
      this.panel.addAt(outgoing, 1);
      this.flyToTray(outgoing, () => outgoing.destroy());
    }
    scene.tweens.add({
      targets: card, x: target.x, y: target.y + 38, angle: 0, scale: WIDTH / CARD_WIDTH,
      duration: 160, ease: 'Cubic.Out',
      onComplete: () => {
        this.panel.remove(card);
        target.node.addAt(card, target.node.getIndex(target.plastic));
        card.setPosition(0, 38);
        scene.play('sleeve', 0.80);
        scene.tweens.add({
          targets: card, y: 0, foilTilt: 0, foilLift: 0, foilEnergy: 0,
          duration: 250, ease: 'Sine.Out', onComplete: () => this.commit(false),
        });
      },
    });
  }

  flyToTray(card, complete) {
    const { scene, book } = this;
    scene.play('slide', 0.45);
    scene.tweens.add({
      targets: card, x: (scene.trayX - book.root.x) / book.root.scaleX,
      y: (425 - book.root.y) / book.root.scaleY, scale: 0.26,
      angle: 20, alpha: 0.2, duration: 360, ease: 'Sine.InOut', onComplete: complete,
    });
  }

  redirect() {
    if (this.book.busy || this.drag || !this.inferior || !this.card) return;
    this.book.busy = true;
    this.flyToTray(this.card, () => this.commit(true));
  }

  commit(selling) {
    const { scene, book } = this;
    const committed = finishFiling(scene.ledger, this.entry.id, selling);
    if (committed) {
      if (!scene.ledger.filing.length && scene.tutorial.step === 'file') scene.tutorial.go('computer', false);
      scene.save();
      scene.renderTray();
      scene.play('place', 0.5);
    }
    this.clear();
    book.busy = false;
    book.renderSpread();
    this.present();
  }
}
