/**
 * Pure geometry for freehand strokes: simplification, smoothing and hit testing.
 * Kept free of maxGraph and DOM so it is unit tested directly.
 */
export type Pt = [number, number];

export interface StrokeGeometry {
  x: number;
  y: number;
  width: number;
  height: number;
  /** Points normalized to 0..1 within the box above. */
  points: Pt[];
}

function perpendicularDistance(p: Pt, a: Pt, b: Pt): number {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const len2 = dx * dx + dy * dy;
  if (len2 === 0) return Math.hypot(p[0] - a[0], p[1] - a[1]);
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len2));
  return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy));
}

/** Ramer–Douglas–Peucker simplification (iterative, no recursion limit). */
export function simplify(points: Pt[], tolerance: number): Pt[] {
  if (points.length <= 2) return points.slice();
  const keep = new Uint8Array(points.length);
  keep[0] = keep[points.length - 1] = 1;
  const stack: Array<[number, number]> = [[0, points.length - 1]];
  while (stack.length) {
    const [first, last] = stack.pop()!;
    let maxDist = 0;
    let index = -1;
    for (let i = first + 1; i < last; i++) {
      const d = perpendicularDistance(points[i], points[first], points[last]);
      if (d > maxDist) {
        maxDist = d;
        index = i;
      }
    }
    if (index >= 0 && maxDist > tolerance) {
      keep[index] = 1;
      stack.push([first, index], [index, last]);
    }
  }
  return points.filter((_, i) => keep[i]);
}

/** Drops points closer than `minDistance` to the previous kept point (pointer jitter). */
export function dedupe(points: Pt[], minDistance = 1): Pt[] {
  const out: Pt[] = [];
  for (const p of points) {
    const last = out[out.length - 1];
    if (!last || Math.hypot(p[0] - last[0], p[1] - last[1]) >= minDistance) out.push(p);
  }
  const end = points[points.length - 1];
  if (end && out[out.length - 1] !== end) out.push(end);
  return out;
}

/**
 * Turns raw pointer samples (graph coordinates) into a stroke box with
 * normalized points. `padding` keeps the stroke width inside the box.
 */
export function buildStroke(raw: Pt[], padding: number, tolerance = 1.2): StrokeGeometry | null {
  const pts = simplify(dedupe(raw), tolerance);
  if (pts.length < 2) return null;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const [x, y] of pts) {
    minX = Math.min(minX, x);
    minY = Math.min(minY, y);
    maxX = Math.max(maxX, x);
    maxY = Math.max(maxY, y);
  }
  const x = minX - padding;
  const y = minY - padding;
  const width = Math.max(maxX - minX + padding * 2, 1);
  const height = Math.max(maxY - minY + padding * 2, 1);
  const round = (n: number) => Math.round(n * 10000) / 10000;
  return {
    x,
    y,
    width,
    height,
    points: pts.map(([px, py]) => [round((px - x) / width), round((py - y) / height)]),
  };
}

export interface BezierSegment {
  c1: Pt;
  c2: Pt;
  to: Pt;
}

/** Catmull–Rom spline through the points, as cubic Bézier segments. */
export function smoothSegments(points: Pt[], tension = 0.5): BezierSegment[] {
  const segs: BezierSegment[] = [];
  const k = tension / 3;
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[i - 1] ?? points[i];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[i + 2] ?? p2;
    segs.push({
      c1: [p1[0] + (p2[0] - p0[0]) * k, p1[1] + (p2[1] - p0[1]) * k],
      c2: [p2[0] - (p3[0] - p1[0]) * k, p2[1] - (p3[1] - p1[1]) * k],
      to: p2,
    });
  }
  return segs;
}

/** Maps normalized points into a box. */
export function denormalize(points: Pt[], x: number, y: number, w: number, h: number): Pt[] {
  return points.map(([px, py]) => [x + px * w, y + py * h]);
}

/** True if (px, py) is within `tolerance` of the polyline. */
export function hitsPolyline(points: Pt[], px: number, py: number, tolerance: number): boolean {
  if (points.length === 1) return Math.hypot(points[0][0] - px, points[0][1] - py) <= tolerance;
  for (let i = 0; i < points.length - 1; i++) {
    if (perpendicularDistance([px, py], points[i], points[i + 1]) <= tolerance) return true;
  }
  return false;
}
