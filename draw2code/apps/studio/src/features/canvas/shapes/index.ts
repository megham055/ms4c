/**
 * Generic, well-known shapes offered next to the cloud palettes. They belong
 * to no provider, so the provider-boundary rule never applies to them: they
 * can go anywhere, including inside any cloud's container.
 *
 * Each shape names a maxGraph shape plus a few style keys. The palette
 * preview (`preview`) is a 24x24 SVG path drawn with stroke only.
 */
import type { ShapeId } from '../model/types';

export interface ShapeDef {
  id: ShapeId;
  name: string;
  /** maxGraph style for the shape itself (colors and label come from shapeStyle). */
  style: Record<string, string | number | boolean>;
  size: [number, number];
  keywords: string;
  /** SVG path data in a 24x24 box for the palette tile. */
  preview: string;
}

/** Registered by graph/BlockArrowShape.ts. */
export const BLOCK_ARROW = 'd2cBlockArrow';

export const SHAPES: readonly ShapeDef[] = [
  { id: 'square', name: 'Square', style: { shape: 'rectangle' }, size: [80, 80], keywords: 'box',
    preview: 'M4 4h16v16H4z' },
  { id: 'rectangle', name: 'Rectangle', style: { shape: 'rectangle' }, size: [120, 70], keywords: 'box process',
    preview: 'M2 6h20v12H2z' },
  { id: 'rounded', name: 'Rounded', style: { shape: 'rectangle', rounded: true, arcSize: 18 }, size: [120, 70],
    keywords: 'rounded rectangle start end terminal', preview: 'M6 6h12a4 4 0 0 1 4 4v4a4 4 0 0 1-4 4H6a4 4 0 0 1-4-4v-4a4 4 0 0 1 4-4z' },
  { id: 'circle', name: 'Circle', style: { shape: 'ellipse', aspect: 'fixed' }, size: [80, 80], keywords: 'round',
    preview: 'M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18z' },
  { id: 'ellipse', name: 'Ellipse', style: { shape: 'ellipse' }, size: [120, 70], keywords: 'oval',
    preview: 'M12 6c5.5 0 10 2.7 10 6s-4.5 6-10 6S2 15.3 2 12s4.5-6 10-6z' },
  { id: 'triangle', name: 'Triangle', style: { shape: 'triangle', direction: 'north' }, size: [90, 80],
    keywords: 'warning', preview: 'M12 3l10 18H2z' },
  { id: 'diamond', name: 'Diamond', style: { shape: 'rhombus' }, size: [100, 80], keywords: 'decision rhombus',
    preview: 'M12 2l10 10-10 10L2 12z' },
  { id: 'hexagon', name: 'Hexagon', style: { shape: 'hexagon' }, size: [100, 80], keywords: 'preparation',
    preview: 'M7 4h10l5 8-5 8H7l-5-8z' },
  { id: 'cylinder', name: 'Cylinder', style: { shape: 'cylinder' }, size: [70, 90], keywords: 'database storage disk',
    preview: 'M4 6c0-2 16-2 16 0v12c0 2-16 2-16 0zM4 6c0 2 16 2 16 0' },
  { id: 'cloud', name: 'Cloud', style: { shape: 'cloud' }, size: [120, 80], keywords: 'internet network',
    preview: 'M7 19a5 5 0 0 1-.6-10A6 6 0 0 1 18 8a4.5 4.5 0 0 1-.5 11z' },
  { id: 'arrow-right', name: 'Arrow right', style: { shape: BLOCK_ARROW, d2cDir: 'east' }, size: [120, 60],
    keywords: 'arrow next flow', preview: 'M2 9h12V4l8 8-8 8v-5H2z' },
  { id: 'arrow-left', name: 'Arrow left', style: { shape: BLOCK_ARROW, d2cDir: 'west' }, size: [120, 60],
    keywords: 'arrow back flow', preview: 'M22 9H10V4l-8 8 8 8v-5h12z' },
  { id: 'arrow-up', name: 'Arrow up', style: { shape: BLOCK_ARROW, d2cDir: 'north' }, size: [60, 120],
    keywords: 'arrow flow', preview: 'M9 22V10H4l8-8 8 8h-5v12z' },
  { id: 'arrow-down', name: 'Arrow down', style: { shape: BLOCK_ARROW, d2cDir: 'south' }, size: [60, 120],
    keywords: 'arrow flow', preview: 'M9 2v12H4l8 8 8-8h-5V2z' },
  { id: 'arrow-double', name: 'Double arrow', style: { shape: BLOCK_ARROW, d2cDir: 'east', d2cDouble: true },
    size: [140, 60], keywords: 'arrow both two-way sync', preview: 'M2 12l6-7v4h8V5l6 7-6 7v-4H8v4z' },
];

const BY_ID = new Map(SHAPES.map((s) => [s.id, s]));

export function shapeDef(id: string): ShapeDef | undefined {
  return BY_ID.get(id as ShapeId);
}

export function isShapeId(id: unknown): id is ShapeId {
  return typeof id === 'string' && BY_ID.has(id as ShapeId);
}

export function searchShapes(query: string): ShapeDef[] {
  const q = query.trim().toLowerCase();
  if (!q) return [...SHAPES];
  return SHAPES.filter((s) => `${s.name} ${s.keywords}`.toLowerCase().includes(q));
}
