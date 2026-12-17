import { PdfTextItem, textLines } from './textLines';

/**
 * Extracts the text of a PDF in the browser with pdf.js, one line per line of the page. The file never
 * leaves the device. pdf.js is loaded only when someone imports a PDF, so it doesn't slow the app down.
 */
export async function pdfText(file: File): Promise<string> {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf');
  // Run pdf.js on the page instead of a separate worker file, so there's no extra file to host.
  await import('pdfjs-dist/legacy/build/pdf.worker.entry');

  const data = new Uint8Array(await file.arrayBuffer());
  // isEvalSupported: false stops a crafted PDF from running code through its fonts (CVE-2024-4367).
  const pdf = await pdfjs.getDocument({ data, isEvalSupported: false }).promise;
  const lines: string[] = [];
  for (let n = 1; n <= pdf.numPages; n++) {
    const page = await pdf.getPage(n);
    const content = await page.getTextContent();
    // Text pieces have a str; the rest are marked-content markers with no text.
    lines.push(...textLines(content.items.filter((item) => 'str' in item) as PdfTextItem[]));
  }
  await pdf.destroy();
  return lines.join('\n');
}
