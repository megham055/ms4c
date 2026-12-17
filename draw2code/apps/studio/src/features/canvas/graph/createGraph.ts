/**
 * Builds and configures the maxGraph instance used by the canvas.
 * Behaviour (what can connect, what can contain, how labels map to CellData)
 * is decided here; the controller only drives it.
 */
import { newId } from '../model/ids';
import {
  type Cell,
  type CellState,
  CellEditorHandler,
  ConnectionHandler,
  FitPlugin,
  Graph,
  ImageBox,
  PanningHandler,
  Point,
  PopupMenuHandler,
  RubberBandHandler,
  SelectionCellsHandler,
  SelectionHandler,
  TooltipHandler,
} from '@maxgraph/core';
import { CellData, cellData } from './cellData';
import { registerBlockArrowShape } from './BlockArrowShape';
import { registerFreehandShape } from './FreehandShape';
import { denormalize, hitsPolyline } from './freehand';
import { wrapLabel } from './labels';
import { edgeStyle, FONT } from './styles';

const CONNECT_ICON =
  'data:image/svg+xml;utf8,' +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 18 18">' +
      '<circle cx="9" cy="9" r="8" fill="#3B6EA8" stroke="white" stroke-width="1.5"/>' +
      '<path d="M5 9h7M9.5 5.5 13 9l-3.5 3.5" stroke="white" stroke-width="1.8" fill="none" stroke-linecap="round"/></svg>',
  );

export const PLUGINS = [
  CellEditorHandler,
  TooltipHandler,
  SelectionCellsHandler,
  PopupMenuHandler,
  ConnectionHandler,
  SelectionHandler,
  PanningHandler,
  RubberBandHandler,
  FitPlugin,
];

export const GRID_SIZE = 10;

const kindOf = (cell: Cell | null | undefined) => cellData(cell?.value)?.kind;

export function createGraph(container: HTMLElement): Graph {
  registerFreehandShape();
  registerBlockArrowShape();
  const graph = new Graph(container, undefined, PLUGINS);

  graph.setHtmlLabels(false);
  graph.setGridEnabled(true);
  graph.setGridSize(GRID_SIZE);
  graph.setPanning(true);
  graph.setConnectable(true);
  graph.setAllowDanglingEdges(false);
  graph.setDropEnabled(true);
  graph.setSplitEnabled(false);
  graph.setTooltips(true);
  // Links draw above containers so filled subnets never hide them.
  graph.keepEdgesInForeground = true;
  graph.centerZoom = false;
  graph.options.foldingEnabled = false;
  graph.setAllowNegativeCoordinates(true);

  const stylesheet = graph.getStylesheet();
  Object.assign(stylesheet.getDefaultEdgeStyle(), edgeStyle());
  Object.assign(stylesheet.getDefaultVertexStyle(), { fontFamily: FONT });

  // Labels live in CellData; editing replaces the object so undo keeps the old one.
  graph.convertValueToString = (cell: Cell) => {
    const data = cellData(cell.value);
    return data ? data.label : String(cell.value ?? '');
  };
  // Display wraps long resource names; editing still sees the plain label.
  const getLabel = graph.getLabel.bind(graph);
  graph.getLabel = (cell?: Cell | null) => {
    const label = getLabel(cell);
    const kind = cellData(cell?.value)?.kind;
    return label && (kind === 'icon' || kind === 'image') ? wrapLabel(label) : label;
  };
  const cellLabelChanged = graph.cellLabelChanged.bind(graph);
  graph.cellLabelChanged = (cell: Cell, value: unknown, autoSize?: boolean) => {
    const data = cellData(cell.value);
    const text = String(value ?? '');
    // A text note emptied by the user is removed rather than left invisible.
    if (data?.kind === 'text' && !text.trim()) {
      graph.removeCells([cell], false);
      return;
    }
    cellLabelChanged(cell, data ? data.withLabel(text) : value, autoSize ?? false);
  };
  // Tooltips are built as DOM nodes: maxGraph would insert a string as HTML,
  // and labels and properties are user (or imported) text.
  const tooltips = graph.getPlugin<TooltipHandler>('TooltipHandler');
  if (tooltips) tooltips.getTooltipForCell = ((cell: Cell) => {
    const data = cellData(cell.value);
    if (!data) return '';
    const props = Object.entries(data.meta.properties ?? {});
    if (data.kind === 'stroke' && props.length === 0) return '';
    const root = document.createElement('div');
    root.className = 'd2c-tooltip';
    const title = document.createElement('strong');
    const where = data.meta.provider ? ` · ${data.meta.provider.toUpperCase()}` : '';
    title.textContent = `${data.label || data.kind}${where}`;
    root.appendChild(title);
    for (const [k, v] of props.slice(0, 12)) {
      const row = document.createElement('div');
      const key = document.createElement('span');
      key.textContent = `${k}: `;
      row.append(key, document.createTextNode(v.length > 80 ? `${v.slice(0, 80)}…` : v));
      root.appendChild(row);
    }
    if (props.length > 12) root.appendChild(document.createTextNode(`+${props.length - 12} more`));
    return root;
  }) as unknown as (cell: Cell) => string;

  // Links must join two things; arrows drawn with the arrow tools may end in
  // free space, so their ends can also be dragged anywhere.
  const edgeError = graph.getEdgeValidationError.bind(graph);
  graph.getEdgeValidationError = (edge: Cell | null, source: Cell | null, target: Cell | null) =>
    cellData(edge?.value)?.meta.arrow && (!source || !target) ? null : edgeError(edge, source, target);

  graph.isCellEditable = (cell: Cell) => kindOf(cell) !== 'stroke' && !graph.isCellLocked(cell);
  // Only groups accept dropped cells; icons never become accidental parents.
  graph.isValidDropTarget = (cell: Cell | null) => kindOf(cell) === 'group';

  // Strokes are hit along their path rather than their bounding box, so a
  // circle drawn around resources does not swallow clicks on them.
  const intersects = graph.intersects.bind(graph);
  graph.intersects = (state: CellState, x: number, y: number) => {
    const data = cellData(state.cell.value);
    if (data?.kind === 'stroke' && data.meta.points) {
      const pts = denormalize(data.meta.points, state.x, state.y, state.width, state.height);
      const tol = Math.max(graph.getEventTolerance(), ((state.style.strokeWidth ?? 2) * graph.view.scale) / 2 + 3);
      return hitsPolyline(pts, x, y, tol);
    }
    return intersects(state, x, y);
  };

  configureConnections(graph);
  configureHandlers(graph);
  return graph;
}

function configureConnections(graph: Graph): void {
  const connection = graph.getPlugin<ConnectionHandler>('ConnectionHandler')!;
  connection.connectImage = new ImageBox(CONNECT_ICON, 18, 18);
  connection.marker.setHotspot(1);
  connection.select = true;
  connection.isConnectableCell = (cell: Cell) => {
    const kind = kindOf(cell);
    return kind === 'icon' || kind === 'group' || kind === 'text' || kind === 'shape' || kind === 'image';
  };
  // Show the connect arrow just outside the right edge, away from the move area.
  connection.getIconPosition = (icon, state) =>
    new Point(state.x + state.width + 4, state.y + state.height / 2 - icon.bounds!.height / 2);
  // maxGraph hands over an empty id here, which the model would keep as is; every
  // link needs its own id so it can be saved, selected and given properties.
  connection.insertEdge = (parent, id, _value, source, target, style) =>
    graph.insertEdge({ parent, id: id || newId('e'), value: new CellData('edge', ''), source, target, style });
}

function configureHandlers(graph: Graph): void {
  const editor = graph.getPlugin<CellEditorHandler>('CellEditorHandler');
  // Escape finishes editing and keeps the text, as in most whiteboards.
  if (editor) editor.escapeCancelsEditing = false;

  const rubberband = graph.getPlugin<RubberBandHandler>('RubberBandHandler');
  if (rubberband) rubberband.fadeOut = true;

  const panning = graph.getPlugin<PanningHandler>('PanningHandler')!;
  panning.useLeftButtonForPanning = false;
  panning.ignoreCell = false;

  const selection = graph.getPlugin<SelectionHandler>('SelectionHandler')!;
  selection.guidesEnabled = true;

  const popup = graph.getPlugin<PopupMenuHandler>('PopupMenuHandler');
  if (popup) popup.factoryMethod = null as never;

  const fit = graph.getPlugin<FitPlugin>('fit');
  if (fit) {
    fit.minFitScale = 0.1;
    fit.maxFitScale = 1.5;
  }
}

/** Snaps a point in graph coordinates to the grid. */
export function snapPoint(graph: Graph, x: number, y: number): [number, number] {
  return [graph.snap(x), graph.snap(y)];
}
