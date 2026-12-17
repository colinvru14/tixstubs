/** A piece of text pdf.js found on a page: transform[4] and [5] are its x and y, width its length. */
export interface PdfTextItem {
  str: string;
  transform: number[];
  width: number;
  height: number;
  hasEOL?: boolean;
}

/**
 * Joins pdf.js text pieces into the page's lines. A new line starts where pdf.js says so or where the
 * text moves to another height; within a line, pieces get a space only where there's a gap between
 * them on the page (pdf.js often splits "Montreal," into "Montreal" and ",").
 */
export function textLines(items: PdfTextItem[]): string[] {
  const lines: string[] = [];
  let line = '';
  let lineY: number | null = null;
  let lastEnd: number | null = null;
  const finish = () => {
    if (line.trim()) lines.push(line.trim());
    line = '';
    lineY = null;
    lastEnd = null;
  };
  for (const item of items) {
    const x = item.transform[4];
    const y = item.transform[5];
    if (lineY !== null && Math.abs(y - lineY) > 2) finish();
    if (item.str) {
      if (line && lastEnd !== null && !line.endsWith(' ') && !item.str.startsWith(' ')) {
        const gap = x - lastEnd;
        if (gap > Math.max(1, (item.height || 10) * 0.12)) line += ' ';
      }
      line += item.str;
      lineY = y;
      lastEnd = x + item.width;
    }
    if (item.hasEOL) finish();
  }
  finish();
  return lines;
}
