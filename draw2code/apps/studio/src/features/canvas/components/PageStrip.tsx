import { useState } from 'react';
import type { Page } from '../model/types';
import { Glyph } from './Glyph';
import { SvgPreview } from './SvgPreview';

interface PageStripProps {
  pages: Page[];
  activeId: string;
  thumbnails: Record<string, string | undefined>;
  onSelect(id: string): void;
  onAdd(): void;
  onNextPlate(): void;
  onRemove(id: string): void;
  onMove(id: string, toIndex: number): void;
  onRename(id: string, title: string): void;
  onPresent(): void;
}

/** The picture book: a film strip of plates that form one series. */
export function PageStrip(p: PageStripProps) {
  const [dragId, setDragId] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const activeIndex = p.pages.findIndex((pg) => pg.id === p.activeId);

  return (
    <nav className="page-strip" aria-label="Picture book pages">
      <div className="strip-actions">
        <button onClick={p.onNextPlate} title="Copy this plate into the next one, to evolve the picture">
          <Glyph name="copy" size={16} /> Next plate
        </button>
        <button onClick={p.onAdd} title="Add a blank plate"><Glyph name="plus" size={16} /> Blank</button>
        <button onClick={p.onPresent} title="Present the series (F5)"><Glyph name="play" size={16} /> Present</button>
      </div>
      <ol className="strip">
        {p.pages.map((page, i) => (
          <li key={page.id}
            className={`plate ${page.id === p.activeId ? 'active' : ''} ${dragId === page.id ? 'dragging' : ''}`}
            draggable={editing !== page.id}
            onDragStart={(e) => { setDragId(page.id); e.dataTransfer.effectAllowed = 'move'; }}
            onDragEnd={() => setDragId(null)}
            onDragOver={(e) => dragId && e.preventDefault()}
            onDrop={(e) => { e.preventDefault(); if (dragId) p.onMove(dragId, i); setDragId(null); }}>
            <button className="plate-thumb" onClick={() => p.onSelect(page.id)} aria-current={page.id === p.activeId}
              title={page.caption || page.title}>
              <SvgPreview svg={p.thumbnails[page.id]} />
              <span className="plate-number">{i + 1}</span>
            </button>
            {editing === page.id ? (
              <input className="plate-title-input" autoFocus defaultValue={page.title}
                onBlur={(e) => { p.onRename(page.id, e.target.value || page.title); setEditing(null); }}
                onKeyDown={(e) => {
                  e.stopPropagation();
                  if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
                  if (e.key === 'Escape') setEditing(null);
                }} />
            ) : (
              <span className="plate-title" onDoubleClick={() => setEditing(page.id)} title="Double-click to rename">
                {page.title}
              </span>
            )}
          </li>
        ))}
      </ol>
      <div className="strip-actions end">
        <button title="Move plate left" disabled={activeIndex <= 0} onClick={() => p.onMove(p.activeId, activeIndex - 1)}>
          <Glyph name="left" size={16} />
        </button>
        <button title="Move plate right" disabled={activeIndex >= p.pages.length - 1}
          onClick={() => p.onMove(p.activeId, activeIndex + 1)}>
          <Glyph name="right" size={16} />
        </button>
        <button className="danger" title="Delete plate" disabled={p.pages.length <= 1}
          onClick={() => { if (confirm('Delete this plate?')) p.onRemove(p.activeId); }}>
          <Glyph name="trash" size={16} />
        </button>
      </div>
    </nav>
  );
}
