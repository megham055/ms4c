import { describe, expect, it } from 'vitest';
import {
  activePage, addPage, createBook, duplicatePage, movePage, removePage, selectPage, updatePage,
} from '../../src/features/canvas/model/book';
import type { CellRecord } from '../../src/features/canvas/model/types';

const icon: CellRecord = {
  id: 'r1', kind: 'icon', label: 'EC2', style: {}, provider: 'aws', iconId: 'compute/amazon-ec2',
  bounds: { x: 0, y: 0, width: 56, height: 56 },
};

describe('picture book', () => {
  it('starts with one active plate', () => {
    const b = createBook();
    expect(b.pages).toHaveLength(1);
    expect(activePage(b).title).toBe('Plate 1');
  });

  it('adds a plate after the active one and activates it', () => {
    let b = addPage(createBook());
    b = selectPage(b, b.pages[0].id);
    b = addPage(b);
    expect(b.pages.map((p) => p.title)).toEqual(['Plate 1', 'Plate 3', 'Plate 2']);
    expect(activePage(b).title).toBe('Plate 3');
  });

  it('duplicates a plate as the next in the series without sharing cells', () => {
    let b = createBook();
    b = updatePage(b, b.activePageId, { cells: [icon] });
    const first = b.pages[0];
    b = duplicatePage(b);
    expect(b.pages).toHaveLength(2);
    expect(activePage(b).title).toBe('Plate 2');
    expect(activePage(b).cells).toEqual([icon]);
    expect(activePage(b).cells).not.toBe(first.cells);
    b = updatePage(b, b.activePageId, { cells: [] });
    expect(b.pages[0].cells).toEqual([icon]);
  });

  it('never removes the last plate', () => {
    const b = createBook();
    expect(removePage(b, b.activePageId)).toBe(b);
  });

  it('removing the active plate activates its neighbour', () => {
    let b = addPage(addPage(createBook()));
    const [p1, p2, p3] = b.pages;
    b = selectPage(b, p2.id);
    b = removePage(b, p2.id);
    expect(b.pages.map((p) => p.id)).toEqual([p1.id, p3.id]);
    expect(b.activePageId).toBe(p1.id);
  });

  it('moves plates with clamping', () => {
    let b = addPage(addPage(createBook()));
    const ids = b.pages.map((p) => p.id);
    b = movePage(b, ids[0], 99);
    expect(b.pages.map((p) => p.id)).toEqual([ids[1], ids[2], ids[0]]);
  });

  it('does not mutate its input', () => {
    const b = createBook();
    const snapshot = JSON.stringify(b);
    addPage(b);
    duplicatePage(b);
    updatePage(b, b.activePageId, { title: 'x' });
    expect(JSON.stringify(b)).toBe(snapshot);
  });
});
