// The translucent spectrum is shared across Phaser card faces and DOM inspections.
export const FOIL_COLORS = ['#fa748c', '#ffad71', '#ffe887', '#a5e893', '#75e1e4', '#86a7ff', '#c795f4'];
export const FOIL_ALPHA = 0.34;
export const inspectionSpectrum = [...FOIL_COLORS, FOIL_COLORS[0]]
  .map((color, index) => color + Math.round(FOIL_ALPHA * 255).toString(16) + ' ' + index * 8 + '%')
  .join(', ');

// Clip a spectral band against the actual bevelled card silhouette.
export function clipSpectralBand(outline, slope, start, end) {
  function clip(points, offset, sign) {
    return points.flatMap((point, index) => {
      const next = points[(index + 1) % points.length];
      const a = (point.x + slope * point.y - offset) * sign;
      const b = (next.x + slope * next.y - offset) * sign;
      const crossing = (a < 0) !== (b < 0);
      const t = crossing ? a / (a - b) : 0;
      const intersection = { x: point.x + (next.x - point.x) * t, y: point.y + (next.y - point.y) * t };
      return [...(a >= 0 ? [point] : []), ...(crossing ? [intersection] : [])];
    });
  }
  return clip(clip(outline, start, 1), end, -1);
}
