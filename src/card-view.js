import Phaser from 'phaser';
import { conditionTier } from './cards.js';

export const CARD_WIDTH = 196;
export const CARD_HEIGHT = CARD_WIDTH * 502 / 374;

// Keep the animated foil and major scuffs within the illustration window.
const ART = { left: -80, right: 80, top: -73, bottom: 61 };
const SPECTRUM = [0xff315f, 0xff8035, 0xffe442, 0x62fa72, 0x26e5f4, 0x526bff, 0xd051ff];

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
  view.foilTilt = view.foilLift = view.foilEnergy = 0;
  const { wear } = conditionTier(card.condition);
  if (card.foil) {
    view.foilLayer = scene.add.graphics();
    view.foilGleam = scene.add.graphics().setBlendMode(Phaser.BlendModes.ADD);
    view.add([view.foilLayer, view.foilGleam]);
    view.nextFoilFrame = 0;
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

function spectralLine(layer, x, slope, width, color, alpha) {
  const y0 = Math.max(ART.top + 2, (x - ART.right + 2) / slope);
  const y1 = Math.min(ART.bottom - 2, (x - ART.left - 2) / slope);
  if (y1 > y0) {
    layer.lineStyle(width, color, alpha).lineBetween(x - y0 * slope, y0, x - y1 * slope, y1);
  }
}

export function drawFoil(view, now) {
  if (now < view.nextFoilFrame) return;
  const miniature = view.scaleX * CARD_WIDTH < 82;
  view.nextFoilFrame = now + (miniature ? 72 : 16);
  const color = view.foilLayer.clear();
  const gleam = view.foilGleam.clear();
  const tilt = Phaser.Math.Clamp(view.foilTilt + view.angle / 48, -1.3, 1.3);
  const lift = Phaser.Math.Clamp(view.foilLift, -1.4, 1.4);
  const energy = view.foilEnergy;
  const slope = 0.58 + tilt * 0.26 + lift * 0.15;
  const sweep = Math.sin(now / 460) * 70 + lift * 79 + tilt * 31;
  const drift = Math.sin(now / 730) * 30 + tilt * 22 - lift * 16;

  for (let i = -5; i <= 5; i += miniature ? 2 : 1) {
    const colorIndex = ((i + 14) % SPECTRUM.length);
    spectralLine(color, i * 22 + drift, slope, miniature ? 39 : 21,
      SPECTRUM[colorIndex], 0.24 + energy * 0.09);
  }
  for (let i = -3; i <= 3; i += miniature ? 2 : 1) {
    const hue = SPECTRUM[i + 3];
    spectralLine(color, sweep + i * 9, slope, 10, hue, 0.39 + energy * 0.10);
    if (!miniature) spectralLine(gleam, -sweep * 0.59 + i * 5 - 41, slope + 0.20,
      4, hue, 0.14 + energy * 0.11);
  }
  spectralLine(gleam, sweep + 9, slope, 3, 0xffefd9, 0.68);
  spectralLine(gleam, sweep + 18, slope, 1, 0xfffff6, 0.55);

  const rim = Math.round(Math.sin(now / 340 + lift) * 92);
  gleam.fillStyle(0xb8a1ff, 0.52).fillRect(-92, rim, 2, 15);
  gleam.fillStyle(0xffcc84, 0.60).fillRect(90, -rim, 2, 12);
  for (let i = 0; i < (miniature ? 3 : 8); i++) {
    const x = -72 + (i * 59) % 143;
    const y = -64 + (i * 29) % 114;
    const twinkle = Math.max(0, 1 - Math.abs(x + y * slope - sweep) / 42);
    if (twinkle === 0) continue;
    gleam.fillStyle(SPECTRUM[i % SPECTRUM.length], twinkle * 0.9).fillRect(x - 3, y, 7, 1);
    gleam.fillStyle(0xffffef, twinkle * 0.88).fillRect(x, y - 3, 1, 7);
  }
}
