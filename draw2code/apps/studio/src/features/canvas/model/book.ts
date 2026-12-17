/**
 * Pure operations on a PictureBook. Every function returns a new book and
 * never mutates its input, so React state and undo of page operations stay simple.
 */
import { newId, nowIso } from './ids';
import type { CellRecord, Page, PictureBook, Viewport } from './types';

export function createPage(title: string, cells: CellRecord[] = []): Page {
  return { id: newId('p'), title, caption: '', cells, updatedAt: nowIso() };
}

export function createBook(title = 'Untitled series'): PictureBook {
  const first = createPage('Plate 1');
  return {
    format: 'draw2code.picture-book',
    version: 1,
    id: newId('b'),
    title,
    pages: [first],
    activePageId: first.id,
    updatedAt: nowIso(),
  };
}

const touch = (book: PictureBook, pages: Page[], activePageId = book.activePageId): PictureBook => ({
  ...book,
  pages,
  activePageId,
  updatedAt: nowIso(),
});

export function activePage(book: PictureBook): Page {
  return book.pages.find((p) => p.id === book.activePageId) ?? book.pages[0];
}

export function pageIndex(book: PictureBook, pageId: string): number {
  return book.pages.findIndex((p) => p.id === pageId);
}

function nextPlateTitle(book: PictureBook): string {
  return `Plate ${book.pages.length + 1}`;
}

/** Adds an empty page after the active page and makes it active. */
export function addPage(book: PictureBook, title = nextPlateTitle(book)): PictureBook {
  const page = createPage(title);
  const at = pageIndex(book, book.activePageId) + 1;
  const pages = [...book.pages.slice(0, at), page, ...book.pages.slice(at)];
  return touch(book, pages, page.id);
}

/**
 * Copies a page into the next slot: the "series" move, where each plate
 * evolves the previous one. Cell ids are kept, so a cell can be followed across plates.
 */
export function duplicatePage(book: PictureBook, pageId = book.activePageId): PictureBook {
  const at = pageIndex(book, pageId);
  if (at < 0) return book;
  const src = book.pages[at];
  const copy: Page = {
    ...structuredClone(src),
    id: newId('p'),
    title: /^Plate \d+$/.test(src.title) ? nextPlateTitle(book) : `${src.title} (next)`,
    updatedAt: nowIso(),
  };
  const pages = [...book.pages.slice(0, at + 1), copy, ...book.pages.slice(at + 1)];
  return touch(book, pages, copy.id);
}

/** Removes a page; the last remaining page cannot be removed. */
export function removePage(book: PictureBook, pageId: string): PictureBook {
  if (book.pages.length <= 1) return book;
  const at = pageIndex(book, pageId);
  if (at < 0) return book;
  const pages = book.pages.filter((p) => p.id !== pageId);
  const active = book.activePageId === pageId ? pages[Math.max(0, at - 1)].id : book.activePageId;
  return touch(book, pages, active);
}

/** Moves a page to a new index (clamped). */
export function movePage(book: PictureBook, pageId: string, toIndex: number): PictureBook {
  const from = pageIndex(book, pageId);
  if (from < 0) return book;
  const to = Math.max(0, Math.min(book.pages.length - 1, toIndex));
  if (from === to) return book;
  const pages = [...book.pages];
  const [page] = pages.splice(from, 1);
  pages.splice(to, 0, page);
  return touch(book, pages);
}

export function selectPage(book: PictureBook, pageId: string): PictureBook {
  return pageIndex(book, pageId) < 0 || book.activePageId === pageId ? book : { ...book, activePageId: pageId };
}

export function updatePage(
  book: PictureBook,
  pageId: string,
  patch: Partial<Pick<Page, 'title' | 'caption' | 'cells'>> & { viewport?: Viewport },
): PictureBook {
  const at = pageIndex(book, pageId);
  if (at < 0) return book;
  const pages = [...book.pages];
  pages[at] = { ...pages[at], ...patch, updatedAt: nowIso() };
  return touch(book, pages);
}

export function renameBook(book: PictureBook, title: string): PictureBook {
  return { ...book, title, updatedAt: nowIso() };
}
