import { useEffect, useState } from 'react';
import type { SelectionInfo } from '../controller/CanvasController';
import type { EdgeRouting, LinePattern } from '../graph/styles';
import type { Page } from '../model/types';
import { GENERIC_GROUP, type GroupTemplate, PROVIDER_ORDER, PROVIDERS } from '../providers';
import { Glyph } from './Glyph';

interface InspectorProps {
  selection: SelectionInfo;
  page: Page;
  onPageChange(patch: { title?: string; caption?: string }): void;
  onLabel(label: string): void;
  onStyle(patch: Record<string, string | number | boolean | undefined>): void;
  onRouting(r: EdgeRouting): void;
  onPattern(p: LinePattern): void;
  onWrap(t: GroupTemplate): void;
  onFront(): void;
  onBack(): void;
  onDuplicate(): void;
  onDelete(): void;
  onEditProperties(cellId: string): void;
}

const ALL_GROUPS = [...PROVIDER_ORDER.flatMap((p) => PROVIDERS[p].groups), GENERIC_GROUP];

/** Text input that commits on blur or Enter, so typing does not flood undo history. */
function CommitInput({ value, onCommit, multiline, ...rest }: {
  value: string; onCommit(v: string): void; multiline?: boolean; placeholder?: string; 'aria-label'?: string;
}) {
  const [draft, setDraft] = useState(value);
  useEffect(() => setDraft(value), [value]);
  const commit = () => draft !== value && onCommit(draft);
  const common = {
    ...rest,
    value: draft,
    onBlur: commit,
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setDraft(e.target.value),
    onKeyDown: (e: React.KeyboardEvent) => {
      e.stopPropagation();
      if (e.key === 'Enter' && !(multiline && e.shiftKey)) {
        e.preventDefault();
        commit();
      }
    },
  };
  return multiline ? <textarea rows={3} {...common} /> : <input type="text" {...common} />;
}

function ColorField({ label, value, onChange }: { label: string; value?: string; onChange(v: string | undefined): void }) {
  const none = !value || value === 'none';
  return (
    <label className="field color-field">
      <span>{label}</span>
      <input type="color" value={none ? '#ffffff' : value} onChange={(e) => onChange(e.target.value)} />
      <button className={`none-toggle ${none ? 'active' : ''}`} onClick={() => onChange('none')} title="No color">∅</button>
    </label>
  );
}

function Segmented<T extends string>({ value, options, onChange, label }: {
  value?: T; options: Array<[T, string]>; onChange(v: T): void; label: string;
}) {
  return (
    <div className="field">
      <span>{label}</span>
      <div className="segmented" role="radiogroup" aria-label={label}>
        {options.map(([v, text]) => (
          <button key={v} role="radio" aria-checked={value === v} className={value === v ? 'active' : ''}
            onClick={() => onChange(v)}>{text}</button>
        ))}
      </div>
    </div>
  );
}

export function Inspector(p: InspectorProps) {
  const s = p.selection;
  if (s.count === 0) {
    return (
      <aside className="inspector" aria-label="Page">
        <h2><Glyph name="book" size={16} /> Plate</h2>
        <label className="field stacked">
          <span>Title</span>
          <CommitInput value={p.page.title} onCommit={(title) => p.onPageChange({ title })} aria-label="Page title" />
        </label>
        <label className="field stacked">
          <span>Caption</span>
          <CommitInput multiline value={p.page.caption} placeholder="What changes in this picture?"
            onCommit={(caption) => p.onPageChange({ caption })} aria-label="Page caption" />
        </label>
        <div className="hint">
          <p><b>Drag</b> icons from the palette, or click to drop them in the middle.</p>
          <p><b>Link:</b> hover a resource and drag its blue arrow, or use the Link tool (L).</p>
          <p><b>Draw:</b> P pen, M highlighter, E eraser. Hold Space to pan, Ctrl+wheel to zoom.</p>
          <p><b>Series:</b> “Next plate” copies this picture so the next one can evolve it.</p>
        </div>
      </aside>
    );
  }

  const isEdge = s.kind === 'edge';
  const isStroke = s.kind === 'stroke';
  const isText = s.kind === 'text';
  const isShape = s.kind === 'shape';
  const outlined = isEdge || isStroke || isShape || s.kind === 'group';
  return (
    <aside className="inspector" aria-label="Selection">
      <h2>
        {s.count > 1 ? `${s.count} items` : isEdge ? (s.arrow ? 'Arrow' : 'Link') : isStroke ? 'Stroke' : s.kind === 'group' ? 'Container' : isText ? 'Text' : isShape ? 'Shape' : s.kind === 'image' ? 'Your icon' : 'Resource'}
        {s.provider && <span className="badge">{PROVIDERS[s.provider].shortTitle}</span>}
      </h2>

      {s.count === 1 && !isStroke && (
        <label className="field stacked">
          <span>{isEdge ? 'Link label' : 'Label'}</span>
          <CommitInput multiline={isText} value={s.label ?? ''} onCommit={p.onLabel} aria-label="Label" />
        </label>
      )}

      {isEdge && (
        <>
          <Segmented label="Route" value={s.routing} onChange={p.onRouting}
            options={[['orthogonal', 'Square'], ['straight', 'Straight'], ['curved', 'Curved'], ['elbow', 'Elbow']]} />
          <Segmented label="Line" value={s.pattern} onChange={p.onPattern}
            options={[['solid', 'Solid'], ['dashed', 'Dashed'], ['dotted', 'Dotted']]} />
          <Segmented label="Arrows" onChange={(v) => p.onStyle({
              startArrow: v === 'both' ? 'block' : 'none',
              endArrow: v === 'none' ? 'none' : 'block',
            })}
            value={s.startArrow && s.endArrow ? 'both' : s.endArrow ? 'end' : 'none'}
            options={[['end', '→'], ['both', '↔'], ['none', '—']]} />
        </>
      )}

      {outlined && (
        <ColorField label={isStroke ? 'Ink' : 'Line'} value={s.strokeColor} onChange={(v) => p.onStyle({ strokeColor: v })} />
      )}
      {(s.kind === 'group' || isShape) && <ColorField label="Fill" value={s.fillColor} onChange={(v) => p.onStyle({ fillColor: v })} />}
      {!isStroke && <ColorField label="Text" value={s.fontColor} onChange={(v) => p.onStyle({ fontColor: v })} />}
      {outlined && (
        <label className="field">
          <span>Width</span>
          <input type="range" min={1} max={isStroke ? 40 : 8} step={0.5} value={s.strokeWidth ?? 1.5}
            onChange={(e) => p.onStyle({ strokeWidth: Number(e.target.value) })} />
        </label>
      )}
      {(s.kind === 'group' || isShape) && (
        <Segmented label="Border" value={s.pattern} onChange={p.onPattern}
          options={[['solid', 'Solid'], ['dashed', 'Dashed'], ['dotted', 'Dotted']]} />
      )}

      {!isEdge && s.sameParent && (
        <label className="field stacked">
          <span>Wrap in container</span>
          <select value="" onChange={(e) => {
            const t = ALL_GROUPS.find((g) => g.id === e.target.value);
            if (t) p.onWrap(t);
          }}>
            <option value="" disabled>Choose…</option>
            {PROVIDER_ORDER.map((pid) => (
              <optgroup key={pid} label={PROVIDERS[pid].title}>
                {PROVIDERS[pid].groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
              </optgroup>
            ))}
            <option value={GENERIC_GROUP.id}>Plain group</option>
          </select>
        </label>
      )}

      {s.count === 1 && s.id && (
        <section className="props-summary" aria-label="Properties">
          <div className="props-summary-head">
            <span>Properties</span>
            <button onClick={() => p.onEditProperties(s.id!)} title="Edit properties (Alt+Enter, or right-click)">Edit…</button>
          </div>
          {Object.keys(s.properties ?? {}).length === 0 ? (
            <p className="props-empty">None yet. Right-click the object or press Edit to add key-value pairs.</p>
          ) : (
            <dl>
              {Object.entries(s.properties!).map(([k, v]) => (
                <div key={k}><dt>{k}</dt><dd>{v}</dd></div>
              ))}
            </dl>
          )}
        </section>
      )}

      <div className="action-row">
        <button onClick={p.onFront} title="Bring to front"><Glyph name="front" size={16} /> Front</button>
        <button onClick={p.onBack} title="Send to back"><Glyph name="back" size={16} /> Back</button>
        <button onClick={p.onDuplicate} title="Duplicate (Ctrl+D)"><Glyph name="copy" size={16} /> Copy</button>
        <button className="danger" onClick={p.onDelete} title="Delete (Del)"><Glyph name="trash" size={16} /> Delete</button>
      </div>
    </aside>
  );
}
