import { describe, expect, it } from 'vitest';
import { parseProperties, propertiesToRows, rowsToProperties } from '../../src/features/canvas/model/properties';

describe('key-value properties', () => {
  it('turns rows into properties, trimming keys and dropping blank rows', () => {
    const r = rowsToProperties([
      { key: ' instanceType ', value: 't3.medium' },
      { key: '', value: '' },
      { key: 'owner', value: 'platform team' },
    ]);
    expect(r).toEqual({ ok: true, properties: { instanceType: 't3.medium', owner: 'platform team' } });
  });

  it('keeps empty values for a named key', () => {
    expect(rowsToProperties([{ key: 'tag', value: '' }])).toEqual({ ok: true, properties: { tag: '' } });
  });

  it('reports a value without a key and duplicate keys against their rows', () => {
    const r = rowsToProperties([
      { key: 'env', value: 'prod' },
      { key: '', value: 'orphan' },
      { key: 'ENV', value: 'dev' },
    ]);
    expect(r.ok).toBe(false);
    if (!r.ok) expect([...r.errors.keys()]).toEqual([1, 2]);
  });

  it('round-trips through editor rows in order', () => {
    const props = { b: '2', a: '1' };
    expect(rowsToProperties(propertiesToRows(props))).toEqual({ ok: true, properties: props });
    expect(Object.keys(props)).toEqual(['b', 'a']);
  });

  it('accepts only string values from imported files', () => {
    expect(parseProperties({ a: '1', b: 2, c: { x: 1 }, '': 'x' })).toEqual({ a: '1' });
    expect(parseProperties(['a'])).toBeUndefined();
    expect(parseProperties(null)).toBeUndefined();
  });
});
