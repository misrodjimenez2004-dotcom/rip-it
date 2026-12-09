import Phaser from 'phaser';
import { conditionTier } from './cards.js';

export const CARD_WIDTH = 196;
export const CARD_HEIGHT = CARD_WIDTH * 502 / 374;

// Keep the animated foil and major scuffs within the illustration window.
const ART = { left: -80, right: 80, top: -73, bottom: 61 };
const SPECTRUM = [0xff9bb3, 0xffd489, 0xe9ef9a, 0x9ff8cc, 0x9fe6ff, 0xcdb0ff, 0xffc6e9];

function wearLayer(scene, card, wear) {
  const marks = scene.add.graphics();
  const left = -94;
  const right = 94;
  const top = -127;
  const bottom = 127;
  const chips = [1, 4, 14, 29][wear - 1];
  const rand = new Phaser.Math.RandomDataGenerator([card.art, String(card.id)]);
  for (let i = 0; i < chips; i++) {
    const length = rand.between(2, wear + 3);
    const alpha = wear < 3 ? 0.43 : 0.72;
    marks.fillStyle(0xf4e8d6, alpha);
    switch (i % 4) {
      case 0: marks.fillRect(left + 1, rand.between(top + 5, bottom - 8), wear > 2 ? 3 : 1, length); break;
      case 1: marks.fillRect(right - 3, rand.between(top + 5, bottom - 8), wear > 2 ? 3 : 1, length); break;
      case 2: marks.fillRect(rand.between(left + 5, right - 8), top + 1, length, wear > 2 ? 3 : 1); break;
      default: marks.fillRect(rand.between(left + 5, right - 8), bottom - 2, length, wear > 2 ? 3 : 1);
    }
  }
  if (wear >= 3) {
    const corner = wear === 4 ? 18 : 8;
    marks.fillStyle(0xe1d3c7, 0.88);
    marks.fillTriangle(left + 2, top + 6, left + 2 + corner, top + 6, left + 2, top + 6 + corner);
    marks.fillTriangle(right - 2, bottom - 4, right - 2 - corner, bottom - 4, right - 2, bottom - 4 - corner);
    for (let i = 0; i < (wear === 4 ? 9 : 4); i++) {
      const x = rand.between(-63, 53);
      const y = rand.between(-58, 50);
      marks.lineStyle(1, 0xfffaf2, wear === 4 ? 0.63 : 0.40)
        .lineBetween(x, y, x + rand.between(6, 18), y - rand.between(2, 7));
    }
  }
  if (wear === 4) {
    marks.fillStyle(0xd1c5cc, 0.21)
      .fillTriangle(-83, -2, 83, 31, 83, 41);
    marks.lineStyle(3, 0x271f31, 0.45).lineBetween(-84, 1, 84, 36);
    marks.lineStyle(2, 0xffffe8, 0.65).lineBetween(-84, -2, 84, 33);
    marks.fillStyle(0xefe2ca, 0.6)
      .fillTriangle(75, 54, 93, 48, 93, 57);
  }
  return marks;
}

export function createCardView(scene, card, width) {
  const view = scene.add.container().setSize(CARD_WIDTH, CARD_HEIGHT).setScale(width / CARD_WIDTH);
  const art = scene.add.image(0, 0, card.art).setDisplaySize(CARD_WIDTH, CARD_HEIGHT);
  view.add(art);
  const { wear } = conditionTier(card.condition);
  if (card.foil) {
    view.foilLayer = scene.add.graphics();
    view.add(view.foilLayer);
    view.foilTilt = 0;
    scene.foilViews.add(view);
    view.once(Phaser.GameObjects.Events.DESTROY, () => scene.foilViews.delete(view));
    drawFoil(view, scene.time.now);
  }
  if (wear) view.add(wearLayer(scene, card, wear));
  if (card.foil) {
    const tab = scene.add.graphics().fillStyle(0x3c2c55, 0.95).fillRect(46, 54, 34, 13)
      .lineStyle(1, 0xffdf9b, 0.86).strokeRect(46, 54, 34, 13);
    const stamp = scene.label(63, 60, 'FOIL', 6, '#fff0af').setOrigin(0.5).setShadow(0, 0);
    view.add([tab, stamp]);
  }
  return view;
}

export function drawFoil(view, now) {
  const g = view.foilLayer;
  const phase = (Math.sin(now / 515) + 1) * 99;
  const tilt = Phaser.Math.Clamp(view.foilTilt + view.angle / 38, -1.4, 1.4);
  const slope = 0.55 + tilt * 0.30;
  const center = ART.left - 34 + phase + tilt * 48;
  g.clear();

  // Sweep a narrow rainbow lobe and a brighter specular edge across the art.
  for (let i = -7; i <= 7; i++) {
    const x = center + i * 4;
    const y0 = Math.max(ART.top, (x - ART.right) / slope);
    const y1 = Math.min(ART.bottom, (x - ART.left) / slope);
    if (y1 <= y0) continue;
    const strength = 1 - Math.abs(i) / 8;
    g.lineStyle(4, SPECTRUM[(i + 7) % SPECTRUM.length], 0.10 + 0.29 * strength)
      .lineBetween(x - y0 * slope, y0, x - y1 * slope, y1);
  }
  const gleam = center + 12;
  const start = Math.max(ART.top, (gleam - ART.right) / slope);
  const end = Math.min(ART.bottom, (gleam - ART.left) / slope);
  if (end > start) {
    g.lineStyle(1, 0xfffcdf, 0.57).lineBetween(gleam - start * slope, start, gleam - end * slope, end);
  }
  const rimY = Math.round(-95 + phase * 0.95);
  g.fillStyle(0xe1c6ff, 0.46).fillRect(-91, rimY, 1, 12);
  g.fillStyle(0xffdf9e, 0.48).fillRect(90, -rimY, 1, 9);
  for (let i = 0; i < 8; i++) {
    const x = ART.left + 8 + (i * 59) % 143;
    const y = ART.top + 9 + (i * 29) % 114;
    const intensity = Math.max(0, 1 - Math.abs(x + y * slope - center) / 50);
    if (intensity <= 0) continue;
    g.fillStyle(SPECTRUM[i % SPECTRUM.length], intensity * 0.82).fillRect(x, y - 2, 1, 5);
    g.fillStyle(0xfff9d8, intensity * 0.85).fillRect(x - 2, y, 5, 1);
  }
}
