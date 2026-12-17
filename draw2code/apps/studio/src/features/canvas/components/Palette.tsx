import { memo, useMemo, useRef, useState } from 'react';
import type { IconCatalog, IconCategory } from '../icons/catalog';
import { iconUrl } from '../icons/catalog';
import type { ImageAsset, ProviderId, ShapeId } from '../model/types';
import { ACCEPTED_TYPES } from '../icons/importIcon';
import { searchShapes } from '../shapes';
import { GENERIC_GROUP, type GroupTemplate, PROVIDER_ORDER, PROVIDERS } from '../providers';
import type { PaletteItem } from '../controller/CanvasController';
import { consumeDragClick } from './paletteDrag';
import { Glyph } from './Glyph';

type Tab = ProviderId | 'general';

interface PaletteProps {
  catalog: IconCatalog | null;
  /** The book's third-party icons, newest last. */
  assets: ImageAsset[];
  onAddIcon(provider: ProviderId, iconId: string): void;
  onAddGroup(template: GroupTemplate): void;
  onAddShape(shape: ShapeId): void;
  onAddImage(assetId: string): void;
  onImportFiles(files: File[]): void;
  /** Resolves when the URL was read (or failed, with the reason already shown). */
  onImportUrl(url: string): Promise<boolean>;
  onRemoveAsset(assetId: string): void;
  /** Starts a drag towards the canvas; a plain click still adds at the center. */
  onDragStart(e: React.PointerEvent, item: PaletteItem, label: string, image?: string): void;
}

/** Runs `fn` for a real click, not for the click that ends a drag. */
const onRealClick = (fn: () => void) => () => {
  if (!consumeDragClick()) fn();
};

export function Palette(props: PaletteProps) {
  const [tab, setTab] = useState<Tab>('aws');
  const [query, setQuery] = useState('');
  // Each tab searches its own set, so a query does not carry over.
  const openTab = (t: Tab) => {
    setTab(t);
    setQuery('');
  };
  return (
    <aside className="palette" aria-label="Icon palette">
      <div className="palette-tabs" role="tablist">
        {PROVIDER_ORDER.map((p) => (
          <button key={p} role="tab" aria-selected={p === tab} className={p === tab ? 'active' : ''}
            style={{ '--accent': PROVIDERS[p].accent } as React.CSSProperties} onClick={() => openTab(p)}>
            {PROVIDERS[p].shortTitle}
            <small>{props.catalog?.manifests[p]?.count ?? 0}</small>
          </button>
        ))}
        <button role="tab" aria-selected={tab === 'general'} className={tab === 'general' ? 'active' : ''}
          style={{ '--accent': '#5B6B7F' } as React.CSSProperties} onClick={() => openTab('general')}
          title="Generic shapes and your own icons">
          Shapes
        </button>
      </div>
      <label className="palette-search">
        <Glyph name="search" size={16} />
        <input type="search" value={query} onChange={(e) => setQuery(e.target.value)}
          placeholder={tab === 'general' ? 'Search shapes and your icons' : `Search ${PROVIDERS[tab].shortTitle} icons`} />
      </label>
      {tab === 'general'
        ? <GeneralPanel {...props} query={query} />
        : <ProviderPanel {...props} provider={tab} query={query} />}
    </aside>
  );
}

function ProviderPanel({ catalog, onAddIcon, onAddGroup, onDragStart, provider, query }:
  PaletteProps & { provider: ProviderId; query: string }) {
  const categories = useMemo(() => catalog?.search(provider, query) ?? [], [catalog, provider, query]);
  const manifest = catalog?.manifests[provider];
  const def = PROVIDERS[provider];
  const groups = [...def.groups, GENERIC_GROUP];
  const total = categories.reduce((n, c) => n + c.icons.length, 0);

  return (
    <>
      <div className="palette-scroll">
        {!query && (
          <section className="palette-groups">
            <h3>Containers</h3>
            <div className="group-chips">
              {groups.map((t) => (
                <button key={t.id} className="group-chip" title={`Drag or click to add a ${t.name}`}
                  style={{ borderColor: t.strokeColor, color: t.fontColor, borderStyle: t.dashed ? 'dashed' : 'solid',
                    background: t.fillColor === 'none' ? 'transparent' : t.fillColor }}
                  onPointerDown={(e) => onDragStart(e, { type: 'group', template: t }, t.name,
                    t.iconId ? catalog?.url(t.provider, t.iconId) : undefined)}
                  onClick={onRealClick(() => onAddGroup(t))}>
                  {t.iconId && catalog?.url(t.provider, t.iconId) && (
                    <img src={catalog.url(t.provider, t.iconId)} alt="" draggable={false} />
                  )}
                  {t.name}
                </button>
              ))}
            </div>
          </section>
        )}

        {!catalog && <p className="palette-note">Loading icons…</p>}
        {catalog && !manifest && (
          <p className="palette-note">
            No {def.shortTitle} icons yet. Run <code>pnpm icons</code> in apps/studio to download the official set.
          </p>
        )}
        {manifest && total === 0 && <p className="palette-note">No icons match “{query}”.</p>}

        {categories.map((c, i) => (
          <CategoryBlock key={`${provider}:${c.id}`} provider={provider} category={c}
            open={Boolean(query) || i < 2} onAdd={onAddIcon} onDragStart={onDragStart} />
        ))}
      </div>

      {manifest && (
        <footer className="palette-footer">
          {total} icons · <a href={manifest.license.url} target="_blank" rel="noreferrer">{def.title} icon terms</a>
        </footer>
      )}
    </>
  );
}

/** Generic shapes plus the user's own icons: none belongs to a cloud, so all go anywhere. */
function GeneralPanel({ assets, onAddShape, onAddImage, onImportFiles, onImportUrl, onRemoveAsset, onDragStart, query }:
  PaletteProps & { query: string }) {
  const shapes = useMemo(() => searchShapes(query), [query]);
  const q = query.trim().toLowerCase();
  const mine = q ? assets.filter((a) => a.name.toLowerCase().includes(q)) : assets;
  const fileRef = useRef<HTMLInputElement>(null);
  const [url, setUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const [dropping, setDropping] = useState(false);

  const submitUrl = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!url.trim() || busy) return;
    setBusy(true);
    try {
      if (await onImportUrl(url)) setUrl('');
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <div className="palette-scroll">
        <section className="palette-category" aria-label="Shapes">
          <h3>Shapes <small>can go anywhere, inside any cloud too</small></h3>
          {shapes.length === 0 && <p className="palette-note">No shapes match “{query}”.</p>}
          <div className="icon-grid">
            {shapes.map((s) => (
              <button key={s.id} className="icon-tile shape-tile" title={`${s.name}: drag onto the canvas, or click`}
                data-shape={s.id}
                onPointerDown={(e) => onDragStart(e, { type: 'shape', shape: s.id }, s.name, shapePreviewUrl(s.preview))}
                onClick={onRealClick(() => onAddShape(s.id))}>
                <svg viewBox="0 0 24 24" width="36" height="36" aria-hidden="true">
                  <path d={s.preview} fill="#FFFFFF" stroke="#4A5568" strokeWidth="1.3" strokeLinejoin="round" />
                </svg>
                <span>{s.name}</span>
              </button>
            ))}
          </div>
        </section>

        <section className={`palette-category my-icons ${dropping ? 'dropping' : ''}`} aria-label="Your icons"
          onDragOver={(e) => { if (e.dataTransfer.types.includes('Files')) { e.preventDefault(); setDropping(true); } }}
          onDragLeave={() => setDropping(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDropping(false);
            const files = Array.from(e.dataTransfer.files);
            if (files.length) onImportFiles(files);
          }}>
          <h3>Your icons <small>third-party or your own</small></h3>
          <div className="import-row">
            <button className="import-button" onClick={() => fileRef.current?.click()}
              title="Add SVG, PNG, JPEG, WebP or GIF files">
              <Glyph name="upload" size={16} /> Upload…
            </button>
            <input ref={fileRef} type="file" accept={ACCEPTED_TYPES} multiple hidden data-testid="icon-upload"
              onChange={(e) => {
                const files = Array.from(e.target.files ?? []);
                e.target.value = '';
                if (files.length) onImportFiles(files);
              }} />
          </div>
          <form className="import-url" onSubmit={submitUrl}>
            <input type="url" placeholder="or paste an image URL" value={url} aria-label="Icon URL"
              onChange={(e) => setUrl(e.target.value)} />
            <button type="submit" disabled={busy || !url.trim()}>{busy ? '…' : 'Add'}</button>
          </form>
          {assets.length === 0 ? (
            <p className="palette-note">
              Add any vendor's icon (Kubernetes, GitHub, Datadog…) or your own. You can also drop image files here or
              straight onto the canvas. They are saved inside this series.
            </p>
          ) : mine.length === 0 ? (
            <p className="palette-note">None of your icons match “{query}”.</p>
          ) : (
            <div className="icon-grid">
              {mine.map((a) => (
                <div key={a.id} className="asset-tile">
                  <button className="icon-tile" title={`${a.name}: drag onto the canvas, or click`}
                    onPointerDown={(e) => onDragStart(e, { type: 'image', assetId: a.id }, a.name, a.data)}
                    onClick={onRealClick(() => onAddImage(a.id))}>
                    <img src={a.data} alt="" draggable={false} />
                    <span>{a.name}</span>
                  </button>
                  <button className="asset-remove" title={`Remove “${a.name}” from your icons`}
                    aria-label={`Remove ${a.name}`} onClick={() => onRemoveAsset(a.id)}>
                    <Glyph name="close" size={12} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
      <footer className="palette-footer">
        {shapes.length} shapes · {assets.length} of your icons
      </footer>
    </>
  );
}

/** The palette tile drawing as an image for the drag ghost. */
function shapePreviewUrl(path: string): string {
  return 'data:image/svg+xml;utf8,' + encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="${path}" fill="#fff" stroke="#4A5568" stroke-width="1.3" stroke-linejoin="round"/></svg>`,
  );
}

const CategoryBlock = memo(function CategoryBlock({ provider, category, open, onAdd, onDragStart }: {
  provider: ProviderId;
  category: IconCategory;
  open: boolean;
  onAdd(provider: ProviderId, iconId: string): void;
  onDragStart: PaletteProps['onDragStart'];
}) {
  const [expanded, setExpanded] = useState(open);
  const isOpen = open || expanded;
  return (
    <section className="palette-category">
      <button className="category-head" aria-expanded={isOpen} onClick={() => setExpanded(!isOpen)}>
        <span>{category.name}</span>
        <small>{category.icons.length}</small>
      </button>
      {isOpen && (
        <div className="icon-grid">
          {category.icons.map((icon) => (
            <button key={icon.id} className="icon-tile" title={`${icon.name}: drag onto the canvas, or click`}
              onPointerDown={(e) => onDragStart(e, { type: 'icon', provider, iconId: icon.id }, icon.name,
                iconUrl(provider, icon.path))}
              onClick={onRealClick(() => onAdd(provider, icon.id))}>
              <img src={iconUrl(provider, icon.path)} alt="" loading="lazy" draggable={false} />
              <span>{icon.name}</span>
            </button>
          ))}
        </div>
      )}
    </section>
  );
});
