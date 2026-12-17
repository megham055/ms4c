/**
 * Persistence for picture books: browser autosave plus JSON import/export.
 * Parsing is defensive because imported files come from outside the app.
 */
import { createBook } from './book';
import { parseAssets } from './assets';
import { parseProperties } from './properties';
import type { CellKind, CellRecord, Page, PictureBook } from './types';

export const STORAGE_KEY = 'draw2code.canvas.book.v1';

const CELL_KINDS: ReadonlySet<CellKind> = new Set(['icon', 'group', 'text', 'stroke', 'edge', 'shape', 'image']);

export class BookFormatError extends Error {}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isStr = (v: unknown): v is string => typeof v === 'string';
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

function parseCell(raw: unknown, where: string): CellRecord {
  if (!isObj(raw)) throw new BookFormatError(`${where}: cell is not an object`);
  if (!isStr(raw.id) || !CELL_KINDS.has(raw.kind as CellKind)) {
    throw new BookFormatError(`${where}: cell needs an id and a known kind`);
  }
  const style = isObj(raw.style) ? raw.style : {};
  const label = isStr(raw.label) ? raw.label : '';
  if (raw.kind !== 'edge') {
    const b = raw.bounds;
    if (!isObj(b) || ![b.x, b.y, b.width, b.height].every(isNum)) {
      throw new BookFormatError(`${where}: cell ${raw.id} has invalid bounds`);
    }
  }
  if (raw.kind === 'stroke') {
    if (!Array.isArray(raw.points) || !raw.points.every((p) => Array.isArray(p) && p.length === 2 && p.every(isNum))) {
      throw new BookFormatError(`${where}: stroke ${raw.id} has invalid points`);
    }
  }
  if (raw.kind === 'icon' && (!isStr(raw.provider) || !isStr(raw.iconId))) {
    throw new BookFormatError(`${where}: icon ${raw.id} needs provider and iconId`);
  }
  if (raw.kind === 'shape' && !isStr(raw.shape)) throw new BookFormatError(`${where}: shape ${raw.id} needs a shape name`);
  if (raw.kind === 'image' && !isStr(raw.assetId)) throw new BookFormatError(`${where}: image ${raw.id} needs an assetId`);
  if (raw.kind === 'edge') {
    const pt = (p: unknown) => Array.isArray(p) && p.length === 2 && p.every(isNum);
    for (const k of ['sourcePoint', 'targetPoint'] as const) if (raw[k] !== undefined && !pt(raw[k])) delete raw[k];
    if (raw.arrow !== undefined && raw.arrow !== 'single' && raw.arrow !== 'double') delete raw.arrow;
  }
  const properties = parseProperties(raw.properties);
  const cell = { ...(raw as object), style, label } as CellRecord;
  if (properties) cell.properties = properties;
  else delete cell.properties;
  return cell;
}

function parsePage(raw: unknown, i: number): Page {
  if (!isObj(raw) || !isStr(raw.id) || !Array.isArray(raw.cells)) {
    throw new BookFormatError(`page ${i + 1}: needs an id and a cells array`);
  }
  const ids = new Set<string>();
  const cells = raw.cells.map((c, j) => {
    const cell = parseCell(c, `page ${i + 1}, cell ${j + 1}`);
    if (ids.has(cell.id)) throw new BookFormatError(`page ${i + 1}: duplicate cell id ${cell.id}`);
    ids.add(cell.id);
    return cell;
  });
  return {
    id: raw.id,
    title: isStr(raw.title) ? raw.title : `Plate ${i + 1}`,
    caption: isStr(raw.caption) ? raw.caption : '',
    cells,
    viewport: isObj(raw.viewport) ? (raw.viewport as unknown as Page['viewport']) : undefined,
    updatedAt: isStr(raw.updatedAt) ? raw.updatedAt : new Date().toISOString(),
  };
}

export function parseBook(json: string): PictureBook {
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch {
    throw new BookFormatError('file is not valid JSON');
  }
  if (!isObj(raw) || raw.format !== 'draw2code.picture-book') {
    throw new BookFormatError('not a Draw2Code picture book (format field missing)');
  }
  if (raw.version !== 1) throw new BookFormatError(`unsupported version ${String(raw.version)}`);
  if (!Array.isArray(raw.pages) || raw.pages.length === 0) throw new BookFormatError('book has no pages');
  const pages = raw.pages.map(parsePage);
  const assets = parseAssets(raw.assets);
  const activePageId = pages.some((p) => p.id === raw.activePageId) ? (raw.activePageId as string) : pages[0].id;
  return {
    format: 'draw2code.picture-book',
    version: 1,
    id: isStr(raw.id) ? raw.id : 'imported',
    title: isStr(raw.title) ? raw.title : 'Imported series',
    pages,
    activePageId,
    updatedAt: isStr(raw.updatedAt) ? raw.updatedAt : new Date().toISOString(),
    ...(assets ? { assets } : {}),
  };
}

/**
 * Serializes a book. Rendered previews are never stored or imported: they are
 * rebuilt from the cells, so an imported file cannot carry markup into the page.
 */
export function serializeBook(book: PictureBook): string {
  return JSON.stringify(book, null, 2);
}

export interface BookStore {
  load(): PictureBook;
  save(book: PictureBook): void;
}

export function localBookStore(storage: Storage = window.localStorage): BookStore {
  return {
    load() {
      const json = storage.getItem(STORAGE_KEY);
      if (!json) return createBook();
      try {
        return parseBook(json);
      } catch (err) {
        console.warn('Saved book could not be read, starting a new one', err);
        return createBook();
      }
    },
    save(book) {
      try {
        storage.setItem(STORAGE_KEY, serializeBook(book));
      } catch (err) {
        console.warn('Autosave failed (storage full?). Export the book to keep your work.', err);
        throw err;
      }
    },
  };
}

export function downloadText(filename: string, text: string, type = 'application/json'): void {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function fileSlug(text: string): string {
  return text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'diagram';
}
