import { button, closeWindow, element, gameWindow } from './shop.js';

const STEPS = {
  welcome: 'Welcome to RIP IT! Let’s open your first booster pack.',
  buy: 'Buy the Starter Pack on the left.',
  rip: 'Trace the dotted line from left to right. A cleaner rip means better condition.',
  inspect: 'Tap the card, then drag it to tilt. Check its condition and selling value.',
  keep: 'Swipe left to keep this card. It’ll wait on top of your binder.',
  sell: 'Swipe right to send the next card to the selling tray.',
  checkout: 'Press Checkout to turn the card in the tray into cash.',
  file: 'Finish sorting this pack, then drag the waiting card into its highlighted sleeve.',
  computer: 'Tap the Ship & Rip computer. Order upgrades there, then open the desk delivery to activate them.',
  grading: 'See how Official GCC turns high-condition cards into graded slabs.',
  xp: 'Hold the Starter Pack thumbnail to see its odds. Every reveal earns XP for its pack. Starter level 1 unlocks the Collector Pack.',
  done: 'Alright, you’ve got it from here. There are plenty of cards waiting to be discovered. Happy ripping!',
};

export class Tutorial {
  constructor(scene) {
    this.scene = scene;
    this.panel = element('aside', '', 'tutorial-panel');
    this.panel.setAttribute('aria-label', 'RIP IT tutorial');
    scene.game.canvas.parentElement.append(this.panel);
    this.arrow = scene.add.graphics().setDepth(45).setVisible(false);
    this.arrow.fillStyle(0x302139).fillPoints([
      { x: -10, y: -6 }, { x: 10, y: -6 }, { x: 10, y: 3 }, { x: 0, y: 14 }, { x: -10, y: 3 },
    ], true);
    this.arrow.fillStyle(0xffdd98).fillTriangle(-7, -3, 7, -3, 0, 10);
    this.render();
    scene.events.once('shutdown', () => this.panel.remove());
  }

  get step() { return this.scene.ledger.tutorial; }

  go(step, save = true) {
    this.scene.ledger.tutorial = step;
    this.render();
    if (save) this.scene.save();
  }

  render() {
    document.querySelectorAll('.tutorial-target').forEach(el => el.classList.remove('tutorial-target'));
    const step = this.step;
    this.panel.hidden = !step;
    this.panel.dataset.step = step ?? '';
    if (!step) return;
    const target = {
      welcome: '#buy-pack', buy: '#buy-pack', checkout: '#checkout',
      xp: '.product:first-child .pack-xp, .product:first-child .product-art',
    }[step];
    if (target) document.querySelectorAll(target).forEach(el => el.classList.add('tutorial-target'));
    const actions = element('div', '', 'tutorial-actions');
    if (step === 'welcome') actions.append(button('LET’S RIP', () => this.go('buy')));
    if (step === 'grading') actions.append(button('OFFICIAL GCC GUIDE', () => this.gradingGuide()));
    if (step === 'done') actions.append(button('BACK TO THE DESK', () => {
      this.scene.play('discovery', 0.45);
      this.go(null);
    }));
    if (step !== 'done') actions.append(button('SKIP TUTORIAL', () => this.go(null)));
    this.panel.replaceChildren(element('strong', 'RIP IT FIELD GUIDE'), element('p', STEPS[step]), actions);
  }

  update(time) {
    const { scene } = this;
    const point = this.step === 'computer' && scene.phase === 'shop' && !scene.book.active
      ? { x: scene.service.computer.x, y: 422 } : this.step === 'rip' && scene.phase === 'sealed' && !scene.gesture
        ? { x: scene.cutPattern.left, y: scene.cutPattern.y - 22 } : null;
    this.arrow.setVisible(Boolean(point));
    if (point) this.arrow.setPosition(point.x, point.y + Math.sin(time / 210) * 4);
  }

  gradingGuide() {
    gameWindow('Official GCC',
      element('p', 'Tap GRADE on a revealed card to preview its fee, grade range and delivery time. Higher condition improves the grade. A grading submission is optional.'),
      element('p', 'Finish opening packs to advance shipments. Open your delivery and tear the package to inspect the slab.'),
      button('GOT IT', () => { closeWindow(); this.go('xp'); }));
  }

  replay() {
    if (this.scene.phase !== 'shop' || this.scene.book.active || this.scene.checkingOut) {
      gameWindow('Replay Tutorial', element('p', 'Finish the current pack or close the binder to replay the tutorial.'));
      return;
    }
    closeWindow();
    document.querySelector('.products').scrollTop = 0;
    this.go('welcome');
  }
}
