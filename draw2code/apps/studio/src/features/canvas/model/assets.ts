/**
 * Third-party icons stored in a book. Pure checks and book operations; the
 * browser side (reading files, sanitizing SVG, downscaling) is icons/importIcon.ts.
 */
import { nowIso } from './ids';
import type { CellRecord, ImageAsset, PictureBook } from './types';

/** Data URLs the canvas accepts: raster images and SVG, base64 encoded. */
const DATA_URL = /^data:image\/(png|jpeg|webp|gif|svg\+xml);base64,[A-Za-z0-9+/]+=*$/;

/** Largest stored picture (after downscaling rasters). Keeps autosave within browser limits. */
export const MAX_ASSET_BYTES = 300 * 1024;
export const MAX_ASSETS = 200;
export const MAX_ASSET_NAME = 80;

export function isImageDataUrl(data: unknown): data is string {
  return typeof data === 'string' && data.length <= MAX_ASSET_BYTES * 1.4 && DATA_URL.test(data);
}

export function assetMime(data: string): string {
  return data.slice(5, data.indexOf(';'));
}

/** A readable name from a file name or URL: no extension, separators as spaces. */
export function assetName(source: string): string {
  const last = source.split(/[?#]/)[0].split(/[\\/]/).filter(Boolean).pop() ?? '';
  let base = last;
  try {
    base = decodeURIComponent(last);
  } catch {
    // keep it as it is
  }
  const name = base.replace(/\.[a-z0-9]{2,5}$/i, '').replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim();
  return (name || 'Icon').slice(0, MAX_ASSET_NAME);
}

/** Validates the assets of an imported book; anything malformed is dropped. */
export function parseAssets(raw: unknown): Record<string, ImageAsset> | undefined {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return undefined;
  const out: Record<string, ImageAsset> = {};
  for (const [id, a] of Object.entries(raw as Record<string, unknown>).slice(0, MAX_ASSETS)) {
    if (typeof a !== 'object' || a === null) continue;
    const r = a as Record<string, unknown>;
    if (!id || r.id !== id || !isImageDataUrl(r.data)) continue;
    out[id] = {
      id,
      name: typeof r.name === 'string' ? r.name.slice(0, MAX_ASSET_NAME) : 'Icon',
      data: r.data,
      ...(typeof r.source === 'string' ? { source: r.source.slice(0, 500) } : {}),
      addedAt: typeof r.addedAt === 'string' ? r.addedAt : nowIso(),
    };
  }
  return Object.keys(out).length ? out : undefined;
}

/** Adds an asset, or returns the existing one with the same picture. */
export function addAsset(book: PictureBook, asset: ImageAsset): { book: PictureBook; asset: ImageAsset } {
  const existing = Object.values(book.assets ?? {}).find((a) => a.data === asset.data);
  if (existing) return { book, asset: existing };
  if (Object.keys(book.assets ?? {}).length >= MAX_ASSETS) {
    throw new Error(`A series can hold up to ${MAX_ASSETS} of your own icons.`);
  }
  return { book: { ...book, assets: { ...book.assets, [asset.id]: asset }, updatedAt: nowIso() }, asset };
}

/** Plates (by index) that use an asset. */
export function assetUsage(book: PictureBook, assetId: string, extra: CellRecord[] = []): number[] {
  const uses = (cells: CellRecord[]) => cells.some((c) => c.kind === 'image' && c.assetId === assetId);
  const out = book.pages.flatMap((p, i) => (uses(p.cells) ? [i] : []));
  if (extra.length && uses(extra)) {
    const active = book.pages.findIndex((p) => p.id === book.activePageId);
    if (!out.includes(active)) out.push(active);
  }
  return out.sort((a, b) => a - b);
}

export function removeAsset(book: PictureBook, assetId: string): PictureBook {
  if (!book.assets?.[assetId]) return book;
  const { [assetId]: _gone, ...rest } = book.assets;
  return { ...book, assets: Object.keys(rest).length ? rest : undefined, updatedAt: nowIso() };
}

export function renameAsset(book: PictureBook, assetId: string, name: string): PictureBook {
  const a = book.assets?.[assetId];
  if (!a) return book;
  const clean = name.trim().slice(0, MAX_ASSET_NAME) || a.name;
  return { ...book, assets: { ...book.assets, [assetId]: { ...a, name: clean } }, updatedAt: nowIso() };
}
