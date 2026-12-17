/**
 * Pointer-driven drag from the palette to the canvas. Uses pointer events
 * rather than HTML5 drag and drop so it behaves the same in every browser,
 * with a mouse, pen or touch, and so the canvas can show live feedback
 * (target container in green, blocking boundary in red) before the drop.
 */
import type { CanvasController, PaletteItem } from '../controller/CanvasController';

const THRESHOLD = 5;

export interface PaletteDragOptions {
  item: PaletteItem;
  label: string;
  image?: string;
  controller: CanvasController | null;
  canvas: HTMLElement | null;
  onDrop(item: PaletteItem, clientX: number, clientY: number): void;
}

/** Set while a drag is happening so the click that ends it does not also add the item. */
let suppressNextClick = false;

export function consumeDragClick(): boolean {
  const s = suppressNextClick;
  suppressNextClick = false;
  return s;
}

export function beginPaletteDrag(e: React.PointerEvent, opts: PaletteDragOptions): void {
  if (e.button !== 0 || !opts.controller || !opts.canvas) return;
  if (e.pointerType === 'mouse') e.preventDefault(); // no text selection while dragging
  const { controller, canvas } = opts;
  const startX = e.clientX;
  const startY = e.clientY;
  const pointerId = e.pointerId;
  let ghost: HTMLDivElement | null = null;

  const overCanvas = (x: number, y: number) => {
    const r = canvas.getBoundingClientRect();
    if (x < r.left || x > r.right || y < r.top || y > r.bottom) return false;
    const hit = document.elementFromPoint(x, y);
    return Boolean(hit && canvas.contains(hit));
  };

  const start = () => {
    ghost = document.createElement('div');
    ghost.className = 'drag-ghost';
    if (opts.image) {
      const img = document.createElement('img');
      img.src = opts.image;
      img.alt = '';
      ghost.appendChild(img);
    }
    const span = document.createElement('span');
    span.textContent = opts.label;
    ghost.appendChild(span);
    document.body.appendChild(ghost);
    document.body.classList.add('palette-dragging');
  };

  const move = (ev: PointerEvent) => {
    if (ev.pointerId !== pointerId) return;
    if (!ghost) {
      const dx = ev.clientX - startX;
      const dy = ev.clientY - startY;
      if (Math.hypot(dx, dy) < THRESHOLD) return;
      // On touch, a mostly vertical swipe scrolls the palette instead.
      if (ev.pointerType === 'touch' && Math.abs(dy) > Math.abs(dx)) return cleanup();
      start();
    }
    ghost!.style.transform = `translate(${ev.clientX + 12}px, ${ev.clientY + 12}px)`;
    if (overCanvas(ev.clientX, ev.clientY)) {
      const ok = controller.previewDrop(opts.item, ev.clientX, ev.clientY);
      ghost!.dataset.state = ok ? 'ok' : 'blocked';
    } else {
      controller.endPreview();
      ghost!.dataset.state = 'idle';
    }
  };

  const up = (ev: PointerEvent) => {
    if (ev.pointerId !== pointerId) return;
    const dragged = Boolean(ghost);
    const dropped = dragged && overCanvas(ev.clientX, ev.clientY);
    cleanup();
    if (dragged) {
      // Swallow the click this pointerup may produce, but only that one.
      suppressNextClick = true;
      window.setTimeout(() => (suppressNextClick = false), 0);
    }
    if (dropped) opts.onDrop(opts.item, ev.clientX, ev.clientY);
  };

  const key = (ev: KeyboardEvent) => {
    if (ev.key === 'Escape') cleanup();
  };

  function cleanup() {
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerup', up);
    window.removeEventListener('pointercancel', cleanup);
    window.removeEventListener('keydown', key, true);
    controller.endPreview();
    ghost?.remove();
    ghost = null;
    document.body.classList.remove('palette-dragging');
  }

  window.addEventListener('pointermove', move);
  window.addEventListener('pointerup', up);
  window.addEventListener('pointercancel', cleanup);
  window.addEventListener('keydown', key, true);
}
