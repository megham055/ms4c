/**
 * Converts between the live maxGraph model and serializable CellRecords.
 */
import { type AbstractGraph, type Cell, type CellStyle, Geometry, Point } from '@maxgraph/core';
import type { CellRecord, StyleRecord, VertexRecord } from '../model/types';
import { newId } from '../model/ids';
import { CellData, type CellMeta, cellData } from './cellData';

/** Resolves an icon to a URL when loading, so stored pages survive icon path changes. */
export type IconResolver = (provider: string, iconId: string) => string | undefined;
/** Resolves a third-party icon (book asset) to its data URL. */
export type AssetResolver = (assetId: string) => string | undefined;

/** Shown for a third-party icon whose picture is missing from the book. */
export const MISSING_IMAGE =
  'data:image/svg+xml;base64,' +
  btoa('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><rect x="2" y="2" width="20" height="20" rx="3" fill="#F4F5F7" stroke="#9AA5B1" stroke-dasharray="3 2"/><path d="M8 8l8 8M16 8l-8 8" stroke="#9AA5B1" stroke-width="1.5"/></svg>');

function toStyleRecord(style: CellStyle): StyleRecord {
  const out: StyleRecord = {};
  for (const [k, v] of Object.entries(style)) {
    if (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') out[k] = v;
  }
  return out;
}

const round = (n: number) => Math.round(n * 100) / 100;

function vertexRecord(cell: Cell, parentId: string | undefined): VertexRecord | null {
  const data = cellData(cell.value);
  const geo = cell.getGeometry();
  if (!data || !geo || data.kind === 'edge') return null;
  const base = {
    id: cell.getId()!,
    parent: parentId,
    label: data.label,
    style: toStyleRecord(cell.getStyle()),
    bounds: { x: round(geo.x), y: round(geo.y), width: round(geo.width), height: round(geo.height) },
    ...(data.meta.properties ? { properties: { ...data.meta.properties } } : {}),
  };
  switch (data.kind) {
    case 'icon':
      return { ...base, kind: 'icon', provider: data.meta.provider!, iconId: data.meta.iconId! };
    case 'group':
      return { ...base, kind: 'group', provider: data.meta.provider, template: data.meta.template };
    case 'stroke':
      return { ...base, kind: 'stroke', points: data.meta.points ?? [] };
    case 'shape':
      return { ...base, kind: 'shape', shape: data.meta.shape! };
    case 'image': {
      // The picture lives once in the book's assets, not in every cell.
      const { image: _image, ...style } = base.style;
      return { ...base, style, kind: 'image', assetId: data.meta.assetId! };
    }
    default:
      return { ...base, kind: 'text' };
  }
}

/** Walks the default layer depth first, so a group always precedes its children. */
export function graphToRecords(graph: AbstractGraph): CellRecord[] {
  const layer = graph.getDefaultParent();
  const vertices: CellRecord[] = [];
  const edges: CellRecord[] = [];
  const visit = (parent: Cell, parentId: string | undefined) => {
    for (const cell of parent.children ?? []) {
      if (cell.isEdge()) {
        const data = cellData(cell.value);
        const geo = cell.getGeometry();
        const pts = geo?.points ?? [];
        const source = cell.getTerminal(true);
        const target = cell.getTerminal(false);
        const free = (p: Point | null | undefined, attached: unknown) =>
          !attached && p ? ([round(p.x), round(p.y)] as [number, number]) : undefined;
        const sourcePoint = free(geo?.sourcePoint, source);
        const targetPoint = free(geo?.targetPoint, target);
        edges.push({
          id: cell.getId()!,
          kind: 'edge',
          parent: parentId,
          label: data?.label ?? String(cell.value ?? ''),
          style: toStyleRecord(cell.getStyle()),
          source: source?.getId() ?? undefined,
          target: target?.getId() ?? undefined,
          ...(data?.meta.arrow ? { arrow: data.meta.arrow } : {}),
          ...(sourcePoint ? { sourcePoint } : {}),
          ...(targetPoint ? { targetPoint } : {}),
          waypoints: pts.length ? pts.map((p) => [round(p.x), round(p.y)] as [number, number]) : undefined,
          ...(data?.meta.properties ? { properties: { ...data.meta.properties } } : {}),
        });
      } else if (cell.isVertex()) {
        const rec = vertexRecord(cell, parentId);
        if (rec) vertices.push(rec);
        visit(cell, cell.getId()!);
      }
    }
  };
  visit(layer, undefined);
  return [...vertices, ...edges];
}

/** Replaces the graph content with the records. Unknown parents fall back to the layer. */
export function recordsToGraph(
  graph: AbstractGraph,
  records: CellRecord[],
  resolveIcon?: IconResolver,
  resolveAsset?: AssetResolver,
): void {
  const model = graph.getDataModel();
  const layer = graph.getDefaultParent();
  const byId = new Map<string, Cell>();
  graph.batchUpdate(() => {
    graph.removeCells(layer.children?.slice() ?? [], true);
    for (const r of records) {
      if (r.kind === 'edge') continue;
      const parent = (r.parent && byId.get(r.parent)) || layer;
      const style = { ...r.style } as CellStyle;
      if (r.kind === 'icon') {
        const url = resolveIcon?.(r.provider, r.iconId);
        if (url) style.image = url;
      }
      if (r.kind === 'image') style.image = resolveAsset?.(r.assetId) ?? MISSING_IMAGE;
      const meta: CellMeta =
        r.kind === 'icon'
          ? { provider: r.provider, iconId: r.iconId }
          : r.kind === 'group'
            ? { provider: r.provider, template: r.template }
            : r.kind === 'stroke'
              ? { points: r.points }
              : r.kind === 'shape'
                ? { shape: r.shape }
                : r.kind === 'image'
                  ? { assetId: r.assetId }
                  : {};
      if (r.properties) meta.properties = { ...r.properties };
      const { x, y, width, height } = r.bounds;
      const cell = graph.insertVertex({
        parent,
        id: r.id,
        value: new CellData(r.kind, r.label, meta),
        position: [x, y],
        size: [width, height],
        style,
      });
      byId.set(r.id, cell);
    }
    for (const r of records) {
      if (r.kind !== 'edge') continue;
      const parent = (r.parent && byId.get(r.parent)) || layer;
      const source = r.source ? byId.get(r.source) ?? null : null;
      const target = r.target ? byId.get(r.target) ?? null : null;
      // A link needs its ends; a drawn arrow may have free ends instead.
      if ((!source && !r.sourcePoint) || (!target && !r.targetPoint)) continue;
      const meta: CellMeta = {};
      if (r.arrow) meta.arrow = r.arrow;
      if (r.properties) meta.properties = { ...r.properties };
      const edge = graph.insertEdge({
        parent,
        id: r.id || newId('e'), // series saved before link ids were fixed have empty ones
        value: new CellData('edge', r.label, meta),
        source,
        target,
        style: { ...r.style } as CellStyle,
      });
      if (r.waypoints?.length || r.sourcePoint || r.targetPoint) {
        const geo = (edge.getGeometry() ?? new Geometry()).clone();
        if (r.waypoints?.length) geo.points = r.waypoints.map(([px, py]) => new Point(px, py));
        if (!source && r.sourcePoint) geo.setTerminalPoint(new Point(...r.sourcePoint), true);
        if (!target && r.targetPoint) geo.setTerminalPoint(new Point(...r.targetPoint), false);
        model.setGeometry(edge, geo);
      }
    }
  });
}
