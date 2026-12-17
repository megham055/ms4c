// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { arrowPolygon, orient } from '../../src/features/canvas/graph/BlockArrowShape';
import { sanitizeSvg } from '../../src/features/canvas/icons/importIcon';
import { addAsset, assetName, assetUsage, parseAssets, removeAsset } from '../../src/features/canvas/model/assets';
import { createBook } from '../../src/features/canvas/model/book';
import { parseBook, serializeBook } from '../../src/features/canvas/model/storage';
import type { ImageAsset } from '../../src/features/canvas/model/types';
import { isShapeId, searchShapes, SHAPES } from '../../src/features/canvas/shapes';

const PNG = 'data:image/png;base64,iVBORw0KGgo=';
const asset = (id: string, data = PNG): ImageAsset => ({ id, name: 'Logo', data, addedAt: '2026-12-15T00:00:00Z' });

describe('your own icons', () => {
  it('names an icon from its file name or URL', () => {
    expect(assetName('kubernetes-logo.svg')).toBe('kubernetes logo');
    expect(assetName('https://cdn.example.com/icons/Grafana_Logo.png?v=2')).toBe('Grafana Logo');
    expect(assetName('')).toBe('Icon');
  });

  it('keeps only well-formed image data URLs from imported books', () => {
    const parsed = parseAssets({
      a1: asset('a1'),
      a2: { ...asset('a2'), data: 'data:text/html;base64,PHNjcmlwdD4=' },
      a3: { ...asset('x3') },
      a4: { ...asset('a4'), data: 'javascript:alert(1)' },
    });
    expect(Object.keys(parsed ?? {})).toEqual(['a1']);
    expect(parseAssets('nope')).toBeUndefined();
  });

  it('adds each picture once and refuses to lose one still in use', () => {
    let book = createBook();
    book = addAsset(book, asset('a1')).book;
    const again = addAsset(book, asset('a2'));
    expect(again.asset.id).toBe('a1');
    expect(Object.keys(again.book.assets!)).toEqual(['a1']);
    book.pages[0].cells.push({ id: 'i1', kind: 'image', assetId: 'a1', label: 'Logo', style: {},
      bounds: { x: 0, y: 0, width: 56, height: 56 } });
    expect(assetUsage(book, 'a1')).toEqual([0]);
    expect(removeAsset(book, 'a1').assets).toBeUndefined();
  });

  it('round-trips assets, shapes and images through a saved file', () => {
    const book = addAsset(createBook(), asset('a1')).book;
    book.pages[0].cells.push(
      { id: 'n1', kind: 'shape', shape: 'diamond', label: 'Deploy?', style: {}, bounds: { x: 0, y: 0, width: 90, height: 80 } },
      { id: 'i1', kind: 'image', assetId: 'a1', label: 'Logo', style: {}, bounds: { x: 100, y: 0, width: 56, height: 56 } },
    );
    const back = parseBook(serializeBook(book));
    expect(back.assets?.a1.data).toBe(PNG);
    expect(back.pages[0].cells.map((c) => c.kind)).toEqual(['shape', 'image']);
  });

  it('strips scripts, handlers and outside links from SVG', () => {
    const out = sanitizeSvg('<svg xmlns="http://www.w3.org/2000/svg" width="10" height="20" onload="x()">' +
      '<script>x()</script><foreignObject><div/></foreignObject><a href="javascript:x()"><rect width="5" height="5"/></a>' +
      '<image href="https://example.com/a.png"/><use href="#r"/><set attributeName="href" to="javascript:x()"/></svg>');
    expect(out).not.toMatch(/script|onload|foreignObject|javascript|example\.com|<set/i);
    expect(out).toContain('<rect');
    expect(out).toContain('href="#r"');
    expect(out).toContain('viewBox="0 0 10 20"');
    expect(() => sanitizeSvg('<html></html>')).toThrow();
  });
});

describe('generic shapes', () => {
  it('lists the well-known shapes and finds them by name or purpose', () => {
    expect(SHAPES.map((s) => s.id)).toEqual(expect.arrayContaining(['square', 'circle', 'triangle', 'diamond', 'cloud', 'arrow-right']));
    expect(searchShapes('database').map((s) => s.id)).toEqual(['cylinder']);
    expect(isShapeId('diamond')).toBe(true);
    expect(isShapeId('star')).toBe(false);
  });

  it('points block arrows the right way', () => {
    const tip = (dir: 'east' | 'west' | 'north' | 'south') => orient([1, 0.5], dir);
    expect(tip('east')).toEqual([1, 0.5]);
    expect(tip('west')).toEqual([0, 0.5]);
    expect(tip('north')).toEqual([0.5, 0]);
    expect(tip('south')).toEqual([0.5, 1]);
    expect(arrowPolygon(true)).toHaveLength(10);
  });
});
