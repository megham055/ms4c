/**
 * Turns a user's file or URL into an ImageAsset the canvas can store:
 * SVG is sanitized, raster images are re-encoded at icon size (which also
 * strips anything but pixels), and everything becomes a base64 data URL so
 * the book stays self-contained and never loads from third-party hosts later.
 */
import { assetName, isImageDataUrl, MAX_ASSET_BYTES } from '../model/assets';
import { newId, nowIso } from '../model/ids';
import type { ImageAsset } from '../model/types';

export class IconImportError extends Error {}

/** Largest file read at all, before downscaling. */
const MAX_INPUT_BYTES = 8 * 1024 * 1024;
/** Raster icons are stored at most this many pixels on the long side. */
const RASTER_MAX = 256;

const RASTER_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/gif']);
export const ACCEPTED_TYPES = 'image/svg+xml,.svg,image/png,image/jpeg,image/webp,image/gif';

const SVG_NS = 'http://www.w3.org/2000/svg';
const DROP_ELEMENTS = new Set([
  'script', 'foreignobject', 'iframe', 'embed', 'object', 'audio', 'video', 'canvas',
  'set', 'animate', 'animatemotion', 'animatetransform', 'handler', 'listener',
]);

function isSvg(type: string, name: string): boolean {
  return type === 'image/svg+xml' || /\.svg$/i.test(name);
}

/**
 * Removes anything active from an SVG: scripts, embedded HTML, animation that
 * can rewrite links, event handlers, and links other than in-document ones or
 * embedded images. Throws if the text is not an SVG document.
 */
export function sanitizeSvg(text: string): string {
  const doc = new DOMParser().parseFromString(text, 'image/svg+xml');
  const root = doc.documentElement;
  if (doc.getElementsByTagName('parsererror').length || root.localName !== 'svg') {
    throw new IconImportError('That file is not a valid SVG image.');
  }
  for (const el of Array.from(root.querySelectorAll('*')).concat(root)) {
    if (DROP_ELEMENTS.has(el.localName.toLowerCase())) {
      el.remove();
      continue;
    }
    for (const attr of Array.from(el.attributes)) {
      const name = attr.name.toLowerCase();
      const value = attr.value.trim().toLowerCase();
      if (name.startsWith('on')) el.removeAttribute(attr.name);
      else if ((name === 'href' || name === 'xlink:href') && !(value.startsWith('#') || value.startsWith('data:image/'))) {
        el.removeAttribute(attr.name);
      } else if (name === 'style' && /url\s*\(\s*['"]?\s*(?!#)/.test(value)) el.removeAttribute(attr.name);
    }
    if (el.localName === 'style') el.textContent = (el.textContent ?? '').replace(/@import[^;]*;?/gi, '');
  }
  if (!root.getAttribute('xmlns')) root.setAttribute('xmlns', SVG_NS);
  // Without a viewBox the picture cannot scale to the icon box.
  if (!root.getAttribute('viewBox')) {
    const w = parseFloat(root.getAttribute('width') ?? '');
    const h = parseFloat(root.getAttribute('height') ?? '');
    if (w > 0 && h > 0) root.setAttribute('viewBox', `0 0 ${w} ${h}`);
  }
  return new XMLSerializer().serializeToString(root);
}

function utf8Base64(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

async function rasterToDataUrl(blob: Blob): Promise<string> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(blob);
  } catch {
    throw new IconImportError('That image could not be read. Try a PNG, JPEG, WebP, GIF or SVG file.');
  }
  const scale = Math.min(1, RASTER_MAX / Math.max(bitmap.width, bitmap.height));
  const w = Math.max(1, Math.round(bitmap.width * scale));
  const h = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(bitmap, 0, 0, w, h);
  bitmap.close();
  let data = canvas.toDataURL('image/png');
  if (data.length > MAX_ASSET_BYTES * 1.33) data = canvas.toDataURL('image/webp', 0.85);
  return data;
}

/** Reads one image into an asset (not yet added to a book). */
export async function iconFromBlob(blob: Blob, source: string): Promise<ImageAsset> {
  if (blob.size > MAX_INPUT_BYTES) throw new IconImportError('That image is larger than 8 MB.');
  const type = blob.type.toLowerCase();
  let data: string;
  if (isSvg(type, source)) {
    const svg = sanitizeSvg(await blob.text());
    data = `data:image/svg+xml;base64,${utf8Base64(svg)}`;
  } else if (RASTER_TYPES.has(type) || /\.(png|jpe?g|webp|gif)$/i.test(source)) {
    data = await rasterToDataUrl(blob);
  } else {
    throw new IconImportError('Only PNG, JPEG, WebP, GIF and SVG images can be added.');
  }
  if (!isImageDataUrl(data)) {
    throw new IconImportError(`That icon is still over ${Math.round(MAX_ASSET_BYTES / 1024)} KB; simplify or shrink it first.`);
  }
  return { id: newId('a'), name: assetName(source), data, source, addedAt: nowIso() };
}

/**
 * Downloads an icon once from a web address the user typed. The request
 * carries no cookies or referrer; the site has to allow cross-origin reads.
 */
export async function iconFromUrl(input: string): Promise<ImageAsset> {
  let url: URL;
  try {
    url = new URL(input.trim());
  } catch {
    throw new IconImportError('That is not a web address.');
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') throw new IconImportError('Use an http or https address.');
  let res: Response;
  try {
    res = await fetch(url, { mode: 'cors', credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store' });
  } catch {
    throw new IconImportError(
      'That site does not let other pages read its images. Download the file and add it with “Upload” instead.',
    );
  }
  if (!res.ok) throw new IconImportError(`The site answered ${res.status}.`);
  const declared = Number(res.headers.get('content-length') ?? 0);
  if (declared > MAX_INPUT_BYTES) throw new IconImportError('That image is larger than 8 MB.');
  const blob = await res.blob();
  return iconFromBlob(blob, url.href);
}
