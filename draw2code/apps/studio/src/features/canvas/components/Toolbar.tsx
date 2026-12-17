import type { Tool } from '../controller/CanvasController';
import type { PenOptions } from '../graph/styles';
import { Glyph, type GlyphName } from './Glyph';

const TOOLS: Array<{ tool: Tool; glyph: GlyphName; label: string; key: string }> = [
  { tool: 'select', glyph: 'select', label: 'Select and move', key: 'V' },
  { tool: 'hand', glyph: 'hand', label: 'Pan (or hold Space)', key: 'H' },
  { tool: 'link', glyph: 'link', label: 'Link resources', key: 'L' },
  { tool: 'arrow', glyph: 'arrow', label: 'Arrow: drag to draw, Shift for straight angles', key: 'A' },
  { tool: 'arrow2', glyph: 'arrow2', label: 'Double arrow: drag to draw, Shift for straight angles', key: 'D' },
  { tool: 'pen', glyph: 'pen', label: 'Pen', key: 'P' },
  { tool: 'highlighter', glyph: 'highlighter', label: 'Highlighter', key: 'M' },
  { tool: 'eraser', glyph: 'eraser', label: 'Eraser (strokes only)', key: 'E' },
  { tool: 'text', glyph: 'text', label: 'Text', key: 'T' },
];

export const INK_COLORS = ['#2B4C7E', '#1F2933', '#C0392B', '#2E8B57', '#8E6CC0', '#E67E22', '#F6C945', '#7FB3D5'];

interface ToolbarProps {
  tool: Tool;
  pen: PenOptions;
  zoom: number;
  canUndo: boolean;
  canRedo: boolean;
  onTool(tool: Tool): void;
  onPen(pen: PenOptions): void;
  onUndo(): void;
  onRedo(): void;
  onZoomIn(): void;
  onZoomOut(): void;
  onZoomReset(): void;
  onFit(): void;
}

export function Toolbar(p: ToolbarProps) {
  const inking = p.tool === 'pen' || p.tool === 'highlighter';
  return (
    <div className="toolbar" role="toolbar" aria-label="Canvas tools">
      <div className="tool-group">
        {TOOLS.map((t) => (
          <button key={t.tool} className={`tool ${p.tool === t.tool ? 'active' : ''}`} aria-pressed={p.tool === t.tool}
            title={`${t.label} (${t.key})`} onClick={() => p.onTool(t.tool)} data-tool={t.tool}>
            <Glyph name={t.glyph} />
          </button>
        ))}
      </div>

      {inking && (
        <div className="tool-group ink-options" aria-label="Ink">
          {INK_COLORS.map((c) => (
            <button key={c} className={`swatch ${p.pen.color === c ? 'active' : ''}`} style={{ background: c }}
              title={c} aria-label={`Ink ${c}`} onClick={() => p.onPen({ ...p.pen, color: c })} />
          ))}
          <input type="color" value={p.pen.color} title="Custom color"
            onChange={(e) => p.onPen({ ...p.pen, color: e.target.value })} />
          <label className="width-control" title="Stroke width">
            <input type="range" min={1} max={p.tool === 'highlighter' ? 40 : 16} value={p.pen.width}
              onChange={(e) => p.onPen({ ...p.pen, width: Number(e.target.value) })} />
            <span>{p.pen.width}px</span>
          </label>
        </div>
      )}

      <div className="tool-group">
        <button className="tool" title="Undo (Ctrl+Z)" disabled={!p.canUndo} onClick={p.onUndo}><Glyph name="undo" /></button>
        <button className="tool" title="Redo (Ctrl+Shift+Z)" disabled={!p.canRedo} onClick={p.onRedo}><Glyph name="redo" /></button>
      </div>

      <div className="tool-group zoom">
        <button className="tool" title="Zoom out (Ctrl -)" onClick={p.onZoomOut}><Glyph name="zoomOut" /></button>
        <button className="zoom-value" title="Actual size (Ctrl 0)" onClick={p.onZoomReset}>{Math.round(p.zoom * 100)}%</button>
        <button className="tool" title="Zoom in (Ctrl +)" onClick={p.onZoomIn}><Glyph name="zoomIn" /></button>
        <button className="tool" title="Fit to content (Shift 1)" onClick={p.onFit}><Glyph name="fit" /></button>
      </div>
    </div>
  );
}
