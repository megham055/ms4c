import { describe, expect, it } from 'vitest';
import { buildStroke, dedupe, hitsPolyline, simplify, smoothSegments, type Pt } from '../../src/features/canvas/graph/freehand';

describe('freehand geometry', () => {
  it('simplify keeps endpoints and drops collinear points', () => {
    const line: Pt[] = Array.from({ length: 50 }, (_, i) => [i, i * 2]);
    expect(simplify(line, 0.5)).toEqual([[0, 0], [49, 98]]);
  });

  it('simplify keeps corners', () => {
    const corner: Pt[] = [[0, 0], [5, 0], [10, 0], [10, 5], [10, 10]];
    expect(simplify(corner, 0.5)).toEqual([[0, 0], [10, 0], [10, 10]]);
  });

  it('dedupe drops jitter but keeps the final point', () => {
    expect(dedupe([[0, 0], [0.2, 0.1], [3, 0], [3.1, 0]], 1)).toEqual([[0, 0], [3, 0], [3.1, 0]]);
  });

  it('buildStroke normalizes points into a padded box', () => {
    const s = buildStroke([[10, 10], [50, 30], [90, 10]], 2)!;
    expect(s.x).toBe(8);
    expect(s.y).toBe(8);
    expect(s.width).toBe(84);
    expect(s.height).toBe(24);
    for (const [px, py] of s.points) {
      expect(px).toBeGreaterThanOrEqual(0);
      expect(px).toBeLessThanOrEqual(1);
      expect(py).toBeGreaterThanOrEqual(0);
      expect(py).toBeLessThanOrEqual(1);
    }
  });

  it('buildStroke rejects a single point', () => {
    expect(buildStroke([[1, 1]], 2)).toBeNull();
  });

  it('smoothSegments yields one Bézier per gap, ending on each point', () => {
    const pts: Pt[] = [[0, 0], [10, 10], [20, 0]];
    const segs = smoothSegments(pts);
    expect(segs).toHaveLength(2);
    expect(segs.map((s) => s.to)).toEqual([[10, 10], [20, 0]]);
  });

  it('hitsPolyline tests distance to the path, not the bounding box', () => {
    const arc: Pt[] = [[0, 0], [100, 0], [100, 100]];
    expect(hitsPolyline(arc, 50, 2, 4)).toBe(true);
    expect(hitsPolyline(arc, 50, 50, 4)).toBe(false);
  });
});
