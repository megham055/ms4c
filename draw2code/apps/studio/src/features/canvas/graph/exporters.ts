/**
 * Renders the graph to standalone SVG (thumbnails, presentation, export) and PNG.
 * Works from the live SVG DOM that maxGraph already drew, so output matches the canvas.
 */
import type { AbstractGraph } from '@maxgraph/core';
import type { CellRecord } from '../model/types';
import { createGraph } from './createGraph';
import { recordsToGraph, type AssetResolver, type IconResolver } from './serialize';

const SVG_NS = 'http://www.w3.org/2000/svg';
const XLINK_NS = 'http://www.w3.org/1999/xlink';

export interface SvgSnapshot {
  svg: string;
  width: number;
  height: number;
}

/** Clones the drawing (no handles or overlays) cropped to the content bounds. */
export function snapshotSvg(graph: AbstractGraph, padding = 16): SvgSnapshot | null {
  const view = graph.getView();
  const bounds = graph.getGraphBounds();
  const root = (view.getDrawPane() as SVGElement | undefined)?.ownerSVGElement;
  if (!root || bounds.width <= 0 || bounds.height <= 0) return null;

  const clone = root.cloneNode(true) as SVGSVGElement;
  const paneParent = view.getDrawPane().parentNode!;
  const panes = Array.from(paneParent.childNodes);
  const remove = [view.getOverlayPane(), view.getDecoratorPane()].map((p) => panes.indexOf(p));
  const cloneParent = clone.firstElementChild!;
  for (const i of remove.sort((a, b) => b - a)) if (i >= 0) cloneParent.childNodes[i]?.remove();

  // Express the crop in unscaled units so the snapshot does not depend on zoom.
  const s = view.scale;
  const x = bounds.x / s - padding;
  const y = bounds.y / s - padding;
  const width = bounds.width / s + padding * 2;
  const height = bounds.height / s + padding * 2;
  cloneParent.setAttribute('transform', `scale(${1 / s})`);
  clone.removeAttribute('style');
  clone.setAttribute('xmlns', SVG_NS);
  clone.setAttribute('xmlns:xlink', XLINK_NS);
  clone.setAttribute('viewBox', `${x} ${y} ${width} ${height}`);
  clone.setAttribute('width', String(Math.round(width)));
  clone.setAttribute('height', String(Math.round(height)));
  return { svg: new XMLSerializer().serializeToString(clone), width, height };
}

const dataUrlCache = new Map<string, Promise<string>>();

async function toDataUrl(url: string): Promise<string> {
  if (url.startsWith('data:')) return url;
  let p = dataUrlCache.get(url);
  if (!p) {
    p = fetch(url)
      .then((r) => (r.ok ? r.blob() : Promise.reject(new Error(`${r.status} ${url}`))))
      .then(
        (blob) =>
          new Promise<string>((resolve, reject) => {
            const fr = new FileReader();
            fr.onload = () => resolve(String(fr.result));
            fr.onerror = () => reject(fr.error);
            fr.readAsDataURL(blob);
          }),
      );
    dataUrlCache.set(url, p);
  }
  return p;
}

/** Replaces <image> hrefs with data URLs so the SVG is self-contained. */
export async function inlineImages(svg: string): Promise<string> {
  const doc = new DOMParser().parseFromString(svg, 'image/svg+xml');
  const images = Array.from(doc.getElementsByTagNameNS(SVG_NS, 'image'));
  await Promise.all(
    images.map(async (img) => {
      const href = img.getAttribute('href') ?? img.getAttributeNS(XLINK_NS, 'href');
      if (!href) return;
      try {
        const data = await toDataUrl(new URL(href, window.location.href).href);
        img.setAttribute('href', data);
        img.setAttributeNS(XLINK_NS, 'xlink:href', data);
      } catch {
        // Keep the original link if the icon cannot be read.
      }
    }),
  );
  return new XMLSerializer().serializeToString(doc);
}

export async function svgToPng(snapshot: SvgSnapshot, pixelRatio = 2, background = '#FFFFFF'): Promise<Blob> {
  const svg = await inlineImages(snapshot.svg);
  const img = new Image();
  img.decoding = 'async';
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  await img.decode();
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(snapshot.width * pixelRatio);
  canvas.height = Math.ceil(snapshot.height * pixelRatio);
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = background;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('PNG encoding failed'))), 'image/png'),
  );
}

/**
 * Renders records without touching the live canvas, using a hidden graph.
 * Used for presentation slides and for thumbnails of pages not opened yet.
 */
export function renderRecords(records: CellRecord[], resolveIcon: IconResolver, resolveAsset?: AssetResolver): SvgSnapshot | null {
  if (records.length === 0) return null;
  const host = document.createElement('div');
  host.style.cssText = 'position:fixed;left:-20000px;top:0;width:1600px;height:1200px;overflow:hidden;';
  document.body.appendChild(host);
  const graph = createGraph(host);
  try {
    recordsToGraph(graph, records, resolveIcon, resolveAsset);
    return snapshotSvg(graph);
  } finally {
    graph.destroy();
    host.remove();
  }
}
