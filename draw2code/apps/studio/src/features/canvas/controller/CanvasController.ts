/**
 * Imperative facade over the maxGraph canvas. React components call this
 * class and subscribe to its events; nothing outside graph/ and controller/
 * touches maxGraph directly.
 */
import {
  type Cell,
  type CellStyle,
  Clipboard,
  type ConnectionHandler,
  type EventSource,
  type FitPlugin,
  type Graph,
  type CellState,
  CellHighlight,
  type ImageBox,
  Geometry,
  Point,
  InternalEvent,
  type PanningHandler,
  type RubberBandHandler,
  type SelectionHandler,
  UndoManager,
  type EventObject,
} from '@maxgraph/core';
import type { IconCatalog } from '../icons/catalog';
import type { CellKind, CellRecord, ImageAsset, Properties, ProviderId, ShapeId, Viewport } from '../model/types';
import { shapeDef } from '../shapes';
import { newId } from '../model/ids';
import { absoluteBounds, boundaryOf, conflictKey, describeConflict, findProviderConflicts, fitBeside } from '../model/rules';
import { GENERIC_GROUP, type GroupTemplate, PROVIDERS } from '../providers';
import { CellData, cellData } from '../graph/cellData';
import { createGraph, GRID_SIZE } from '../graph/createGraph';
import { snapshotSvg, svgToPng, inlineImages, type SvgSnapshot } from '../graph/exporters';
import { buildStroke, type Pt } from '../graph/freehand';
import { graphToRecords, MISSING_IMAGE, recordsToGraph } from '../graph/serialize';
import {
  type EdgeRouting,
  ICON_SIZE,
  type LinePattern,
  type PenOptions,
  groupStyle,
  iconStyle,
  patternOf,
  patternStyle,
  routingOf,
  routingStyle,
  shapeStyle,
  strokeStyle,
  textStyle,
} from '../graph/styles';

export type Tool = 'select' | 'hand' | 'link' | 'arrow' | 'arrow2' | 'pen' | 'highlighter' | 'eraser' | 'text';

export const TOOL_KEYS: Record<string, Tool> = {
  v: 'select',
  h: 'hand',
  l: 'link',
  a: 'arrow',
  d: 'arrow2',
  p: 'pen',
  m: 'highlighter',
  e: 'eraser',
  t: 'text',
};

/** Something dragged from the palette. */
export type PaletteItem =
  | { type: 'icon'; provider: ProviderId; iconId: string }
  | { type: 'group'; template: GroupTemplate }
  | { type: 'shape'; shape: ShapeId }
  | { type: 'image'; assetId: string };

export interface SelectionInfo {
  count: number;
  kind?: CellKind | 'mixed';
  label?: string;
  provider?: ProviderId;
  iconId?: string;
  strokeColor?: string;
  fillColor?: string;
  fontColor?: string;
  strokeWidth?: number;
  routing?: EdgeRouting;
  pattern?: LinePattern;
  startArrow?: boolean;
  endArrow?: boolean;
  /** Id and properties of the selected cell, when exactly one is selected. */
  id?: string;
  properties?: Properties;
  /** Set when the selection is one arrow drawn with the arrow tools. */
  arrow?: 'single' | 'double';
  /** True when all selected vertices share one parent (required to wrap them). */
  sameParent: boolean;
}

export interface CanvasEvents {
  change: void;
  selection: SelectionInfo;
  tool: Tool;
  zoom: number;
  history: { canUndo: boolean; canRedo: boolean };
  /** A message for the user, e.g. why an edit was refused. */
  notice: string;
  /** Right-click on the canvas; cellId is null on empty space. */
  contextmenu: { cellId: string | null; clientX: number; clientY: number };
}

/** What the properties editor needs to know about one cell. */
export interface CellInfo {
  id: string;
  kind: CellKind;
  label: string;
  provider?: ProviderId;
  properties: Properties;
}

type Listener<T> = (value: T) => void;

const DRAW_TOOLS: ReadonlySet<Tool> = new Set(['arrow', 'arrow2', 'pen', 'highlighter', 'eraser', 'text']);
/** Shorter drags than this (in screen pixels) are clicks, not arrows. */
const MIN_ARROW = 8;
const SVG_NS = 'http://www.w3.org/2000/svg';

export class CanvasController {
  readonly graph: Graph;
  private readonly undoManager = new UndoManager(200);
  private readonly listeners = new Map<keyof CanvasEvents, Set<Listener<never>>>();
  private readonly overlay: SVGSVGElement;
  private readonly disposers: Array<() => void> = [];
  private tool: Tool = 'select';
  private toolBeforeSpace: Tool | null = null;
  private loading = false;
  private livePath: SVGPathElement | null = null;
  private rawPoints: Pt[] = [];
  private erasing = new Set<Cell>();
  private readonly connectImage: ImageBox | null;

  pen: PenOptions = { color: '#2B4C7E', width: 3, opacity: 100 };
  highlighter: PenOptions = { color: '#F6C945', width: 16, opacity: 35 };
  eraserRadius = 10;

  constructor(
    private readonly container: HTMLElement,
    private catalog: IconCatalog,
  ) {
    this.graph = createGraph(container);
    this.connectImage = this.graph.getPlugin<ConnectionHandler>('ConnectionHandler')!.connectImage;
    this.overlay = this.createOverlay();
    this.wireModelEvents();
    this.wireViewport();
    this.wireContextMenu();
    this.applyTool();
    this.updateGrid();
  }

  // ---------------------------------------------------------------- events

  on<K extends keyof CanvasEvents>(event: K, fn: Listener<CanvasEvents[K]>): () => void {
    let set = this.listeners.get(event);
    if (!set) this.listeners.set(event, (set = new Set()));
    set.add(fn as Listener<never>);
    return () => set!.delete(fn as Listener<never>);
  }

  private emit<K extends keyof CanvasEvents>(event: K, value: CanvasEvents[K]): void {
    this.listeners.get(event)?.forEach((fn) => (fn as Listener<CanvasEvents[K]>)(value));
  }

  private listen(source: EventSource, name: string, fn: (sender: EventSource, evt: EventObject) => void): void {
    source.addListener(name, fn);
    this.disposers.push(() => source.removeListener(fn));
  }

  private wireModelEvents(): void {
    const model = this.graph.getDataModel();
    const onUndoable = (_s: EventSource, evt: EventObject) => {
      if (this.loading) return;
      this.undoManager.undoableEditHappened(evt.getProperty('edit'));
      this.emitHistory();
    };
    // Model edits are checked against the diagram rules first; a breaking edit
    // (drop, move, resize, paste, wrap) is rolled back and never enters history.
    this.listen(model, InternalEvent.UNDO, (s, evt) => {
      if (this.loading || this.reverting) return;
      if (this.rejectIfBreaksRules(evt.getProperty('edit'))) return;
      onUndoable(s, evt);
    });
    this.listen(this.graph.getView(), InternalEvent.UNDO, onUndoable);
    this.resetRuleBaseline();
    this.listen(model, InternalEvent.CHANGE, () => {
      if (this.loading) return;
      this.emit('change', undefined);
      this.emitSelection();
    });
    this.listen(this.graph.getSelectionModel(), InternalEvent.CHANGE, () => this.emitSelection());
  }

  /** Conflicts already present (e.g. in an older saved book) are tolerated, not new ones. */
  private ruleBaseline = new Set<string>();
  private reverting = false;

  private resetRuleBaseline(): void {
    this.ruleBaseline = new Set(findProviderConflicts(graphToRecords(this.graph)).map(conflictKey));
  }

  private rejectIfBreaksRules(edit: { undo(): void; changes?: unknown[] }): boolean {
    const records = graphToRecords(this.graph);
    const conflicts = findProviderConflicts(records);
    const fresh = conflicts.filter((c) => !this.ruleBaseline.has(conflictKey(c)));
    if (fresh.length === 0) {
      this.ruleBaseline = new Set(conflicts.map(conflictKey));
      return false;
    }
    const moved = this.touchedIds(edit.changes ?? []);
    const blame = fresh.find((c) => moved.has(c.cellId) || moved.has(c.containerId)) ?? fresh[0];
    this.reverting = true;
    try {
      edit.undo();
    } finally {
      this.reverting = false;
    }
    this.emit('notice', describeConflict(blame, records, moved));
    this.flashBoundary(boundaryOf(blame, moved));
    return true;
  }

  /** Cells an edit touched, including everything inside touched containers. */
  private touchedIds(changes: unknown[]): Set<string> {
    const ids = new Set<string>();
    const add = (cell: Cell | null | undefined) => {
      if (!cell?.id || ids.has(cell.id)) return;
      ids.add(cell.id);
      for (const child of cell.children ?? []) add(child);
    };
    for (const ch of changes as Array<{ cell?: Cell; child?: Cell }>) {
      add(ch.cell);
      add(ch.child);
    }
    return ids;
  }

  /** Briefly outlines the boundary that blocked an edit. */
  private flashBoundary(id: string): void {
    const cell = this.graph.getDataModel().getCell(id);
    const state = cell && this.graph.getView().getState(cell);
    if (!state) return;
    const hl = new CellHighlight(this.graph, '#C0392B', 4);
    hl.highlight(state);
    window.setTimeout(() => hl.destroy(), 1600);
  }

  private emitHistory(): void {
    this.emit('history', { canUndo: this.undoManager.canUndo(), canRedo: this.undoManager.canRedo() });
  }

  // ----------------------------------------------------- context menu

  private wireContextMenu(): void {
    // Right-drag pans the canvas; only a right-click without movement opens the menu.
    let down: { x: number; y: number } | null = null;
    const onDown = (e: PointerEvent) => {
      if (e.button === 2) down = { x: e.clientX, y: e.clientY };
    };
    const onMenu = (e: MouseEvent) => {
      e.preventDefault();
      if (down && Math.hypot(e.clientX - down.x, e.clientY - down.y) > 4) return;
      down = null;
      if (this.graph.isEditing()) this.graph.stopEditing(false);
      const rect = this.container.getBoundingClientRect();
      const cell = this.graph.getCellAt(e.clientX - rect.left, e.clientY - rect.top);
      if (cell && !this.graph.isCellSelected(cell)) this.graph.setSelectionCell(cell);
      this.emit('contextmenu', { cellId: cell?.getId() ?? null, clientX: e.clientX, clientY: e.clientY });
    };
    this.container.addEventListener('pointerdown', onDown, true);
    this.container.addEventListener('contextmenu', onMenu);
    this.disposers.push(() => {
      this.container.removeEventListener('pointerdown', onDown, true);
      this.container.removeEventListener('contextmenu', onMenu);
    });
  }

  getCellInfo(id: string): CellInfo | null {
    const cell = this.graph.getDataModel().getCell(id);
    const data = cell && cellData(cell.value);
    if (!cell || !data) return null;
    return { id, kind: data.kind, label: data.label, provider: data.meta.provider, properties: { ...(data.meta.properties ?? {}) } };
  }

  /** Replaces a cell's key-value properties as one undoable edit. */
  setCellProperties(id: string, properties: Properties): void {
    const cell = this.graph.getDataModel().getCell(id);
    const data = cell && cellData(cell.value);
    if (!cell || !data) return;
    this.graph.getDataModel().setValue(cell, data.withProperties(properties));
  }

  editLabel(id: string): void {
    const cell = this.graph.getDataModel().getCell(id);
    if (cell && this.graph.isCellEditable(cell)) this.graph.startEditingAtCell(cell);
  }

  // -------------------------------------------------------------- viewport

  private wireViewport(): void {
    const view = this.graph.getView();
    const onView = () => {
      this.updateGrid();
      this.emit('zoom', view.scale);
    };
    for (const e of [InternalEvent.SCALE, InternalEvent.TRANSLATE, InternalEvent.SCALE_AND_TRANSLATE]) {
      this.listen(view, e, onView);
    }

    const onWheel = (evt: WheelEvent) => {
      evt.preventDefault();
      if (evt.ctrlKey || evt.metaKey) {
        const factor = Math.exp(-evt.deltaY * 0.0015);
        this.zoomAt(view.scale * factor, evt.clientX, evt.clientY);
      } else {
        const s = view.scale;
        view.setTranslate(view.translate.x - evt.deltaX / s, view.translate.y - evt.deltaY / s);
      }
    };
    this.container.addEventListener('wheel', onWheel, { passive: false });
    this.disposers.push(() => this.container.removeEventListener('wheel', onWheel));
  }

  private updateGrid(): void {
    const { scale, translate } = this.graph.getView();
    const size = GRID_SIZE * scale;
    const major = size * 5;
    const st = this.container.style;
    st.backgroundSize = `${major}px ${major}px, ${major}px ${major}px, ${size}px ${size}px, ${size}px ${size}px`;
    const ox = translate.x * scale;
    const oy = translate.y * scale;
    st.backgroundPosition = `${ox}px ${oy}px`;
  }

  get scale(): number {
    return this.graph.getView().scale;
  }

  zoomAt(scale: number, clientX?: number, clientY?: number): void {
    const view = this.graph.getView();
    const next = Math.min(4, Math.max(0.1, scale));
    const rect = this.container.getBoundingClientRect();
    const sx = clientX === undefined ? rect.width / 2 : clientX - rect.left;
    const sy = clientY === undefined ? rect.height / 2 : clientY - rect.top;
    // Keep the graph point under the cursor fixed.
    const gx = sx / view.scale - view.translate.x;
    const gy = sy / view.scale - view.translate.y;
    view.scaleAndTranslate(next, sx / next - gx, sy / next - gy);
  }

  zoomIn(): void {
    this.zoomAt(this.scale * 1.2);
  }

  zoomOut(): void {
    this.zoomAt(this.scale / 1.2);
  }

  actualSize(): void {
    this.zoomAt(1);
  }

  fit(): void {
    if (this.isEmpty()) {
      this.graph.getView().scaleAndTranslate(1, 40, 40);
      return;
    }
    this.graph.getPlugin<FitPlugin>('fit')?.fitCenter({ margin: 48 });
  }

  getViewport(): Viewport {
    const { scale, translate } = this.graph.getView();
    return { scale, tx: translate.x, ty: translate.y };
  }

  /** Converts a client (window) point to graph coordinates. */
  clientToGraph(clientX: number, clientY: number): [number, number] {
    const rect = this.container.getBoundingClientRect();
    const { scale, translate } = this.graph.getView();
    return [(clientX - rect.left) / scale - translate.x, (clientY - rect.top) / scale - translate.y];
  }

  // ----------------------------------------------------------------- tools

  getTool(): Tool {
    return this.tool;
  }

  setTool(tool: Tool): void {
    if (tool === this.tool) return;
    this.tool = tool;
    this.applyTool();
    this.emit('tool', tool);
  }

  private applyTool(): void {
    const g = this.graph;
    const tool = this.tool;
    const panning = g.getPlugin<PanningHandler>('PanningHandler')!;
    const connection = g.getPlugin<ConnectionHandler>('ConnectionHandler')!;
    const selection = g.getPlugin<SelectionHandler>('SelectionHandler')!;
    const rubberband = g.getPlugin<RubberBandHandler>('RubberBandHandler');

    panning.useLeftButtonForPanning = tool === 'hand';
    panning.ignoreCell = tool === 'hand';
    selection.setEnabled(tool === 'select');
    rubberband?.setEnabled(tool === 'select' || tool === 'link');
    connection.setEnabled(tool === 'select' || tool === 'link');
    // In link mode a drag from anywhere on a resource draws a link.
    connection.connectImage = tool === 'link' ? null : this.connectImage;
    if (tool === 'link') g.clearSelection();
    connection.reset();

    this.overlay.style.pointerEvents = DRAW_TOOLS.has(tool) ? 'auto' : 'none';
    this.container.dataset.tool = tool;
    this.overlay.dataset.tool = tool;
  }


  /** Space held: temporary hand tool, like most drawing apps. */
  beginTemporaryPan(): void {
    if (this.toolBeforeSpace || this.tool === 'hand') return;
    this.toolBeforeSpace = this.tool;
    this.setTool('hand');
  }

  endTemporaryPan(): void {
    if (!this.toolBeforeSpace) return;
    const t = this.toolBeforeSpace;
    this.toolBeforeSpace = null;
    this.setTool(t);
  }

  // ------------------------------------------------------ freehand overlay

  private createOverlay(): SVGSVGElement {
    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.classList.add('canvas-ink-overlay');
    svg.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;touch-action:none;pointer-events:none;';
    this.container.appendChild(svg);

    const down = (e: PointerEvent) => this.onInkDown(e);
    const move = (e: PointerEvent) => this.onInkMove(e);
    const up = (e: PointerEvent) => this.onInkUp(e);
    svg.addEventListener('pointerdown', down);
    svg.addEventListener('pointermove', move);
    svg.addEventListener('pointerup', up);
    svg.addEventListener('pointercancel', up);
    this.disposers.push(() => svg.remove());
    return svg;
  }

  private localPoint(e: PointerEvent): [number, number] {
    const rect = this.container.getBoundingClientRect();
    return [e.clientX - rect.left, e.clientY - rect.top];
  }

  private onInkDown(e: PointerEvent): void {
    if (e.button !== 0) return;
    e.preventDefault();
    if (this.tool === 'text') {
      const [x, y] = this.clientToGraph(e.clientX, e.clientY);
      const cell = this.addText(x, y);
      this.setTool('select');
      this.graph.startEditingAtCell(cell);
      return;
    }
    this.overlay.setPointerCapture(e.pointerId);
    if (this.tool === 'arrow' || this.tool === 'arrow2') {
      this.beginArrow(e);
      return;
    }
    if (this.tool === 'eraser') {
      this.erasing.clear();
      this.eraseAt(e);
      return;
    }
    const pen = this.tool === 'highlighter' ? this.highlighter : this.pen;
    this.rawPoints = [this.clientToGraph(e.clientX, e.clientY)];
    const path = document.createElementNS(SVG_NS, 'path');
    path.setAttribute('fill', 'none');
    path.setAttribute('stroke', pen.color);
    path.setAttribute('stroke-width', String(pen.width * this.scale));
    path.setAttribute('stroke-linecap', 'round');
    path.setAttribute('stroke-linejoin', 'round');
    path.setAttribute('opacity', String(pen.opacity / 100));
    const [lx, ly] = this.localPoint(e);
    path.setAttribute('d', `M${lx} ${ly}`);
    this.overlay.appendChild(path);
    this.livePath = path;
  }

  private onInkMove(e: PointerEvent): void {
    if (this.liveArrow) {
      this.moveArrow(e);
      return;
    }
    if (this.tool === 'eraser') {
      if (e.buttons & 1) this.eraseAt(e);
      return;
    }
    if (!this.livePath) return;
    const events = typeof e.getCoalescedEvents === 'function' ? e.getCoalescedEvents() : [e];
    let d = this.livePath.getAttribute('d') ?? '';
    for (const ev of events.length ? events : [e]) {
      this.rawPoints.push(this.clientToGraph(ev.clientX, ev.clientY));
      const [lx, ly] = this.localPoint(ev);
      d += ` L${lx} ${ly}`;
    }
    this.livePath.setAttribute('d', d);
  }

  private onInkUp(e: PointerEvent): void {
    if (this.overlay.hasPointerCapture(e.pointerId)) this.overlay.releasePointerCapture(e.pointerId);
    if (this.liveArrow) {
      this.endArrow(e);
      return;
    }
    if (this.tool === 'eraser') {
      const cells = [...this.erasing];
      this.erasing.clear();
      if (cells.length) this.graph.removeCells(cells, false);
      return;
    }
    if (!this.livePath) return;
    this.livePath.remove();
    this.livePath = null;
    const pen = this.tool === 'highlighter' ? this.highlighter : this.pen;
    if (this.rawPoints.length === 1) this.rawPoints.push([this.rawPoints[0][0] + 0.5, this.rawPoints[0][1] + 0.5]);
    const stroke = buildStroke(this.rawPoints, pen.width / 2 + 1, 0.8 / this.scale);
    this.rawPoints = [];
    if (!stroke) return;
    this.graph.insertVertex({
      parent: this.graph.getDefaultParent(),
      id: newId('s'),
      value: new CellData('stroke', '', { points: stroke.points }),
      position: [stroke.x, stroke.y],
      size: [stroke.width, stroke.height],
      style: strokeStyle(pen),
    });
  }

  // ------------------------------------------------------------- arrows

  private liveArrow: { start: [number, number]; end: [number, number]; line: SVGLineElement; double: boolean } | null = null;
  private arrowHighlight: CellHighlight | null = null;

  /** Draws the live preview line with its arrowheads in the overlay. */
  private beginArrow(e: PointerEvent): void {
    const double = this.tool === 'arrow2';
    const start = this.localPoint(e);
    const line = document.createElementNS(SVG_NS, 'line');
    line.setAttribute('stroke', '#4A5568');
    line.setAttribute('stroke-width', String(Math.max(1.5, 1.5 * this.scale)));
    line.setAttribute('marker-end', 'url(#d2c-arrowhead)');
    if (double) line.setAttribute('marker-start', 'url(#d2c-arrowhead-start)');
    this.ensureArrowMarkers();
    line.setAttribute('x1', String(start[0]));
    line.setAttribute('y1', String(start[1]));
    line.setAttribute('x2', String(start[0]));
    line.setAttribute('y2', String(start[1]));
    this.overlay.appendChild(line);
    this.liveArrow = { start, end: start, line, double };
    this.showArrowEnd(start);
  }

  private moveArrow(e: PointerEvent): void {
    const a = this.liveArrow!;
    let [x, y] = this.localPoint(e);
    // Shift keeps the arrow at 0, 45 or 90 degrees.
    if (e.shiftKey) {
      const dx = x - a.start[0];
      const dy = y - a.start[1];
      const angle = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * (Math.PI / 4);
      const len = Math.hypot(dx, dy);
      x = a.start[0] + Math.cos(angle) * len;
      y = a.start[1] + Math.sin(angle) * len;
    }
    a.end = [x, y];
    a.line.setAttribute('x2', String(x));
    a.line.setAttribute('y2', String(y));
    this.showArrowEnd(a.end);
  }

  private endArrow(e: PointerEvent): void {
    if (e.type !== 'pointercancel') this.moveArrow(e);
    const { start, end, line, double } = this.liveArrow!;
    this.liveArrow = null;
    line.remove();
    this.arrowHighlight?.hide();
    if (e.type === 'pointercancel' || Math.hypot(end[0] - start[0], end[1] - start[1]) < MIN_ARROW) return;
    this.addArrow(start, end, double);
  }

  /** Highlights the thing an arrow end would attach to. */
  private showArrowEnd(local: [number, number]): void {
    const hl = (this.arrowHighlight ??= new CellHighlight(this.graph, '#3B6EA8', 2));
    const cell = this.arrowAnchor(local);
    hl.highlight(cell ? this.graph.getView().getState(cell) ?? null : null);
  }

  /**
   * The cell an arrow end attaches to: a resource, shape, icon or text under
   * the point, or a container when the point is on its border. Inside a
   * container's open area the end stays free.
   */
  private arrowAnchor([sx, sy]: [number, number]): Cell | null {
    let cell = this.graph.getCellAt(sx, sy, null, true, false);
    while (cell && cell.isVertex()) {
      const kind = cellData(cell.value)?.kind;
      if (kind === 'icon' || kind === 'shape' || kind === 'image' || kind === 'text') return cell;
      if (kind === 'group') {
        const s = this.graph.getView().getState(cell);
        const edge = 8;
        if (s && (sx - s.x < edge || s.x + s.width - sx < edge || sy - s.y < edge || s.y + s.height - sy < edge)) return cell;
      }
      cell = cell.getParent();
    }
    return null;
  }

  /** Point in the coordinates of `parent` (graph coordinates for the layer). */
  private toParent(parent: Cell, [sx, sy]: [number, number]): Point {
    const { scale, translate } = this.graph.getView();
    let x = sx / scale - translate.x;
    let y = sy / scale - translate.y;
    const state = parent === this.graph.getDefaultParent() ? null : this.graph.getView().getState(parent);
    if (state) {
      x -= state.x / scale - translate.x;
      y -= state.y / scale - translate.y;
    }
    return new Point(Math.round(x), Math.round(y));
  }

  /**
   * Adds an arrow between two screen points (relative to the canvas). Ends
   * over a resource or shape attach to it and follow it when it moves; other
   * ends stay where they were drawn. An arrow drawn inside one container
   * belongs to it and moves with it.
   */
  addArrow(start: [number, number], end: [number, number], double = false): Cell | null {
    const source = this.arrowAnchor(start);
    const target = this.arrowAnchor(end);
    const rect = this.container.getBoundingClientRect();
    const p1 = this.dropTarget(rect.left + start[0], rect.top + start[1]).parent;
    const p2 = this.dropTarget(rect.left + end[0], rect.top + end[1]).parent;
    const parent = p1 === p2 && !source && !target ? p1 : this.graph.getDefaultParent();
    const style = {
      noEdgeStyle: true,
      curved: false,
      rounded: false,
      strokeColor: '#4A5568',
      fontColor: '#1F2933',
      endArrow: 'block',
      startArrow: double ? 'block' : 'none',
    } as CellStyle;
    let edge: Cell | null = null;
    this.graph.batchUpdate(() => {
      edge = this.graph.insertEdge({
        parent,
        id: newId('e'),
        value: new CellData('edge', '', { arrow: double ? 'double' : 'single' }),
        source,
        target,
        style,
      });
      const geo = (edge.getGeometry() ?? new Geometry()).clone();
      if (!source) geo.setTerminalPoint(this.toParent(parent, start), true);
      if (!target) geo.setTerminalPoint(this.toParent(parent, end), false);
      this.graph.getDataModel().setGeometry(edge, geo);
    });
    if (!edge || !this.graph.getDataModel().contains(edge)) return null;
    this.graph.setSelectionCell(edge);
    return edge;
  }

  private ensureArrowMarkers(): void {
    if (this.overlay.querySelector('#d2c-arrowhead')) return;
    const defs = document.createElementNS(SVG_NS, 'defs');
    for (const [id, d] of [['d2c-arrowhead', 'M0 0L10 5L0 10z'], ['d2c-arrowhead-start', 'M10 0L0 5L10 10z']]) {
      const m = document.createElementNS(SVG_NS, 'marker');
      m.setAttribute('id', id);
      m.setAttribute('viewBox', '0 0 10 10');
      m.setAttribute('refX', id.endsWith('start') ? '0' : '10');
      m.setAttribute('refY', '5');
      m.setAttribute('markerWidth', '7');
      m.setAttribute('markerHeight', '7');
      m.setAttribute('orient', 'auto');
      const p = document.createElementNS(SVG_NS, 'path');
      p.setAttribute('d', d);
      p.setAttribute('fill', '#4A5568');
      m.appendChild(p);
      defs.appendChild(m);
    }
    this.overlay.appendChild(defs);
  }

  private eraseAt(e: PointerEvent): void {
    const [sx, sy] = this.localPoint(e);
    const view = this.graph.getView();
    for (const cell of this.graph.getDefaultParent().filterDescendants((c: Cell) => cellData(c.value)?.kind === 'stroke')) {
      if (this.erasing.has(cell)) continue;
      const state = view.getState(cell);
      if (!state) continue;
      const hit = [[0, 0], [this.eraserRadius, 0], [-this.eraserRadius, 0], [0, this.eraserRadius], [0, -this.eraserRadius]]
        .some(([dx, dy]) => this.graph.intersects(state, sx + dx, sy + dy));
      if (hit) {
        this.erasing.add(cell);
        const node = state.shape?.node as SVGElement | undefined;
        if (node) node.style.opacity = '0.15';
      }
    }
  }

  // ------------------------------------------------------------ insertion

  setCatalog(catalog: IconCatalog): void {
    this.catalog = catalog;
  }

  private assets: Record<string, ImageAsset> = {};

  /**
   * Third-party icons of the book. Image cells on the canvas pick up a changed
   * or removed picture right away; this is display only, not an undoable edit.
   */
  setAssets(assets: Record<string, ImageAsset> | undefined): void {
    this.assets = assets ?? {};
    const model = this.graph.getDataModel();
    const cells = this.graph.getDefaultParent().filterDescendants((c: Cell) => cellData(c.value)?.kind === 'image');
    const stale = cells.filter((c) => c.getStyle().image !== this.assetUrl(cellData(c.value)!.meta.assetId!));
    if (!stale.length) return;
    this.loading = true;
    try {
      this.graph.batchUpdate(() => {
        for (const c of stale) {
          model.setStyle(c, { ...c.getStyle(), image: this.assetUrl(cellData(c.value)!.meta.assetId!) });
        }
      });
    } finally {
      this.loading = false;
    }
  }

  private assetUrl(id: string): string {
    return this.assets[id]?.data ?? MISSING_IMAGE;
  }

  /** Inserts a vertex centered on a client point, inside the group under it. */
  private insertAt(clientX: number | undefined, clientY: number | undefined, size: [number, number],
    idPrefix: string, value: CellData, style: CellStyle): Cell | null {
    const [cx, cy] = clientX === undefined ? this.visibleCenterClient() : [clientX, clientY!];
    const { parent, x, y } = this.dropTarget(cx, cy);
    const [w, h] = size;
    const cell = this.graph.insertVertex({
      parent,
      id: newId(idPrefix),
      value,
      position: [this.graph.snap(x - w / 2), this.graph.snap(y - h / 2)],
      size: [w, h],
      style,
    });
    if (!this.graph.getDataModel().contains(cell)) return null;
    this.graph.setSelectionCell(cell);
    return cell;
  }

  /**
   * Adds a generic shape. Shapes belong to no cloud, so they may go anywhere,
   * including inside any provider's container.
   */
  addShape(shape: ShapeId, clientX?: number, clientY?: number): Cell | null {
    const def = shapeDef(shape);
    if (!def) return null;
    return this.insertAt(clientX, clientY, def.size, 'n', new CellData('shape', '', { shape: def.id }), shapeStyle(def));
  }

  /** Adds one of the user's own icons (a book asset). Allowed anywhere, like shapes. */
  addImage(assetId: string, clientX?: number, clientY?: number): Cell | null {
    const asset = this.assets[assetId];
    if (!asset) return null;
    return this.insertAt(clientX, clientY, [ICON_SIZE, ICON_SIZE], 'i',
      new CellData('image', asset.name, { assetId }), iconStyle(asset.data));
  }

  /**
   * Finds the innermost group under a client point and returns it with the
   * point translated into that group's coordinates.
   */
  private dropTarget(clientX: number, clientY: number, ignore?: Cell): { parent: Cell; x: number; y: number } {
    const rect = this.container.getBoundingClientRect();
    const sx = clientX - rect.left;
    const sy = clientY - rect.top;
    let [x, y] = this.clientToGraph(clientX, clientY);
    let cell = this.graph.getCellAt(sx, sy, null, true, false, (state: CellState) => state.cell === ignore);
    while (cell && cellData(cell.value)?.kind !== 'group') cell = cell.getParent();
    if (!cell || !cell.isVertex()) return { parent: this.graph.getDefaultParent(), x, y };
    const state = this.graph.getView().getState(cell)!;
    const { scale, translate } = this.graph.getView();
    x -= state.x / scale - translate.x;
    y -= state.y / scale - translate.y;
    return { parent: cell, x, y };
  }

  private visibleCenterClient(): [number, number] {
    const rect = this.container.getBoundingClientRect();
    return [rect.left + rect.width / 2, rect.top + rect.height / 2];
  }

  addIcon(provider: ProviderId, iconId: string, clientX?: number, clientY?: number): Cell | null {
    const group = PROVIDERS[provider].groupForIcon(iconId);
    if (group) return this.addGroup(group, clientX, clientY);
    const icon = this.catalog.get(provider, iconId);
    const url = this.catalog.url(provider, iconId);
    if (!icon || !url) return null;
    const [cx, cy] = clientX === undefined ? this.visibleCenterClient() : [clientX, clientY!];
    const blocker = this.blockingBoundary(provider, cx, cy);
    if (blocker) {
      const other = cellData(blocker.value);
      const otherName = other?.meta.provider ? PROVIDERS[other.meta.provider].shortTitle : '';
      this.emit('notice', `${PROVIDERS[provider].shortTitle} “${icon.name}” would land inside the ${otherName} boundary “${other?.label ?? ''}”. Drop it outside, side by side.`);
      this.flashBoundary(blocker.id!);
      return null;
    }
    const { parent, x, y } = this.dropTarget(cx, cy);
    const cell = this.graph.insertVertex({
      parent,
      id: newId('r'),
      value: new CellData('icon', icon.name, { provider, iconId }),
      position: [this.graph.snap(x - ICON_SIZE / 2), this.graph.snap(y - ICON_SIZE / 2)],
      size: [ICON_SIZE, ICON_SIZE],
      style: iconStyle(url),
    });
    // The insert may have been refused by the diagram rules.
    if (!this.graph.getDataModel().contains(cell)) return null;
    this.graph.setSelectionCell(cell);
    return cell;
  }

  /**
   * Where a new container would go: inside the innermost group under the
   * pointer, sized to fit beside other clouds' boundaries. Null when it cannot fit.
   */
  private planGroup(template: GroupTemplate, cx: number, cy: number):
    { parent: Cell; x: number; y: number; w: number; h: number; provider?: ProviderId } | null {
    const { parent, x, y } = this.dropTarget(cx, cy);
    const provider = template.id === GENERIC_GROUP.id ? undefined : template.provider;
    let [w, h] = template.size;
    let px = this.graph.snap(x - 20);
    let py = this.graph.snap(y - 20);
    if (provider) {
      const records = graphToRecords(this.graph);
      const abs = absoluteBounds(records);
      const origin = parent === this.graph.getDefaultParent() ? { x: 0, y: 0 } : abs.get(parent.id!) ?? { x: 0, y: 0 };
      const obstacles = records
        .filter((r) => (r.kind === 'icon' || r.kind === 'group') && r.provider && r.provider !== provider)
        .map((r) => abs.get(r.id)!);
      const fitted = fitBeside(
        { x: origin.x + px, y: origin.y + py, width: w, height: h },
        { x: origin.x + x, y: origin.y + y },
        obstacles,
      );
      if (!fitted) return null;
      px = fitted.x - origin.x;
      py = fitted.y - origin.y;
      w = fitted.width;
      h = fitted.height;
    }
    return { parent, x: px, y: py, w, h, provider };
  }

  /** The other cloud's container a new resource at this point would overlap, if any. */
  private blockingBoundary(provider: ProviderId, cx: number, cy: number): Cell | null {
    const [gx, gy] = this.clientToGraph(cx, cy);
    const box = { x: gx - ICON_SIZE / 2, y: gy - ICON_SIZE / 2, width: ICON_SIZE, height: ICON_SIZE };
    const records = graphToRecords(this.graph);
    const abs = absoluteBounds(records);
    // Innermost first, so the message names the closest boundary.
    const hits = records.filter((r) => {
      if (r.kind !== 'group' || !r.provider || r.provider === provider) return false;
      const b = abs.get(r.id)!;
      return box.x < b.x + b.width && b.x < box.x + box.width && box.y < b.y + b.height && b.y < box.y + box.height;
    });
    const hit = hits[hits.length - 1];
    return hit ? this.graph.getDataModel().getCell(hit.id) : null;
  }

  // ------------------------------------------------- palette drag feedback

  private dragHighlight: CellHighlight | null = null;

  /**
   * Highlights where a palette item would land while it is dragged over the
   * canvas: the target container in green, or the blocking boundary in red.
   * Returns false when dropping here would be refused.
   */
  previewDrop(item: PaletteItem, clientX: number, clientY: number): boolean {
    const hl = (this.dragHighlight ??= new CellHighlight(this.graph, '#2E8B57', 3));
    const show = (cell: Cell | null | undefined, color: string) => {
      const state = cell && cell !== this.graph.getDefaultParent() ? this.graph.getView().getState(cell) : null;
      hl.setHighlightColor(color);
      hl.highlight(state ?? null);
    };
    if (item.type === 'shape' || item.type === 'image') {
      show(this.dropTarget(clientX, clientY).parent, '#2E8B57');
      return true;
    }
    if (item.type === 'icon' && !PROVIDERS[item.provider].groupForIcon(item.iconId)) {
      const blocker = this.blockingBoundary(item.provider, clientX, clientY);
      if (blocker) {
        show(blocker, '#C0392B');
        return false;
      }
      show(this.dropTarget(clientX, clientY).parent, '#2E8B57');
      return true;
    }
    const template = item.type === 'group' ? item.template : PROVIDERS[item.provider].groupForIcon(item.iconId)!;
    const plan = this.planGroup(template, clientX, clientY);
    if (!plan) {
      show(this.dropTarget(clientX, clientY).parent, '#C0392B');
      return false;
    }
    show(plan.parent, '#2E8B57');
    return true;
  }

  endPreview(): void {
    this.dragHighlight?.hide();
  }

  addGroup(template: GroupTemplate, clientX?: number, clientY?: number): Cell | null {
    const [cx, cy] = clientX === undefined ? this.visibleCenterClient() : [clientX, clientY!];
    const image = template.iconId ? this.catalog.url(template.provider, template.iconId) : undefined;
    const plan = this.planGroup(template, cx, cy);
    if (!plan) {
      const name = PROVIDERS[template.provider].shortTitle;
      this.emit('notice', `There is no room for the ${name} “${template.name}” here without overlapping another cloud. Drop it in free space beside the other boundary.`);
      return null;
    }
    const { parent, provider, w, h } = plan;
    const px = plan.x;
    const py = plan.y;
    const cell = this.graph.insertVertex({
      parent,
      id: newId('g'),
      value: new CellData('group', template.name, { provider, template: template.id }),
      position: [px, py],
      size: [w, h],
      style: groupStyle(template, image),
    });
    // Groups sit behind the resources they hold.
    this.graph.orderCells(true, [cell]);
    // The insert may have been refused by the diagram rules.
    if (!this.graph.getDataModel().contains(cell)) return null;
    this.graph.setSelectionCell(cell);
    return cell;
  }

  addText(x: number, y: number, label = 'Text'): Cell {
    return this.graph.insertVertex({
      parent: this.graph.getDefaultParent(),
      id: newId('t'),
      value: new CellData('text', label),
      position: [this.graph.snap(x), this.graph.snap(y - 10)],
      size: [120, 24],
      style: textStyle(),
    });
  }

  /** Wraps the selected vertices in a new group container sized to fit them. */
  wrapSelection(template: GroupTemplate): Cell | null {
    const cells = this.graph.getSelectionCells().filter((c) => c.isVertex());
    if (cells.length === 0) return null;
    const parent = cells[0].getParent();
    if (!cells.every((c) => c.getParent() === parent)) return null;
    const image = template.iconId ? this.catalog.url(template.provider, template.iconId) : undefined;
    const group = new CellData('group', template.name, {
      provider: template.id === GENERIC_GROUP.id ? undefined : template.provider,
      template: template.id,
    });
    const model = this.graph.getDataModel();
    const geos = cells.map((c) => c.getGeometry()!);
    const minX = Math.min(...geos.map((g) => g.x));
    const minY = Math.min(...geos.map((g) => g.y));
    const maxX = Math.max(...geos.map((g) => g.x + g.width));
    const maxY = Math.max(...geos.map((g) => g.y + g.height));
    const pad = GRID_SIZE * 3;
    const header = GRID_SIZE * 2;
    // Leave room for labels under icons.
    const x = this.graph.snap(minX - pad);
    const y = this.graph.snap(minY - pad - header);
    let wrapper: Cell | null = null;
    this.graph.batchUpdate(() => {
      wrapper = this.graph.insertVertex({
        parent: parent!,
        id: newId('g'),
        value: group,
        position: [x, y],
        size: [maxX - x + pad, maxY - y + pad + GRID_SIZE * 2],
        style: groupStyle(template, image),
      });
      for (const cell of cells) {
        const geo = cell.getGeometry()!.clone();
        geo.translate(-x, -y);
        model.add(wrapper, cell);
        model.setGeometry(cell, geo);
      }
      this.graph.orderCells(true, [wrapper]);
    });
    if (wrapper && this.graph.getDataModel().contains(wrapper)) this.graph.setSelectionCell(wrapper);
    else wrapper = null;
    return wrapper;
  }

  // -------------------------------------------------------------- editing

  undo(): void {
    if (this.graph.isEditing()) return;
    this.undoManager.undo();
    this.resetRuleBaseline();
    this.emitHistory();
  }

  redo(): void {
    if (this.graph.isEditing()) return;
    this.undoManager.redo();
    this.resetRuleBaseline();
    this.emitHistory();
  }

  deleteSelection(): void {
    const cells = this.graph.getSelectionCells();
    if (cells.length) this.graph.removeCells(cells, true);
  }

  selectAll(): void {
    this.graph.selectAll(undefined, true);
  }

  duplicateSelection(): void {
    const cells = this.graph.getSelectionCells();
    if (!cells.length) return;
    const clones = this.graph.moveCells(cells, GRID_SIZE * 2, GRID_SIZE * 2, true);
    this.graph.setSelectionCells(clones);
  }

  copy(): void {
    if (this.graph.getSelectionCount()) Clipboard.copy(this.graph);
  }

  cut(): void {
    if (this.graph.getSelectionCount()) Clipboard.cut(this.graph);
  }

  paste(): void {
    if (!Clipboard.isEmpty()) {
      const cells = Clipboard.paste(this.graph);
      if (cells) this.graph.setSelectionCells(cells);
    }
  }

  toFront(): void {
    this.graph.orderCells(false, this.graph.getSelectionCells());
  }

  toBack(): void {
    this.graph.orderCells(true, this.graph.getSelectionCells());
  }

  setSelectionLabel(label: string): void {
    const cell = this.graph.getSelectionCell();
    if (cell && cellData(cell.value)?.kind !== 'stroke') this.graph.cellLabelChanged(cell, label, false);
  }

  /** Applies a style patch to every selected cell; undefined values remove keys. */
  patchSelectionStyle(patch: CellStyle): void {
    const cells = this.graph.getSelectionCells();
    if (!cells.length) return;
    const model = this.graph.getDataModel();
    this.graph.batchUpdate(() => {
      for (const cell of cells) {
        const next: Record<string, unknown> = { ...cell.getStyle() };
        for (const [k, v] of Object.entries(patch)) {
          if (v === undefined) delete next[k];
          else next[k] = v;
        }
        model.setStyle(cell, next as CellStyle);
      }
    });
  }

  setEdgeRouting(routing: EdgeRouting): void {
    this.patchSelectionStyle(routingStyle(routing));
  }

  setLinePattern(pattern: LinePattern): void {
    this.patchSelectionStyle(patternStyle(pattern));
  }

  getSelectionInfo(): SelectionInfo {
    const cells = this.graph.getSelectionCells();
    if (cells.length === 0) return { count: 0, sameParent: false };
    const kinds = new Set(cells.map((c) => cellData(c.value)?.kind ?? (c.isEdge() ? 'edge' : 'text')));
    const first = cells[0];
    const data = cellData(first.value);
    const style = first.getStyle();
    const kind = kinds.size === 1 ? [...kinds][0] : 'mixed';
    const vertices = cells.filter((c) => c.isVertex());
    return {
      count: cells.length,
      kind,
      label: data?.label ?? '',
      id: cells.length === 1 ? first.getId() ?? undefined : undefined,
      properties: cells.length === 1 ? { ...(data?.meta.properties ?? {}) } : undefined,
      provider: data?.meta.provider,
      iconId: data?.meta.iconId,
      arrow: cells.length === 1 ? data?.meta.arrow : undefined,
      strokeColor: style.strokeColor as string | undefined,
      fillColor: style.fillColor as string | undefined,
      fontColor: style.fontColor as string | undefined,
      strokeWidth: style.strokeWidth,
      routing: kind === 'edge' ? routingOf(style) : undefined,
      pattern: patternOf(style),
      startArrow: style.startArrow !== undefined && style.startArrow !== 'none',
      endArrow: style.endArrow === undefined ? kind === 'edge' : style.endArrow !== 'none',
      sameParent: vertices.length > 0 && vertices.every((c) => c.getParent() === vertices[0].getParent()),
    };
  }

  private emitSelection(): void {
    this.emit('selection', this.getSelectionInfo());
  }

  // --------------------------------------------------------- persistence

  isEmpty(): boolean {
    return (this.graph.getDefaultParent().getChildCount() ?? 0) === 0;
  }

  /** Loads a page; clears undo history because cells are recreated. */
  load(records: CellRecord[], viewport?: Viewport): void {
    this.loading = true;
    try {
      this.graph.stopEditing(true);
      this.graph.clearSelection();
      recordsToGraph(this.graph, records, (p, id) => this.catalog.url(p as ProviderId, id), (id) => this.assets[id]?.data);
    } finally {
      this.loading = false;
    }
    this.undoManager.clear();
    this.resetRuleBaseline();
    this.emitHistory();
    if (viewport) this.graph.getView().scaleAndTranslate(viewport.scale, viewport.tx, viewport.ty);
    else this.fit();
    this.emitSelection();
  }

  toRecords(): CellRecord[] {
    return graphToRecords(this.graph);
  }

  thumbnail(): string | undefined {
    return snapshotSvg(this.graph, 12)?.svg;
  }

  snapshot(): SvgSnapshot | null {
    return snapshotSvg(this.graph);
  }

  async exportSvg(): Promise<string | null> {
    const snap = snapshotSvg(this.graph);
    return snap ? inlineImages(snap.svg) : null;
  }

  async exportPng(): Promise<Blob | null> {
    const snap = snapshotSvg(this.graph);
    return snap ? svgToPng(snap) : null;
  }

  // ------------------------------------------------------------ keyboard

  /** Returns true when the key was handled. */
  handleKey(e: KeyboardEvent): boolean {
    if (this.graph.isEditing()) return false;
    const mod = e.ctrlKey || e.metaKey;
    const key = e.key.toLowerCase();
    if (mod) {
      switch (key) {
        case 'z':
          if (e.shiftKey) this.redo();
          else this.undo();
          return true;
        case 'y':
          this.redo();
          return true;
        case 'a':
          this.selectAll();
          return true;
        case 'd':
          this.duplicateSelection();
          return true;
        case 'c':
          this.copy();
          return true;
        case 'x':
          this.cut();
          return true;
        case 'v':
          this.paste();
          return true;
        case '=':
        case '+':
          this.zoomIn();
          return true;
        case '-':
          this.zoomOut();
          return true;
        case '0':
          this.actualSize();
          return true;
        default:
          return false;
      }
    }
    if (e.altKey) return false;
    if (key === 'delete' || key === 'backspace') {
      this.deleteSelection();
      return true;
    }
    if (key === 'escape') {
      this.graph.clearSelection();
      this.setTool('select');
      return true;
    }
    if (key === 'f2' || key === 'enter') {
      const cell = this.graph.getSelectionCell();
      if (cell && this.graph.isCellEditable(cell)) this.graph.startEditingAtCell(cell);
      return Boolean(cell);
    }
    if (key === '1' && e.shiftKey) {
      this.fit();
      return true;
    }
    const tool = TOOL_KEYS[key];
    if (tool && !e.shiftKey) {
      this.setTool(tool);
      return true;
    }
    return false;
  }

  destroy(): void {
    this.dragHighlight?.destroy();
    this.arrowHighlight?.destroy();
    this.disposers.splice(0).forEach((d) => d());
    this.graph.destroy();
  }
}
