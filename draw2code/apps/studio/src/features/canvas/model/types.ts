/**
 * Serializable diagram model. This is the contract the canvas saves, loads and
 * exports; it does not depend on maxGraph, so later steps (semantic model,
 * agents, code generation) can read it without a browser.
 */

export type ProviderId = 'aws' | 'azure' | 'gcp';

export type CellKind = 'icon' | 'group' | 'text' | 'stroke' | 'edge' | 'shape' | 'image';

/** Generic, provider-neutral shapes from shapes/index.ts. */
export type ShapeId =
  | 'square' | 'rectangle' | 'rounded' | 'circle' | 'ellipse' | 'triangle' | 'diamond'
  | 'hexagon' | 'cylinder' | 'cloud'
  | 'arrow-right' | 'arrow-left' | 'arrow-up' | 'arrow-down' | 'arrow-double';

/** Style values are plain maxGraph style keys (e.g. strokeColor, dashed). */
export type StyleRecord = Record<string, string | number | boolean>;

export interface Bounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * User-entered key-value pairs on any cell (e.g. instance type, owner, SKU).
 * Keys are unique and kept in the order the user entered them.
 */
export type Properties = Record<string, string>;

interface BaseRecord {
  id: string;
  kind: CellKind;
  properties?: Properties;
  /** Id of the containing group, or undefined for top level. Bounds and waypoints are relative to it. */
  parent?: string;
  label: string;
  style: StyleRecord;
}

export interface IconRecord extends BaseRecord {
  kind: 'icon';
  bounds: Bounds;
  provider: ProviderId;
  /** Manifest id, e.g. "compute/amazon-ec2". */
  iconId: string;
}

export interface GroupRecord extends BaseRecord {
  kind: 'group';
  bounds: Bounds;
  provider?: ProviderId;
  /** Template id from the provider's group catalog, e.g. "aws:vpc". */
  template?: string;
}

/** A generic shape (square, circle, arrow…). It belongs to no cloud, so it may go anywhere. */
export interface ShapeRecord extends BaseRecord {
  kind: 'shape';
  bounds: Bounds;
  shape: ShapeId;
}

/** A third-party icon the user added; the picture lives in the book's assets. */
export interface ImageRecord extends BaseRecord {
  kind: 'image';
  bounds: Bounds;
  assetId: string;
}

export interface TextRecord extends BaseRecord {
  kind: 'text';
  bounds: Bounds;
}

/** A freehand stroke. Points are normalized to 0..1 within `bounds`. */
export interface StrokeRecord extends BaseRecord {
  kind: 'stroke';
  bounds: Bounds;
  points: Array<[number, number]>;
}

export interface EdgeRecord extends BaseRecord {
  kind: 'edge';
  source?: string;
  target?: string;
  /** Set on arrows drawn with the arrow tools; their ends may be free points. */
  arrow?: 'single' | 'double';
  /** Free end points (relative to the parent) where an arrow is not attached. */
  sourcePoint?: [number, number];
  targetPoint?: [number, number];
  /** Waypoints, relative to the parent. */
  waypoints?: Array<[number, number]>;
}

export type CellRecord = IconRecord | GroupRecord | ShapeRecord | ImageRecord | TextRecord | StrokeRecord | EdgeRecord;
export type VertexRecord = Exclude<CellRecord, EdgeRecord>;

export interface Viewport {
  scale: number;
  tx: number;
  ty: number;
}

export interface Page {
  id: string;
  title: string;
  caption: string;
  cells: CellRecord[];
  viewport?: Viewport;
  updatedAt: string;
}

/**
 * A user-supplied icon, shared by every plate of the book. `data` is a
 * base64 data URL (PNG, JPEG, WebP, GIF or sanitized SVG).
 */
export interface ImageAsset {
  id: string;
  name: string;
  data: string;
  /** Where it came from, for the record: a file name or the URL. */
  source?: string;
  addedAt: string;
}

export interface PictureBook {
  format: 'draw2code.picture-book';
  version: 1;
  id: string;
  title: string;
  pages: Page[];
  activePageId: string;
  updatedAt: string;
  /** Third-party icons keyed by id. Optional, so older books still load. */
  assets?: Record<string, ImageAsset>;
}
