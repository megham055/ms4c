/**
 * Diagram rules checked after every edit. Pure functions over CellRecords so
 * they are testable and can run server side on saved books too.
 */
import type { Bounds, CellRecord, ProviderId, VertexRecord } from './types';

/** One cell sitting inside (or overlapping) a container of another provider. */
export interface ProviderConflict {
  cellId: string;
  cellProvider: ProviderId;
  containerId: string;
  containerProvider: ProviderId;
}

const PROVIDER_NAMES: Record<ProviderId, string> = { aws: 'AWS', azure: 'Azure', gcp: 'Google Cloud' };

/** Resolves bounds relative to the page by walking up the parent chain. */
export function absoluteBounds(records: CellRecord[]): Map<string, Bounds> {
  const byId = new Map(records.map((r) => [r.id, r]));
  const out = new Map<string, Bounds>();
  const resolve = (r: VertexRecord, depth = 0): Bounds => {
    const cached = out.get(r.id);
    if (cached) return cached;
    let { x, y } = r.bounds;
    const parent = r.parent ? byId.get(r.parent) : undefined;
    if (parent && parent.kind !== 'edge' && depth < 64) {
      const p = resolve(parent, depth + 1);
      x += p.x;
      y += p.y;
    }
    const b = { x, y, width: r.bounds.width, height: r.bounds.height };
    out.set(r.id, b);
    return b;
  };
  for (const r of records) if (r.kind !== 'edge') resolve(r);
  return out;
}

const overlaps = (a: Bounds, b: Bounds) =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

/**
 * A resource or container of one provider may not sit inside or overlap a
 * container of another provider: it has to stay outside that boundary.
 * Plain groups, text and ink have no provider and may go anywhere, but a
 * provider resource inside a plain group is still checked by position.
 */
export function findProviderConflicts(records: CellRecord[]): ProviderConflict[] {
  const abs = absoluteBounds(records);
  const tagged = records.filter(
    (r): r is VertexRecord & { provider: ProviderId } =>
      (r.kind === 'icon' || r.kind === 'group') && Boolean(r.provider),
  );
  const containers = tagged.filter((r) => r.kind === 'group');
  const conflicts: ProviderConflict[] = [];
  for (const cell of tagged) {
    for (const box of containers) {
      if (box.id === cell.id || box.provider === cell.provider) continue;
      if (overlaps(abs.get(cell.id)!, abs.get(box.id)!)) {
        conflicts.push({ cellId: cell.id, cellProvider: cell.provider, containerId: box.id, containerProvider: box.provider });
      }
    }
  }
  return conflicts;
}

export const conflictKey = (c: ProviderConflict) => [c.cellId, c.containerId].sort().join('|');

/**
 * Explains a conflict from the point of view of the cell the user just
 * touched (`movedIds`), naming the other provider's boundary it ran into.
 */
export function describeConflict(c: ProviderConflict, records: CellRecord[], movedIds: ReadonlySet<string> = new Set()): string {
  const label = (id: string) => records.find((r) => r.id === id)?.label || 'item';
  // If the user moved the container onto the resource, speak about the container.
  const flip = movedIds.has(c.containerId) && !movedIds.has(c.cellId);
  const [mine, mineProvider, other, otherProvider] = flip
    ? [c.containerId, c.containerProvider, c.cellId, c.cellProvider]
    : [c.cellId, c.cellProvider, c.containerId, c.containerProvider];
  const otherIsBox = records.find((r) => r.id === other)?.kind === 'group';
  return (
    `${PROVIDER_NAMES[mineProvider]} “${label(mine)}” would overlap the ${PROVIDER_NAMES[otherProvider]} ` +
    `${otherIsBox ? 'boundary' : 'resource'} “${label(other)}”. Keep it outside, side by side.`
  );
}

/** The cell to highlight for a refused edit: the one the user ran into. */
export function boundaryOf(c: ProviderConflict, movedIds: ReadonlySet<string>): string {
  return movedIds.has(c.containerId) && !movedIds.has(c.cellId) ? c.cellId : c.containerId;
}

/**
 * Sizes a new container dropped at `anchor` so it sits beside, not over,
 * other providers' boundaries (hybrid diagrams). The box grows right and down
 * from `desired`; any obstacle in the way trims it. Returns null when the
 * anchor itself is inside an obstacle or the space left is below `min`.
 */
export function fitBeside(
  desired: Bounds,
  anchor: { x: number; y: number },
  obstacles: Bounds[],
  min: { width: number; height: number } = { width: 160, height: 120 },
  gap = 20,
): Bounds | null {
  let { x, y, width, height } = desired;
  const contains = (b: Bounds, px: number, py: number) =>
    px >= b.x && px <= b.x + b.width && py >= b.y && py <= b.y + b.height;
  if (obstacles.some((o) => contains(o, anchor.x, anchor.y))) return null;

  for (let pass = 0; pass < 4; pass++) {
    let changed = false;
    for (const o of obstacles) {
      if (!overlaps({ x, y, width, height }, o)) continue;
      changed = true;
      // Trim the side facing the obstacle, keeping the anchor inside the box.
      const room = {
        right: o.x - gap - x,                          // obstacle to the right of the anchor
        down: o.y - gap - y,                           // obstacle below
        left: x + width - (o.x + o.width + gap),       // obstacle to the left
        up: y + height - (o.y + o.height + gap),       // obstacle above
      };
      if (o.x >= anchor.x && room.right >= min.width) width = room.right;
      else if (o.y >= anchor.y && room.down >= min.height) height = room.down;
      else if (o.x + o.width <= anchor.x && room.left >= min.width) {
        x = o.x + o.width + gap;
        width = room.left;
      } else if (o.y + o.height <= anchor.y && room.up >= min.height) {
        y = o.y + o.height + gap;
        height = room.up;
      } else return null;
    }
    if (!changed) return { x, y, width, height };
  }
  return obstacles.some((o) => overlaps({ x, y, width, height }, o)) ? null : { x, y, width, height };
}
