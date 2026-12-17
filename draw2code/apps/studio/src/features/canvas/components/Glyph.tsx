/** Small stroke icons for the studio chrome (not provider icons). */
const PATHS: Record<string, string> = {
  select: 'M5 3l12 8-5 1.5L9.5 18z',
  hand: 'M8 11V5.5a1.5 1.5 0 013 0V10m0-.5V4.5a1.5 1.5 0 013 0V10m0-3.5a1.5 1.5 0 013 0V13a6 6 0 01-6 6h-1a6 6 0 01-5-2.7L3.6 13a1.5 1.5 0 012.5-1.7L8 13.5',
  link: 'M4 17c4 0 4-10 8-10h5m0 0l-3-3m3 3l-3 3M4 17a1.5 1.5 0 100 .1',
  arrow: 'M5 19L19 5m0 0h-7m7 0v7',
  arrow2: 'M5 19L19 5m0 0h-6m6 0v6M5 19v-6m0 6h6',
  pen: 'M4 20l1-5L15.5 4.5a2.1 2.1 0 013 3L8 18zM13.5 6.5l3 3',
  highlighter: 'M9 15l-3 3H3l2-4m4 1l9.5-9.5a2.1 2.1 0 00-3-3L6 12m3 3l-3-3',
  eraser: 'M8 20h12M4.5 15.5l9-9a2 2 0 012.8 0l2.2 2.2a2 2 0 010 2.8L11 19H7.5z',
  text: 'M5 6V4h14v2M12 4v16m-3 0h6',
  undo: 'M9 14L4 9l5-5M4 9h10.5a5.5 5.5 0 010 11H11',
  redo: 'M15 14l5-5-5-5m5 5H9.5a5.5 5.5 0 000 11H13',
  zoomIn: 'M11 18a7 7 0 100-14 7 7 0 000 14zm5-2l5 5M11 8v6m-3-3h6',
  zoomOut: 'M11 18a7 7 0 100-14 7 7 0 000 14zm5-2l5 5M8 11h6',
  fit: 'M4 9V4h5M20 9V4h-5M4 15v5h5m11-5v5h-5',
  plus: 'M12 5v14M5 12h14',
  copy: 'M8 8h11v11H8zM5 16V5h11',
  trash: 'M4 7h16M10 11v6m4-6v6M6 7l1 13h10l1-13M9 7V4h6v3',
  left: 'M15 6l-6 6 6 6',
  right: 'M9 6l6 6-6 6',
  play: 'M7 5l12 7-12 7z',
  download: 'M12 4v11m0 0l-4-4m4 4l4-4M5 19h14',
  upload: 'M12 16V5m0 0l-4 4m4-4l4 4M5 19h14',
  front: 'M8 8h11v11H8zM5 5h8v3',
  back: 'M5 5h11v11H5zM16 8h3v11H8v-3',
  group: 'M4 4h6M14 4h6v6M20 14v6h-6M10 20H4v-6M4 10V4M9 9h6v6H9z',
  close: 'M6 6l12 12M18 6L6 18',
  search: 'M11 18a7 7 0 100-14 7 7 0 000 14zm5-2l5 5',
  book: 'M4 5a2 2 0 012-2h13v16H6a2 2 0 00-2 2zm0 0v16M8 7h7',
};

export type GlyphName = keyof typeof PATHS;

export function Glyph({ name, size = 18 }: { name: GlyphName; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.7}
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={PATHS[name]} />
    </svg>
  );
}
