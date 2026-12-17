/**
 * Word wrap for SVG labels. The canvas uses plain SVG text (no HTML labels) so
 * exports and previews stay self-contained; SVG text does not wrap by itself.
 */
export function wrapLabel(text: string, maxChars = 18, maxLines = 3): string {
  const out: string[] = [];
  for (const paragraph of text.split('\n')) {
    let line = '';
    for (const word of paragraph.split(/\s+/).filter(Boolean)) {
      if (!line) line = word;
      else if (line.length + 1 + word.length <= maxChars) line += ` ${word}`;
      else {
        out.push(line);
        line = word;
      }
    }
    out.push(line);
  }
  if (out.length <= maxLines) return out.join('\n');
  const kept = out.slice(0, maxLines);
  kept[maxLines - 1] = `${kept[maxLines - 1].replace(/\s*\S{0,2}$/, '')}…`;
  return kept.join('\n');
}
