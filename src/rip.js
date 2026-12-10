export const RIP_TOLERANCE = 7;
const SPACING = 3;
const TOLERANCES = { straight: RIP_TOLERANCE, wave: 5.6, doubleWave: 5.2, roundedZigzag: 4.8, precisionCurve: 4.5 };

const PATTERNS = {
  straight: () => 0,
  wave: t => Math.sin(t * Math.PI * 2) * 11,
  doubleWave: t => Math.sin(t * Math.PI * 4) * 10,
  roundedZigzag: t => Math.atan(2.4 * Math.sin(t * Math.PI * 4)) * 8,
  precisionCurve: t => Math.sin(t * Math.PI) * (20 + 9 * Math.sin(t * Math.PI * 2)),
};

export function ripPattern(bounds, kind, toleranceScale = 1) {
  const shape = PATTERNS[kind] ?? PATTERNS.straight;
  const pointAt = x => bounds.y + shape(Math.min(1, Math.max(0, (x - bounds.left) / (bounds.right - bounds.left))));
  const points = Array.from({ length: 41 }, (_, i) => {
    const x = bounds.left + (bounds.right - bounds.left) * i / 40;
    return { x, y: pointAt(x) };
  });
  return { ...bounds, points, pointAt, tolerance: (TOLERANCES[kind] ?? 5.6) * toleranceScale };
}

export function ripDistance(point, pattern) {
  if (!pattern.points) return Math.abs(point.y - pattern.y);
  let best = Infinity;
  for (let i = 1; i < pattern.points.length; i++) {
    const a = pattern.points[i - 1], b = pattern.points[i];
    const dx = b.x - a.x, dy = b.y - a.y;
    const t = Math.max(0, Math.min(1, ((point.x - a.x) * dx + (point.y - a.y) * dy) / (dx * dx + dy * dy)));
    best = Math.min(best, (point.x - a.x - dx * t) ** 2 + (point.y - a.y - dy * t) ** 2);
  }
  return Math.sqrt(best);
}

export function ripColor(offset, tolerance = RIP_TOLERANCE) {
  const distance = Math.abs(offset);
  if (distance <= tolerance) return 0x9bf1ac;
  if (distance <= tolerance * 2) return 0xffdb76;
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

export function scoreRip(points, pattern) {
  const { left, right } = pattern;
  if (points.length < 2) return 0;
  const start = points[0];
  const end = points.at(-1);
  const width = right - left;
  const samples = resampleRip(points);
  const squaredError = samples.reduce((sum, point) => sum + ripDistance(point, pattern) ** 2, 0);
  const deviation = Math.sqrt(squaredError / samples.length) * RIP_TOLERANCE / (pattern.tolerance ?? RIP_TOLERANCE);
  const completion = Math.min(1, Math.max(0, (end.x - Math.max(left, start.x)) / width));
  const pathLength = points.slice(1).reduce((sum, point, i) =>
    sum + Math.hypot(point.x - points[i].x, point.y - points[i].y), 0);
  const travel = Math.max(0, end.x - start.x);
  const idealLength = pattern.points ? pattern.points.slice(1).reduce((sum, point, i) => {
    const a = pattern.points[i];
    const startX = Math.max(a.x, start.x);
    const endX = Math.min(point.x, end.x);
    return sum + Math.max(0, endX - startX) / (point.x - a.x) * Math.hypot(point.x - a.x, point.y - a.y);
  }, 0) : travel;
  const consistencyLoss = Math.min(19, Math.max(0, pathLength - idealLength - 5) / width * 40);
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
