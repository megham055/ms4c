/**
 * Shows an SVG rendered by the canvas itself (graph/exporters). The markup is
 * produced from our own maxGraph render with plain SVG text labels, never from
 * imported files, which is why it is safe to insert as markup.
 */
export function SvgPreview({ svg, className }: { svg?: string; className?: string }) {
  if (!svg) return <div className={`${className ?? ''} svg-preview empty`} />;
  return <div className={`${className ?? ''} svg-preview`} dangerouslySetInnerHTML={{ __html: svg }} />;
}
