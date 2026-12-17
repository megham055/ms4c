import { type AbstractCanvas2D, Shape, ShapeRegistry } from '@maxgraph/core';
import { BLOCK_ARROW } from '../shapes';

type Dir = 'east' | 'west' | 'north' | 'south';

/**
 * Polygon for a block arrow pointing east in a unit box, as [x, y] pairs.
 * The shaft is half the height; the head takes a third of the length.
 */
export function arrowPolygon(double: boolean): Array<[number, number]> {
  const head = double ? 0.28 : 0.38;
  if (double) {
    return [[0, 0.5], [head, 0], [head, 0.25], [1 - head, 0.25], [1 - head, 0], [1, 0.5],
      [1 - head, 1], [1 - head, 0.75], [head, 0.75], [head, 1]];
  }
  return [[0, 0.25], [1 - head, 0.25], [1 - head, 0], [1, 0.5], [1 - head, 1], [1 - head, 0.75], [0, 0.75]];
}

/** Maps a unit point of the east-pointing arrow to the given direction. */
export function orient([u, v]: [number, number], dir: Dir): [number, number] {
  switch (dir) {
    case 'west': return [1 - u, v];
    case 'north': return [v, 1 - u];
    case 'south': return [v, u];
    default: return [u, v];
  }
}

/** A filled block arrow (single or double headed) that resizes with its cell.
 * Its direction is our own d2cDir key: maxGraph would rotate the canvas for
 * `direction` on top of the orientation computed here. */
export class BlockArrowShape extends Shape {
  override paintVertexShape(c: AbstractCanvas2D, x: number, y: number, w: number, h: number): void {
    const style = (this.style ?? {}) as Record<string, unknown>;
    const dir = (['east', 'west', 'north', 'south'].includes(String(style.d2cDir)) ? style.d2cDir : 'east') as Dir;
    const pts = arrowPolygon(Boolean(style.d2cDouble)).map((p) => orient(p, dir));
    c.begin();
    pts.forEach(([u, v], i) => (i === 0 ? c.moveTo(x + u * w, y + v * h) : c.lineTo(x + u * w, y + v * h)));
    c.close();
    c.fillAndStroke();
  }
}

let registered = false;
export function registerBlockArrowShape(): void {
  if (registered) return;
  ShapeRegistry.add(BLOCK_ARROW, BlockArrowShape);
  registered = true;
}
