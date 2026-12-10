import Phaser from 'phaser';
import { clipSpectralBand, FOIL_ALPHA, FOIL_COLORS } from './foil-spectrum.js';
import { conditionTier } from './cards.js';

export const CARD_WIDTH = 196;
export const CARD_HEIGHT = CARD_WIDTH * 502 / 374;

const halfWidth = CARD_WIDTH / 2;
const halfHeight = CARD_HEIGHT / 2;
const cut = 10.5;
const outline = [
  [-halfWidth + cut, -halfHeight], [halfWidth - cut, -halfHeight],
  [halfWidth, -halfHeight + cut], [halfWidth, halfHeight - cut],
  [halfWidth - cut, halfHeight], [-halfWidth + cut, halfHeight],
  [-halfWidth, halfHeight - cut], [-halfWidth, -halfHeight + cut],
].map(([x, y]) => ({ x, y }));
const spectralSteps = FOIL_COLORS.flatMap((hex, index) => {
  const first = Phaser.Display.Color.HexStringToColor(hex);
  const next = Phaser.Display.Color.HexStringToColor(FOIL_COLORS[(index + 1) % FOIL_COLORS.length]);
  return Array.from({ length: 4 }, (_, step) => {
    const color = Phaser.Display.Color.Interpolate.ColorWithColor(first, next, 4, step);
    return Phaser.Display.Color.GetColor(color.r, color.g, color.b);
  });
});

function wearLayer(scene, card, wear, canvasOrigin = false) {
  const marks = scene.add.graphics();
  if (canvasOrigin) marks.translateCanvas(CARD_WIDTH / 2, CARD_HEIGHT / 2);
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

export function paintInspectionFace(scene, canvas, card) {
  canvas.width = CARD_WIDTH;
  canvas.height = Math.ceil(CARD_HEIGHT);
  const context = canvas.getContext('2d');
  context.imageSmoothingEnabled = false;
  context.drawImage(scene.textures.get(card.art).getSourceImage(), 0, 0, CARD_WIDTH, CARD_HEIGHT);
  const wear = conditionTier(card.condition).wear;
  if (wear) {
    const layer = wearLayer(scene, card, wear, true);
    const texture = document.createElement('canvas');
    texture.width = CARD_WIDTH;
    texture.height = canvas.height;
    layer.generateTexture(texture, texture.width, texture.height);
    context.drawImage(texture, 0, 0);
    layer.destroy();
  }
}

export function createCardView(scene, card, width) {
  const view = scene.add.container().setSize(CARD_WIDTH, CARD_HEIGHT).setScale(width / CARD_WIDTH);
  const art = scene.add.image(0, 0, card.art).setDisplaySize(CARD_WIDTH, CARD_HEIGHT);
  view.add(art);
  view.foilTilt = view.foilLift = view.foilEnergy = 0;
  const { wear } = conditionTier(card.condition);
  if (card.foil) {
    view.foilLayer = scene.add.graphics();
    view.add(view.foilLayer);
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

export function drawFoil(view, now) {
  if (now < view.nextFoilFrame) return;
  view.nextFoilFrame = now + (view.scaleX * CARD_WIDTH < 82 ? 86 : 27);
  const layer = view.foilLayer.clear();
  const tilt = Phaser.Math.Clamp(view.foilTilt + view.angle / 48, -1.3, 1.3);
  const lift = Phaser.Math.Clamp(view.foilLift, -1.4, 1.4);
  const slope = 0.49 + tilt * 0.23 + lift * 0.17;
  const sweep = Math.sin(now / 1650) * 22 + lift * 49 + tilt * 32;
  const bandWidth = 6;
  const bound = halfWidth + Math.abs(slope) * halfHeight;
  const count = spectralSteps.length;
  for (let i = Math.floor((-bound - sweep) / bandWidth); i * bandWidth + sweep < bound; i++) {
    const start = i * bandWidth + sweep;
    const points = clipSpectralBand(outline, slope, start, start + bandWidth);
    if (points.length >= 3) {
      layer.fillStyle(spectralSteps[((i % count) + count) % count], FOIL_ALPHA)
        .fillPoints(points, true);
    }
  }
}
