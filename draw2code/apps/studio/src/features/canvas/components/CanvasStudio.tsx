import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { CanvasController, CellInfo, SelectionInfo, Tool } from '../controller/CanvasController';
import { renderRecords } from '../graph/exporters';
import type { PenOptions } from '../graph/styles';
import { type IconCatalog, loadCatalog } from '../icons/catalog';
import {
  activePage,
  addPage,
  duplicatePage,
  movePage,
  pageIndex,
  removePage,
  renameBook,
  selectPage,
  updatePage,
} from '../model/book';
import { type BookStore, BookFormatError, downloadText, fileSlug, localBookStore, parseBook, serializeBook } from '../model/storage';
import { addAsset, assetUsage, removeAsset } from '../model/assets';
import type { ImageAsset, PictureBook, ProviderId } from '../model/types';
import { IconImportError, iconFromBlob, iconFromUrl } from '../icons/importIcon';
import { ContextMenu, type MenuItem } from './ContextMenu';
import { GraphCanvas } from './GraphCanvas';
import { PropertiesDialog } from './PropertiesDialog';
import { beginPaletteDrag } from './paletteDrag';
import { Glyph } from './Glyph';
import { Inspector } from './Inspector';
import { PageStrip } from './PageStrip';
import { Palette } from './Palette';
import { PresentMode } from './PresentMode';
import { Toolbar } from './Toolbar';

const SAVE_DELAY = 400;

type Thumbs = Record<string, string | undefined>;

export function CanvasStudio({ store = localBookStore() }: { store?: BookStore }) {
  const [catalog, setCatalog] = useState<IconCatalog | null>(null);
  const [book, setBook] = useState<PictureBook>(() => store.load());
  const [ctrl, setCtrl] = useState<CanvasController | null>(null);
  const [tool, setTool] = useState<Tool>('select');
  const [zoom, setZoom] = useState(1);
  const [history, setHistory] = useState({ canUndo: false, canRedo: false });
  const [selection, setSelection] = useState<SelectionInfo>({ count: 0, sameParent: false });
  const [pens, setPens] = useState<{ pen: PenOptions; highlighter: PenOptions } | null>(null);
  const [thumbs, setThumbs] = useState<Thumbs>({});
  const [menu, setMenu] = useState<{ cellId: string | null; x: number; y: number } | null>(null);
  const [editingProps, setEditingProps] = useState<CellInfo | null>(null);
  const [presenting, setPresenting] = useState<{ start: number; slides: Thumbs } | null>(null);
  const [status, setStatus] = useState('');
  const [notice, setNotice] = useState('');

  const bookRef = useRef(book);
  bookRef.current = book;
  const loadedPageRef = useRef<string | null>(null);
  const saveTimer = useRef<number | undefined>(undefined);
  const fileInput = useRef<HTMLInputElement>(null);
  const canvasHost = useRef<HTMLElement | null>(null);

  useEffect(() => {
    loadCatalog().then(setCatalog, (err) => {
      console.error(err);
      setStatus('Icons could not be loaded');
    });
  }, []);

  // ----------------------------------------------------------- persistence

  /** Copies the live canvas into the active page of the given book. */
  const flushInto = useCallback(
    (b: PictureBook): PictureBook => {
      if (!ctrl || loadedPageRef.current !== b.activePageId) return b;
      const id = b.activePageId;
      setThumbs((t) => ({ ...t, [id]: ctrl.thumbnail() }));
      return updatePage(b, id, { cells: ctrl.toRecords(), viewport: ctrl.getViewport() });
    },
    [ctrl],
  );

  const commit = useCallback((next: PictureBook) => {
    bookRef.current = next;
    setBook(next);
  }, []);

  useEffect(() => {
    window.clearTimeout(saveTimer.current);
    saveTimer.current = window.setTimeout(() => {
      try {
        store.save(book);
        setStatus(`Saved ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`);
      } catch {
        setStatus('Autosave failed: export the book to keep your work');
      }
    }, SAVE_DELAY);
  }, [book, store]);

  // ------------------------------------------------------ controller wiring

  useEffect(() => {
    if (!ctrl) return;
    setPens({ pen: ctrl.pen, highlighter: ctrl.highlighter });
    let changeTimer: number | undefined;
    const offs = [
      ctrl.on('tool', setTool),
      ctrl.on('zoom', setZoom),
      ctrl.on('history', setHistory),
      ctrl.on('notice', setNotice),
      ctrl.on('selection', setSelection),
      ctrl.on('contextmenu', (m) => setMenu({ cellId: m.cellId, x: m.clientX, y: m.clientY })),
      ctrl.on('change', () => {
        window.clearTimeout(changeTimer);
        changeTimer = window.setTimeout(() => commit(flushInto(bookRef.current)), SAVE_DELAY);
      }),
    ];
    return () => {
      window.clearTimeout(changeTimer);
      offs.forEach((off) => off());
    };
  }, [ctrl, commit, flushInto]);

  useEffect(() => {
    if (!notice) return;
    const t = window.setTimeout(() => setNotice(''), 5000);
    return () => window.clearTimeout(t);
  }, [notice]);

  // Dev-only handle for end-to-end tests and console debugging.
  useEffect(() => {
    if (!import.meta.env.DEV) return;
    (window as unknown as { __draw2code?: unknown }).__draw2code = { controller: ctrl, book: () => bookRef.current };
  }, [ctrl]);

  // Third-party icons first, so the page load below can resolve image cells.
  useEffect(() => ctrl?.setAssets(book.assets), [ctrl, book.assets]);

  // Load the active page whenever it changes (or once icons arrive, to resolve images).
  useEffect(() => {
    if (!ctrl || !catalog) return;
    if (loadedPageRef.current === book.activePageId) return;
    const page = activePage(book);
    ctrl.load(page.cells, page.viewport);
    loadedPageRef.current = page.id;
    setZoom(ctrl.scale);
    setThumbs((t) => ({ ...t, [page.id]: ctrl.thumbnail() }));
  }, [ctrl, catalog, book]);

  // Render previews for plates that are not on the canvas.
  useEffect(() => {
    if (!catalog) return;
    const missing = book.pages.filter((p) => !(p.id in thumbs) && p.id !== loadedPageRef.current);
    if (!missing.length) return;
    const handle = window.setTimeout(() => {
      const resolve = (p: string, id: string) => catalog.url(p as ProviderId, id);
      const asset = (id: string) => bookRef.current.assets?.[id]?.data;
      const next: Thumbs = {};
      for (const p of missing) next[p.id] = renderRecords(p.cells, resolve, asset)?.svg;
      setThumbs((t) => ({ ...t, ...next }));
    }, 50);
    return () => window.clearTimeout(handle);
  }, [book.pages, catalog, thumbs]);

  // ------------------------------------------------------------ page ops

  const pageOp = useCallback(
    (op: (b: PictureBook) => PictureBook) => commit(op(flushInto(bookRef.current))),
    [commit, flushInto],
  );

  const page = activePage(book);

  const onPresent = useCallback(() => {
    const flushed = flushInto(bookRef.current);
    commit(flushed);
    if (!catalog) return;
    const resolve = (p: string, id: string) => catalog.url(p as ProviderId, id);
    const asset = (id: string) => flushed.assets?.[id]?.data;
    const slides: Thumbs = {};
    for (const p of flushed.pages) slides[p.id] = renderRecords(p.cells, resolve, asset)?.svg;
    setPresenting({ start: pageIndex(flushed, flushed.activePageId), slides });
  }, [catalog, commit, flushInto]);

  // ------------------------------------------------------------ keyboard

  useEffect(() => {
    if (!ctrl) return;
    const isTyping = (t: EventTarget | null) =>
      t instanceof HTMLElement && (t.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName));
    const down = (e: KeyboardEvent) => {
      if (presenting || editingProps || menu || isTyping(e.target)) return;
      if (e.key === ' ' && !ctrl.graph.isEditing()) {
        e.preventDefault();
        ctrl.beginTemporaryPan();
        return;
      }
      if (e.key === 'Enter' && e.altKey) {
        const id = ctrl.getSelectionInfo().id;
        if (id) {
          e.preventDefault();
          setEditingProps(ctrl.getCellInfo(id));
        }
        return;
      }
      if (e.key === 'F5') {
        e.preventDefault();
        onPresent();
        return;
      }
      if (ctrl.handleKey(e)) e.preventDefault();
    };
    const up = (e: KeyboardEvent) => {
      if (e.key === ' ') ctrl.endTemporaryPan();
    };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
    };
  }, [ctrl, presenting, editingProps, menu, onPresent]);

  // ------------------------------------------------------ your own icons

  /** Reads images into the book's icon library; returns the ones added. */
  const importIcons = useCallback(async (files: File[]): Promise<ImageAsset[]> => {
    const added: ImageAsset[] = [];
    const failed: string[] = [];
    for (const file of files) {
      try {
        const res = addAsset(bookRef.current, await iconFromBlob(file, file.name));
        commit(res.book);
        ctrl?.setAssets(res.book.assets); // so callers can place it before React re-renders
        added.push(res.asset);
      } catch (err) {
        failed.push(`${file.name}: ${err instanceof IconImportError || err instanceof Error ? err.message : 'could not be read'}`);
      }
    }
    if (failed.length) setNotice(failed.join(' '));
    if (added.length) setStatus(added.length === 1 ? `Added “${added[0].name}” to your icons` : `Added ${added.length} icons`);
    return added;
  }, [commit, ctrl]);

  const importIconUrl = useCallback(async (url: string): Promise<boolean> => {
    try {
      const res = addAsset(bookRef.current, await iconFromUrl(url));
      commit(res.book);
      setStatus(`Added “${res.asset.name}” to your icons`);
      return true;
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'That image could not be added.');
      return false;
    }
  }, [commit]);

  const removeIcon = useCallback((assetId: string) => {
    const b = bookRef.current;
    const plates = assetUsage(b, assetId, ctrl?.toRecords() ?? []);
    if (plates.length) {
      const where = plates.map((i) => b.pages[i]?.title ?? `Plate ${i + 1}`).join(', ');
      setNotice(`“${b.assets?.[assetId]?.name}” is still used on ${where}. Delete it there first.`);
      return;
    }
    commit(removeAsset(b, assetId));
  }, [commit, ctrl]);

  /** Image files dropped on the canvas are added to the library and placed where dropped. */
  const onCanvasFileDrop = async (e: React.DragEvent) => {
    const files = Array.from(e.dataTransfer.files).filter((f) => f.type.startsWith('image/') || /\.svg$/i.test(f.name));
    if (!files.length || !ctrl) return;
    e.preventDefault();
    const { clientX, clientY } = e;
    const added = await importIcons(files);
    added.forEach((a, i) => ctrl.addImage(a.id, clientX + i * 70, clientY));
  };

  // Pasting an image (e.g. a copied icon) adds it and places it in view.
  useEffect(() => {
    if (!ctrl) return;
    const paste = (e: ClipboardEvent) => {
      const t = e.target;
      if (t instanceof HTMLElement && (t.isContentEditable || ['INPUT', 'TEXTAREA'].includes(t.tagName))) return;
      const files = Array.from(e.clipboardData?.files ?? []).filter((f) => f.type.startsWith('image/'));
      if (!files.length) return;
      e.preventDefault();
      void importIcons(files).then((added) => added.forEach((a) => ctrl.addImage(a.id)));
    };
    window.addEventListener('paste', paste);
    return () => window.removeEventListener('paste', paste);
  }, [ctrl, importIcons]);

  // ----------------------------------------------------------- import/export

  const exportBook = () => {
    const flushed = flushInto(bookRef.current);
    commit(flushed);
    downloadText(`${fileSlug(flushed.title)}.d2c.json`, serializeBook(flushed));
  };

  const importBook = async (file: File) => {
    try {
      const next = parseBook(await file.text());
      loadedPageRef.current = null;
      setThumbs({});
      commit(next);
      setStatus(`Opened “${next.title}”`);
    } catch (err) {
      setStatus(err instanceof BookFormatError ? `Could not open file: ${err.message}` : 'Could not open file');
    }
  };

  const exportImage = async (kind: 'svg' | 'png') => {
    if (!ctrl) return;
    const name = `${fileSlug(book.title)}-${pageIndex(book, book.activePageId) + 1}-${fileSlug(page.title)}`;
    if (kind === 'svg') {
      const svg = await ctrl.exportSvg();
      if (svg) downloadText(`${name}.svg`, svg, 'image/svg+xml');
    } else {
      const png = await ctrl.exportPng();
      if (png) {
        const url = URL.createObjectURL(png);
        const a = document.createElement('a');
        a.href = url;
        a.download = `${name}.png`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      }
    }
  };

  const assetList = useMemo(() => Object.values(book.assets ?? {}), [book.assets]);
  const pen = useMemo(() => (pens ? (tool === 'highlighter' ? pens.highlighter : pens.pen) : null), [pens, tool]);

  return (
    <div className="studio">
      <header className="studio-header">
        <div className="brand">
          <span className="brand-mark" aria-hidden="true" />
          <span>Draw2Code</span>
          <small>Cloud canvas</small>
        </div>
        <input className="book-title" aria-label="Series title" value={book.title}
          onChange={(e) => commit(renameBook(book, e.target.value))} />
        <span className="status" role="status">{status}</span>
        <div className="header-actions">
          <button onClick={() => fileInput.current?.click()} title="Open a .d2c.json picture book">
            <Glyph name="upload" size={16} /> Open
          </button>
          <button onClick={exportBook} title="Save the whole series as JSON"><Glyph name="download" size={16} /> Save</button>
          <button onClick={() => exportImage('png')} title="Export this plate as PNG">PNG</button>
          <button onClick={() => exportImage('svg')} title="Export this plate as SVG">SVG</button>
          <input ref={fileInput} type="file" accept=".json,application/json" hidden
            onChange={(e) => { const f = e.target.files?.[0]; if (f) void importBook(f); e.target.value = ''; }} />
        </div>
      </header>

      <Palette catalog={catalog} assets={assetList}
        onAddIcon={(p, id) => ctrl?.addIcon(p, id)}
        onAddGroup={(t) => ctrl?.addGroup(t)}
        onAddShape={(id) => ctrl?.addShape(id)}
        onAddImage={(id) => ctrl?.addImage(id)}
        onImportFiles={(files) => void importIcons(files)}
        onImportUrl={importIconUrl}
        onRemoveAsset={removeIcon}
        onDragStart={(e, item, label, image) => beginPaletteDrag(e, {
          item, label, image, controller: ctrl, canvas: canvasHost.current,
          onDrop: (it, x, y) => {
            if (!ctrl) return;
            if (it.type === 'icon') ctrl.addIcon(it.provider, it.iconId, x, y);
            else if (it.type === 'shape') ctrl.addShape(it.shape, x, y);
            else if (it.type === 'image') ctrl.addImage(it.assetId, x, y);
            else ctrl.addGroup(it.template, x, y);
            canvasHost.current?.focus();
          },
        })} />

      <main className="canvas-area"
        onDragOver={(e) => { if (e.dataTransfer.types.includes('Files')) e.preventDefault(); }}
        onDrop={(e) => void onCanvasFileDrop(e)}>
        {pen && ctrl && (
          <Toolbar tool={tool} pen={pen} zoom={zoom} canUndo={history.canUndo} canRedo={history.canRedo}
            onTool={(t) => ctrl.setTool(t)}
            onPen={(next) => {
              if (tool === 'highlighter') ctrl.highlighter = next;
              else ctrl.pen = next;
              setPens({ pen: ctrl.pen, highlighter: ctrl.highlighter });
            }}
            onUndo={() => ctrl.undo()} onRedo={() => ctrl.redo()}
            onZoomIn={() => ctrl.zoomIn()} onZoomOut={() => ctrl.zoomOut()}
            onZoomReset={() => ctrl.actualSize()} onFit={() => ctrl.fit()} />
        )}
        {notice && (
          <div className="canvas-notice" role="alert" onClick={() => setNotice('')}>{notice}</div>
        )}
        {catalog ? <GraphCanvas catalog={catalog} onReady={(c, host) => { canvasHost.current = host; setCtrl(c); }} /> : <div className="graph-host loading">Loading…</div>}
      </main>

      {ctrl ? (
        <Inspector selection={selection} page={page}
          onPageChange={(patch) => commit(updatePage(bookRef.current, page.id, patch))}
          onLabel={(l) => ctrl.setSelectionLabel(l)}
          onStyle={(patch) => ctrl.patchSelectionStyle(patch as never)}
          onRouting={(r) => ctrl.setEdgeRouting(r)}
          onPattern={(p) => ctrl.setLinePattern(p)}
          onWrap={(t) => ctrl.wrapSelection(t)}
          onFront={() => ctrl.toFront()} onBack={() => ctrl.toBack()}
          onDuplicate={() => ctrl.duplicateSelection()} onDelete={() => ctrl.deleteSelection()}
          onEditProperties={(id) => setEditingProps(ctrl.getCellInfo(id))} />
      ) : <aside className="inspector" />}

      <PageStrip pages={book.pages} activeId={book.activePageId} thumbnails={thumbs}
        onSelect={(id) => pageOp((b) => selectPage(b, id))}
        onAdd={() => pageOp((b) => addPage(b))}
        onNextPlate={() => pageOp((b) => duplicatePage(b))}
        onRemove={(id) => pageOp((b) => removePage(b, id))}
        onMove={(id, to) => pageOp((b) => movePage(b, id, to))}
        onRename={(id, title) => commit(updatePage(bookRef.current, id, { title }))}
        onPresent={onPresent} />

      {menu && ctrl && (
        <ContextMenu x={menu.x} y={menu.y} onClose={() => setMenu(null)}
          title={menu.cellId ? ctrl.getCellInfo(menu.cellId)?.label || undefined : undefined}
          items={menuItems(ctrl, menu.cellId, (id) => setEditingProps(ctrl.getCellInfo(id)))} />
      )}
      {editingProps && ctrl && (
        <PropertiesDialog cell={editingProps} onClose={() => setEditingProps(null)}
          onSave={(props) => { ctrl.setCellProperties(editingProps.id, props); setEditingProps(null); }} />
      )}

      {presenting && (
        <PresentMode book={book} slides={presenting.slides} startIndex={presenting.start}
          onClose={(i) => {
            setPresenting(null);
            const target = book.pages[i];
            if (target) pageOp((b) => selectPage(b, target.id));
          }} />
      )}
    </div>
  );
}

/** Right-click menu entries for a cell, or for empty canvas. */
function menuItems(ctrl: CanvasController, cellId: string | null, editProps: (id: string) => void): MenuItem[] {
  if (!cellId) {
    return [
      { label: 'Paste', hint: 'Ctrl+V', onSelect: () => ctrl.paste() },
      { label: 'Select all', hint: 'Ctrl+A', onSelect: () => ctrl.selectAll() },
      { label: 'Fit to content', hint: 'Shift+1', onSelect: () => ctrl.fit() },
    ];
  }
  const info = ctrl.getCellInfo(cellId);
  const items: MenuItem[] = [{ label: 'Properties…', hint: 'Alt+Enter', onSelect: () => editProps(cellId) }];
  if (info && info.kind !== 'stroke') items.push({ label: 'Rename', hint: 'F2', onSelect: () => ctrl.editLabel(cellId) });
  items.push(
    { label: 'Duplicate', hint: 'Ctrl+D', onSelect: () => ctrl.duplicateSelection() },
    { label: 'Copy', hint: 'Ctrl+C', onSelect: () => ctrl.copy() },
    { label: 'Bring to front', onSelect: () => ctrl.toFront() },
    { label: 'Send to back', onSelect: () => ctrl.toBack() },
    { label: 'Delete', hint: 'Del', danger: true, onSelect: () => ctrl.deleteSelection() },
  );
  return items;
}
