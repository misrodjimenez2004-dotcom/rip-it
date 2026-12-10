import { PACKS } from './packs.js';
import { windowOpen } from './shop.js';

const footprint = object => object.kind === 'pack' ? [35, 49] : [37, 32];
const intersects = (a, b) => Math.abs(a.x - b.x) < a.w + b.w && Math.abs(a.y - b.y) < a.h + b.h;

export class DeskObjects {
  constructor(scene) {
    this.scene = scene;
    this.views = new Map();
  }

  valid(record, x, y, placed = this.scene.ledger.deskObjects) {
    const { scene } = this;
    const [w, h] = footprint(record);
    const area = { x, y, w, h };
    const right = scene.cameras.main.scrollX + scene.scale.gameSize.width;
    if (x - w < scene.deskLeft + 5 || x + w > right - 5 || y - h < 65 || y + h > 526) return false;
    const reserved = [
      { x: 475, y: 329, w: 106, h: 164 },
      { x: scene.binderX, y: 208, w: 86, h: 114 },
      { x: scene.trayX, y: 465, w: 96, h: 127 },
      { x: scene.deskLeft + 80, y: 513, w: 77, h: 70 },
    ];
    return !reserved.some(other => intersects(area, other)) &&
      !placed.some(other => {
        if (other.id === record.id) return false;
        const [w, h] = footprint(other);
        return intersects(area, { ...other, w, h });
      });
  }

  place(record, placed) {
    if (this.valid(record, record.x, record.y, placed)) return true;
    const { scene } = this;
    const left = scene.deskLeft + 42;
    const right = scene.cameras.main.scrollX + scene.scale.gameSize.width - 42;
    const candidates = [];
    for (let y = 109; y <= 493; y += 96) {
      for (let x = left; x <= right; x += 78) {
        if (this.valid(record, x, y, placed)) candidates.push({ x, y });
      }
    }
    if (!candidates.length) return false;
    Object.assign(record, candidates[Math.floor(Math.random() * candidates.length)]);
    return true;
  }

  add(kind, ref, origin) {
    const { scene } = this;
    const record = { id: 'desk-' + scene.ledger.nextDeskId, kind, ref, x: 0, y: 0,
      angle: Math.round(Math.random() * 20 - 10) };
    if (!this.place(record)) return null;
    scene.ledger.nextDeskId++;
    scene.ledger.deskObjects.push(record);
    this.draw(record, origin);
    return record;
  }

  draw(record, origin) {
    const { scene } = this;
    const pack = record.kind === 'pack';
    const shadow = scene.add.ellipse(4, 9, pack ? 65 : 67, pack ? 83 : 40, 0x211720, 0.34);
    const sprite = scene.add.image(0, 0, pack ? PACKS[record.ref].texture : 'shipping-box')
      .setDisplaySize(pack ? 57 : 70, pack ? 85 : 55);
    const nodes = [shadow, sprite];
    if (!pack) nodes.push(scene.label(0, 25, record.kind === 'grading' ? 'OFFICIAL GCC' : 'SHIP & RIP', 6, '#fff0cd')
      .setOrigin(0.5));
    const view = scene.add.container(origin?.x ?? record.x, origin?.y ?? record.y, nodes)
      .setDepth(7).setAngle(record.angle);
    this.views.set(record.id, view);
    if (origin) scene.tweens.add({ targets: view, x: record.x, y: record.y, duration: 380,
      ease: 'Cubic.Out', onComplete: () => scene.play('place', 0.37) });
  }

  sync() {
    const { scene } = this;
    const ready = [
      ...scene.ledger.grading.filter(item => item.remaining === 0).map(item => ['grading', item.card.id]),
      ...scene.ledger.upgradeOrders.map(item => ['upgrade', item.id]),
    ];
    for (const record of [...scene.ledger.deskObjects]) {
      if (record.kind !== 'pack' && !ready.some(([kind, ref]) => kind === record.kind && ref === record.ref)) {
        this.remove(record);
      }
    }
    const restoring = scene.ledger.deskObjects.some(record => !this.views.has(record.id) || !this.views.get(record.id).visible);
    for (const record of scene.ledger.deskObjects) {
      if (!this.views.has(record.id)) this.draw(record);
    }
    if (restoring) this.layout();
    let waiting = 0;
    for (const [kind, ref] of ready) {
      if (!scene.ledger.deskObjects.some(record => record.kind === kind && record.ref === ref)) {
        if (!this.add(kind, ref, { x: scene.deskLeft + 65, y: -30 })) waiting++;
      }
    }
    this.waiting = waiting + scene.ledger.deskObjects.filter(record => !this.views.get(record.id)?.visible).length;
  }

  layout() {
    const placed = [];
    for (const record of this.scene.ledger.deskObjects) {
      const view = this.views.get(record.id);
      const fits = this.place(record, placed);
      if (view) view.setVisible(fits).setPosition(record.x, record.y);
      if (fits) placed.push(record);
    }
  }

  remove(record) {
    const { ledger } = this.scene;
    ledger.deskObjects = ledger.deskObjects.filter(object => object.id !== record.id);
    this.views.get(record.id)?.destroy();
    this.views.delete(record.id);
  }

  press(pointer) {
    const { scene } = this;
    if (scene.book.active || scene.deskInspection || windowOpen() || scene.gesture || scene.service.opening || this.drag) return false;
    const x = pointer.x + scene.cameras.main.scrollX;
    const y = pointer.y;
    const record = scene.ledger.deskObjects.find(object => {
      const view = this.views.get(object.id);
      const [w, h] = footprint(object);
      return view?.visible && Math.abs(x - view.x) <= w && Math.abs(y - view.y) <= h;
    });
    if (!record) return false;
    const view = this.views.get(record.id);
    scene.tweens.killTweensOf(view);
    this.drag = { record, view, x, y, id: pointer.id, moved: false };
    view.setDepth(24);
    return true;
  }

  move(pointer) {
    const drag = this.drag;
    if (!drag || drag.id !== pointer.id) return false;
    const x = pointer.x + this.scene.cameras.main.scrollX;
    const dx = x - drag.x, dy = pointer.y - drag.y;
    if (Math.hypot(dx, dy) > 9) drag.moved = true;
    if (drag.moved) drag.view.setPosition(drag.record.x + dx, drag.record.y + dy);
    return true;
  }

  release(pointer) {
    const drag = this.drag;
    if (!drag || drag.id !== pointer.id) return false;
    this.move(pointer);
    const { record, view, moved } = drag;
    if (moved && this.valid(record, view.x, view.y)) Object.assign(record, { x: view.x, y: view.y });
    this.cancel();
    if (moved) this.scene.save();
    else if (record.kind === 'pack') this.scene.selectPack(record);
    else this.scene.service.openParcel(record);
    return true;
  }

  cancel() {
    if (!this.drag) return;
    const { view, record } = this.drag;
    view.setPosition(record.x, record.y).setDepth(7);
    this.drag = null;
  }
}
