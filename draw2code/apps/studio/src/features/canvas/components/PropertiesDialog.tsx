import { useEffect, useRef, useState } from 'react';
import type { CellInfo } from '../controller/CanvasController';
import { MAX_KEY, propertiesToRows, type PropertyRow, rowsToProperties } from '../model/properties';
import type { Properties } from '../model/types';
import { PROVIDERS } from '../providers';
import { Glyph } from './Glyph';

const KIND_NAMES: Record<CellInfo['kind'], string> = {
  icon: 'Resource', group: 'Container', text: 'Text', stroke: 'Ink stroke', edge: 'Link', shape: 'Shape', image: 'Your icon',
};

/** Modal editor for one cell's key-value properties. */
export function PropertiesDialog({ cell, onSave, onClose }: {
  cell: CellInfo;
  onSave(properties: Properties): void;
  onClose(): void;
}) {
  const [rows, setRows] = useState<PropertyRow[]>(() => {
    const r = propertiesToRows(cell.properties);
    return r.length ? [...r, { key: '', value: '' }] : [{ key: '', value: '' }];
  });
  const [errors, setErrors] = useState<Map<number, string>>(new Map());
  const listRef = useRef<HTMLDivElement>(null);
  const focusRow = useRef<number | null>(0);

  useEffect(() => {
    if (focusRow.current === null) return;
    const inputs = listRef.current?.querySelectorAll<HTMLInputElement>('input.prop-key');
    inputs?.[Math.min(focusRow.current, inputs.length - 1)]?.focus();
    focusRow.current = null;
  }, [rows.length]);

  const update = (i: number, patch: Partial<PropertyRow>) => {
    setRows((rs) => {
      const next = rs.map((r, j) => (j === i ? { ...r, ...patch } : r));
      // Keep one empty row at the end to type into.
      const last = next[next.length - 1];
      if (last.key || last.value) next.push({ key: '', value: '' });
      return next;
    });
    if (errors.has(i)) setErrors((e) => { const n = new Map(e); n.delete(i); return n; });
  };

  const remove = (i: number) => {
    setRows((rs) => (rs.length > 1 ? rs.filter((_, j) => j !== i) : [{ key: '', value: '' }]));
    setErrors(new Map());
  };

  const save = () => {
    const result = rowsToProperties(rows);
    if (!result.ok) return setErrors(result.errors);
    onSave(result.properties);
  };

  const filled = rows.filter((r) => r.key.trim() || r.value.trim()).length;
  const where = cell.provider ? ` · ${PROVIDERS[cell.provider].shortTitle}` : '';

  return (
    <div className="modal-backdrop" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal properties-dialog" role="dialog" aria-modal="true" aria-labelledby="props-title"
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key === 'Escape') onClose();
          if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) save();
        }}>
        <header>
          <div>
            <h2 id="props-title">Properties</h2>
            <p>{KIND_NAMES[cell.kind]}{where}{cell.label ? `: ${cell.label}` : ''}</p>
          </div>
          <button className="tool" onClick={onClose} aria-label="Close"><Glyph name="close" /></button>
        </header>
        <div className="prop-head" aria-hidden="true"><span>Key</span><span>Value</span><span /></div>
        <div className="prop-list" ref={listRef}>
          {rows.map((row, i) => (
            <div key={i} className={`prop-row ${errors.has(i) ? 'invalid' : ''}`}>
              <input className="prop-key" placeholder="e.g. instanceType" value={row.key} maxLength={MAX_KEY}
                aria-label={`Key ${i + 1}`} onChange={(e) => update(i, { key: e.target.value })} />
              <input className="prop-value" placeholder="e.g. t3.medium" value={row.value}
                aria-label={`Value ${i + 1}`} onChange={(e) => update(i, { value: e.target.value })}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.ctrlKey && !e.metaKey) {
                    e.preventDefault();
                    focusRow.current = i + 1;
                    if (i === rows.length - 1) setRows((rs) => [...rs, { key: '', value: '' }]);
                    else listRef.current?.querySelectorAll<HTMLInputElement>('input.prop-key')[i + 1]?.focus();
                  }
                }} />
              <button className="tool" title="Remove" aria-label={`Remove property ${i + 1}`}
                disabled={!row.key && !row.value} onClick={() => remove(i)}><Glyph name="trash" size={16} /></button>
              {errors.has(i) && <p className="prop-error" role="alert">{errors.get(i)}</p>}
            </div>
          ))}
        </div>
        <footer>
          <span className="prop-count">{filled} {filled === 1 ? 'property' : 'properties'}</span>
          <button onClick={onClose}>Cancel</button>
          <button className="primary" onClick={save} title="Save (Ctrl+Enter)">Save</button>
        </footer>
      </div>
    </div>
  );
}
