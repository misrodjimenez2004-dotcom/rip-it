export const RIP_TOLERANCE = 7;
const SPACING = 3;

export function ripColor(offset) {
  const distance = Math.abs(offset);
  if (distance <= RIP_TOLERANCE) return 0x9bf1ac;
  if (distance <= RIP_TOLERANCE * 2) return 0xffdb76;
  return 0xff8d87;
}

export function resampleRip(points, spacing = SPACING) {
  if (!points.length) return [];
  const samples = [points[0]];
  let remaining = spacing;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1];
    const b = points[i];
    const length = Math.hypot(b.x - a.x, b.y - a.y);
    for (; remaining <= length; remaining += spacing) {
      const t = remaining / length;
      samples.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
    }
    remaining -= length;
  }
  return samples;
}

export function scoreRip(points, { left, right, y }) {
  if (points.length < 2) return 0;
  const start = points[0];
  const end = points.at(-1);
  const width = right - left;
  const samples = resampleRip(points);
  const squaredError = samples.reduce((sum, point) => sum + (point.y - y) ** 2, 0);
  const deviation = Math.sqrt(squaredError / samples.length);
  const completion = Math.min(1, Math.max(0, (end.x - Math.max(left, start.x)) / width));
  const pathLength = points.slice(1).reduce((sum, point, i) =>
    sum + Math.hypot(point.x - points[i].x, point.y - points[i].y), 0);
  const travel = Math.max(0, end.x - start.x);
  const consistencyLoss = Math.min(19, Math.max(0, pathLength - travel - 5) / width * 40);
  const speed = travel / Math.max(1, end.time - start.time);
  const speedLoss = Math.min(6, Math.max(0, speed - 1.25) * 3);
  const accuracyLoss = Math.min(92, Math.max(0, deviation - 2) * 2.15);
  return Math.round(Math.max(0, 100 - accuracyLoss - consistencyLoss - speedLoss - (1 - completion) * 31));
}

export function ripResult(score) {
  if (score >= 95) return { title: 'PERFECT RIP', color: '#b8ffad' };
  if (score >= 80) return { title: 'CLEAN RIP', color: '#d2ffb6' };
  if (score >= 60) return { title: 'GOOD RIP', color: '#ffe1a3' };
  if (score >= 40) return { title: 'ROUGH RIP', color: '#ffbd90' };
  return { title: 'BAD RIP', color: '#ffa19a' };
}
