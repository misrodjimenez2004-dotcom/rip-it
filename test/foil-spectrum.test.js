import test from 'node:test';
import assert from 'node:assert/strict';
import { clipSpectralBand, FOIL_COLORS, inspectionSpectrum } from '../src/foil-spectrum.js';

const card = [
  { x: 5, y: 0 }, { x: 89, y: 0 }, { x: 94, y: 5 }, { x: 94, y: 121 },
  { x: 89, y: 126 }, { x: 5, y: 126 }, { x: 0, y: 121 }, { x: 0, y: 5 },
];
const area = ring => Math.abs(ring.reduce((sum, point, i) => {
  const next = ring[(i + 1) % ring.length];
  return sum + point.x * next.y - next.x * point.y;
}, 0)) / 2;

test('tilted spectral bands cover the complete bevelled card and stay within it', () => {
  for (const slope of [-0.35, 0, 0.49, 1.23]) {
    for (const offset of [0, 2.5, 5.9]) {
      let covered = 0;
      for (let u = -80 + offset; u < 260; u += 6) {
        const band = clipSpectralBand(card, slope, u, u + 6);
        for (const { x, y } of band) {
          assert(x >= -1e-8 && x <= 94 + 1e-8 && y >= -1e-8 && y <= 126 + 1e-8);
        }
        covered += area(band);
      }
      assert(Math.abs(covered - area(card)) < 1e-6);
    }
  }
  assert.equal(FOIL_COLORS.length, 7);
  for (const color of FOIL_COLORS) assert(inspectionSpectrum.includes(color));
  assert(!inspectionSpectrum.includes('transparent'));
});
