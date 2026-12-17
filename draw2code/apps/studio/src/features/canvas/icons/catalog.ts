/**
 * Icon catalog: reads the manifests written by scripts/icons/fetch_icons.py
 * from /icons/<provider>/manifest.json and offers lookup and search.
 */
import type { ProviderId } from '../model/types';

export const ICON_BASE = '/icons';

export interface IconInfo {
  id: string;
  name: string;
  kind: 'service' | 'resource' | 'group' | 'category' | 'product';
  path: string;
}

export interface IconCategory {
  id: string;
  name: string;
  icons: IconInfo[];
}

export interface ProviderManifest {
  provider: ProviderId;
  title: string;
  fetchedAt: string;
  sources: string[];
  license: { url: string; note: string };
  count: number;
  categories: IconCategory[];
}

export interface IconIndex {
  providers: Array<{ id: ProviderId; title: string; count: number; manifest: string }>;
}

export function iconUrl(provider: ProviderId, path: string): string {
  return `${ICON_BASE}/${provider}/${path}`;
}

export class IconCatalog {
  private readonly byId = new Map<string, IconInfo>();

  constructor(readonly manifests: Partial<Record<ProviderId, ProviderManifest>>) {
    for (const m of Object.values(manifests)) {
      if (!m) continue;
      for (const c of m.categories) for (const i of c.icons) this.byId.set(`${m.provider}:${i.id}`, i);
    }
  }

  get providers(): ProviderId[] {
    return (Object.keys(this.manifests) as ProviderId[]).filter((p) => this.manifests[p]);
  }

  get(provider: ProviderId, iconId: string): IconInfo | undefined {
    return this.byId.get(`${provider}:${iconId}`);
  }

  url(provider: ProviderId, iconId: string): string | undefined {
    const icon = this.get(provider, iconId);
    return icon ? iconUrl(provider, icon.path) : undefined;
  }

  /**
   * Case-insensitive search over icon and category names. All words must match;
   * results whose name starts with the query rank first.
   */
  search(provider: ProviderId, query: string): IconCategory[] {
    const m = this.manifests[provider];
    if (!m) return [];
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    if (words.length === 0) return m.categories;
    const q = words.join(' ');
    const scored: Array<{ cat: IconCategory; best: number }> = [];
    for (const c of m.categories) {
      const cat = c.name.toLowerCase();
      const hits = c.icons
        .map((i) => ({ i, score: matchScore(i.name.toLowerCase(), cat, words, q) }))
        .filter((h) => h.score < Infinity)
        .sort((a, b) => a.score - b.score || a.i.name.localeCompare(b.i.name));
      if (hits.length) scored.push({ cat: { ...c, icons: hits.map((h) => h.i) }, best: hits[0].score });
    }
    // Categories holding the strongest matches come first; ties keep manifest order.
    return scored.sort((a, b) => a.best - b.best).map((s) => s.cat);
  }
}

/**
 * Lower is better: 0 name starts with the query, 1 every word starts a word of
 * the name, 2 every word appears in the name, 3 matches only via the category.
 */
export function matchScore(name: string, category: string, words: string[], query: string): number {
  if (name.startsWith(query)) return 0;
  const nameWords = name.split(/[\s()/-]+/);
  if (words.every((w) => nameWords.some((n) => n.startsWith(w)))) return 1;
  if (words.every((w) => name.includes(w))) return 2;
  const hay = `${name} ${category}`;
  return words.every((w) => hay.includes(w)) ? 3 : Infinity;
}

export async function loadCatalog(fetchFn: typeof fetch = fetch): Promise<IconCatalog> {
  const res = await fetchFn(`${ICON_BASE}/index.json`);
  if (!res.ok) return new IconCatalog({});
  const index = (await res.json()) as IconIndex;
  const entries = await Promise.all(
    index.providers.map(async (p) => {
      const r = await fetchFn(`${ICON_BASE}/${p.manifest}`);
      return r.ok ? ([p.id, (await r.json()) as ProviderManifest] as const) : null;
    }),
  );
  return new IconCatalog(Object.fromEntries(entries.filter((e) => e !== null)));
}
