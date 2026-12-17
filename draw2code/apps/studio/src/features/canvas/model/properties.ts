/** Validation and normalization for user-entered key-value properties. */
import type { Properties } from './types';

export const MAX_KEY = 64;
export const MAX_VALUE = 2000;
export const MAX_PROPERTIES = 100;

export interface PropertyRow {
  key: string;
  value: string;
}

export type RowsResult = { ok: true; properties: Properties } | { ok: false; errors: Map<number, string> };

/**
 * Turns editor rows into properties. Blank rows are dropped; keys are trimmed;
 * a value without a key, a duplicate key, or an over-long entry is an error
 * reported against its row index.
 */
export function rowsToProperties(rows: PropertyRow[]): RowsResult {
  const errors = new Map<number, string>();
  const out: Properties = {};
  const seen = new Map<string, number>();
  rows.forEach((row, i) => {
    const key = row.key.trim();
    const value = row.value;
    if (!key && !value.trim()) return;
    if (!key) return void errors.set(i, 'Add a key for this value');
    if (key.length > MAX_KEY) return void errors.set(i, `Keys are at most ${MAX_KEY} characters`);
    if (value.length > MAX_VALUE) return void errors.set(i, `Values are at most ${MAX_VALUE} characters`);
    const lower = key.toLowerCase();
    if (seen.has(lower)) return void errors.set(i, `“${key}” is already used above`);
    seen.set(lower, i);
    out[key] = value;
  });
  if (Object.keys(out).length > MAX_PROPERTIES) errors.set(rows.length - 1, `At most ${MAX_PROPERTIES} properties`);
  return errors.size ? { ok: false, errors } : { ok: true, properties: out };
}

export function propertiesToRows(props: Properties | undefined): PropertyRow[] {
  return Object.entries(props ?? {}).map(([key, value]) => ({ key, value }));
}

/** Accepts only a plain object of string values (for imported files). */
export function parseProperties(raw: unknown): Properties | undefined {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return undefined;
  const out: Properties = {};
  for (const [k, v] of Object.entries(raw)) {
    if (typeof v === 'string' && k.trim() && k.length <= MAX_KEY && v.length <= MAX_VALUE) out[k] = v;
  }
  return Object.keys(out).length ? out : undefined;
}

export const hasProperties = (p: Properties | undefined): boolean => Boolean(p && Object.keys(p).length);
