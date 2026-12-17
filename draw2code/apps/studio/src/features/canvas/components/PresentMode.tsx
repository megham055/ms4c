import { useEffect, useState } from 'react';
import type { PictureBook } from '../model/types';
import { Glyph } from './Glyph';
import { SvgPreview } from './SvgPreview';

interface PresentModeProps {
  book: PictureBook;
  slides: Record<string, string | undefined>;
  startIndex: number;
  onClose(index: number): void;
}

/** Full-screen walk through the series, one plate at a time. */
export function PresentMode({ book, slides, startIndex, onClose }: PresentModeProps) {
  const [index, setIndex] = useState(startIndex);
  const page = book.pages[index];
  const last = book.pages.length - 1;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      e.stopPropagation();
      if (['ArrowRight', 'PageDown', ' ', 'Enter'].includes(e.key)) setIndex((i) => Math.min(last, i + 1));
      else if (['ArrowLeft', 'PageUp', 'Backspace'].includes(e.key)) setIndex((i) => Math.max(0, i - 1));
      else if (e.key === 'Home') setIndex(0);
      else if (e.key === 'End') setIndex(last);
      else if (e.key === 'Escape') onClose(index);
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [index, last, onClose]);

  return (
    <div className="present" role="dialog" aria-label={`${book.title}, presentation`}>
      <header>
        <span className="present-book">{book.title}</span>
        <span className="present-count">{index + 1} / {book.pages.length}</span>
        <button className="tool" onClick={() => onClose(index)} title="Close (Esc)"><Glyph name="close" /></button>
      </header>
      <div className="present-stage" key={page.id}>
        <SvgPreview svg={slides[page.id]} className="present-slide" />
        {!slides[page.id] && <p className="present-empty">This plate is empty.</p>}
      </div>
      <footer>
        <button className="tool" disabled={index === 0} onClick={() => setIndex(index - 1)}><Glyph name="left" /></button>
        <div className="present-caption">
          <h2>{page.title}</h2>
          {page.caption && <p>{page.caption}</p>}
        </div>
        <button className="tool" disabled={index === last} onClick={() => setIndex(index + 1)}><Glyph name="right" /></button>
      </footer>
      <div className="present-dots">
        {book.pages.map((p, i) => (
          <button key={p.id} className={i === index ? 'active' : ''} onClick={() => setIndex(i)} aria-label={`Plate ${i + 1}`} />
        ))}
      </div>
    </div>
  );
}
