import { describe, expect, it } from 'vitest';
import { createBook, updatePage } from '../../src/features/canvas/model/book';
import { BookFormatError, localBookStore, parseBook, serializeBook } from '../../src/features/canvas/model/storage';

const memoryStorage = (): Storage => {
  const m = new Map<string, string>();
  return {
    get length() { return m.size; },
    clear: () => m.clear(),
    getItem: (k) => m.get(k) ?? null,
    key: (i) => [...m.keys()][i] ?? null,
    removeItem: (k) => void m.delete(k),
    setItem: (k, v) => void m.set(k, v),
  };
};

describe('book storage', () => {
  it('round-trips a book through JSON', () => {
    let b = createBook('Landing zone');
    b = updatePage(b, b.activePageId, {
      caption: 'Day one',
      cells: [
        { id: 's1', kind: 'stroke', label: '', style: { strokeColor: '#000' }, bounds: { x: 1, y: 2, width: 3, height: 4 }, points: [[0, 0], [1, 1]] },
        { id: 'e1', kind: 'edge', label: 'https', style: {}, source: 'a', target: 'b', properties: { port: '443' } },
      ],
    });
    expect(parseBook(serializeBook(b))).toEqual(b);
  });

  it('rejects files that are not picture books', () => {
    expect(() => parseBook('{"hello":1}')).toThrow(BookFormatError);
    expect(() => parseBook('not json')).toThrow(BookFormatError);
  });

  it('rejects malformed cells and duplicate ids', () => {
    const b = createBook();
    const bad = (cells: unknown[]) => JSON.stringify({ ...b, pages: [{ ...b.pages[0], cells }] });
    expect(() => parseBook(bad([{ id: 'x', kind: 'icon', bounds: { x: 0, y: 0, width: 1, height: 1 } }]))).toThrow(/provider/);
    expect(() => parseBook(bad([{ id: 'x', kind: 'text' }]))).toThrow(/bounds/);
    expect(() => parseBook(bad([{ id: 'x', kind: 'nope' }]))).toThrow(/kind/);
    const t = { id: 'x', kind: 'text', bounds: { x: 0, y: 0, width: 1, height: 1 } };
    expect(() => parseBook(bad([t, t]))).toThrow(/duplicate/);
  });

  it('drops unknown fields such as rendered previews', () => {
    const b = createBook();
    const json = JSON.stringify({ ...b, pages: [{ ...b.pages[0], thumbnail: '<svg onload="x()"/>' }] });
    expect('thumbnail' in parseBook(json).pages[0]).toBe(false);
  });

  it('falls back to a new book when saved data is corrupt', () => {
    const storage = memoryStorage();
    storage.setItem('draw2code.canvas.book.v1', '{broken');
    expect(localBookStore(storage).load().pages).toHaveLength(1);
  });

  it('saves and loads through a Storage', () => {
    const storage = memoryStorage();
    const store = localBookStore(storage);
    const b = createBook('Series');
    store.save(b);
    expect(store.load()).toEqual(b);
  });
});
