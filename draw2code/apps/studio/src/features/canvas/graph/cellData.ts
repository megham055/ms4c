import type { CellKind, Properties, ProviderId, ShapeId } from '../model/types';

export interface CellMeta {
  provider?: ProviderId;
  iconId?: string;
  template?: string;
  /** Freehand stroke points, normalized to 0..1 of the cell bounds. */
  points?: Array<[number, number]>;
  /** Generic shape id (kind 'shape'). */
  shape?: ShapeId;
  /** Book asset id of a third-party icon (kind 'image'). */
  assetId?: string;
  /** Arrow drawn with the arrow tools (kind 'edge'); its ends may be free. */
  arrow?: 'single' | 'double';
  /** User key-value properties. */
  properties?: Properties;
}

/**
 * The user object stored on every maxGraph cell. Immutable: label edits replace
 * it (so undo keeps the old one) and clone() gives copy/paste its own instance.
 */
export class CellData {
  constructor(
    readonly kind: CellKind,
    readonly label: string,
    readonly meta: CellMeta = {},
  ) {}

  withLabel(label: string): CellData {
    return new CellData(this.kind, label, this.meta);
  }

  withProperties(properties: Properties | undefined): CellData {
    const meta = { ...this.meta };
    if (properties && Object.keys(properties).length) meta.properties = { ...properties };
    else delete meta.properties;
    return new CellData(this.kind, this.label, meta);
  }

  clone(): CellData {
    return new CellData(this.kind, this.label, structuredClone(this.meta));
  }

  toString(): string {
    return this.label;
  }
}

export function cellData(value: unknown): CellData | undefined {
  return value instanceof CellData ? value : undefined;
}
