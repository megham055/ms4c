import { type AbstractCanvas2D, Shape, ShapeRegistry } from '@maxgraph/core';
import { cellData } from './cellData';
import { denormalize, smoothSegments } from './freehand';

export const FREEHAND_SHAPE = 'd2cFreehand';

/**
 * Paints a freehand stroke. The points live in the cell's CellData (normalized),
 * so the stroke moves, scales and resizes like any other vertex.
 */
export class FreehandShape extends Shape {
  override paintVertexShape(c: AbstractCanvas2D, x: number, y: number, w: number, h: number): void {
    const points = cellData(this.state?.cell.value)?.meta.points;
    if (!points || points.length < 2) return;
    const pts = denormalize(points, x, y, w, h);
    c.setLineCap('round');
    c.setLineJoin('round');
    c.begin();
    c.moveTo(pts[0][0], pts[0][1]);
    for (const s of smoothSegments(pts)) c.curveTo(s.c1[0], s.c1[1], s.c2[0], s.c2[1], s.to[0], s.to[1]);
    c.stroke();
  }
}

let registered = false;
export function registerFreehandShape(): void {
  if (registered) return;
  ShapeRegistry.add(FREEHAND_SHAPE, FreehandShape);
  registered = true;
}
