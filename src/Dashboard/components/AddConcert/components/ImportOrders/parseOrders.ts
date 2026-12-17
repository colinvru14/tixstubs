/**
 * Reads the events out of the text of a Ticketmaster "My Tickets → Past Events" page, either printed to
 * PDF or copied and pasted. Each event on that page is laid out as:
 *
 *   ZACH BRYAN - WITH HEAVEN ON TOUR      ← title (sometimes wrapped onto a second line)
 *   Mon • Sep 21, 2026                    ← date
 *   Rogers Centre                         ← venue
 *   ORDER #18-55306/TOR                   ← order number (not kept)
 *   View details
 *
 * with a year heading ("2026") between years. Only the title, date and venue are kept.
 */
export interface OrderRow {
  title: string;
  date: string; // YYYY-MM-DD
  venue: string;
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

/** "Sun • Dec 13, 2026" (also without the dot, or with the month spelled out). */
const DATE_LINE = /^(?:mon|tue|wed|thu|fri|sat|sun)[a-z]*\.?\s*[•·|,-]?\s*([a-z]{3})[a-z]*\.?\s*(\d{1,2})\s*,?\s*(\d{4})$/i;

/** Lines that end the title we're collecting: order numbers, year headings and page furniture. */
const BOUNDARY = new RegExp([
  '^order\\s*#', '^view details$', '^\\d{4}$', '^(upcoming events|past events|my listings)', '^my tickets$',
  '^home\\s*/', '^search$', '^artist, event or venue$', '^[a-z]{2} [a-z]{2}$', 'order older than', 'privacy policy',
].join('|'), 'i');

/** Chrome's print header and footer ("12/16/26, 10:08 PM  Ticketmaster - My Tickets", the page link). */
const PRINT_FURNITURE = /^\d{1,2}\/\d{1,2}\/\d{2,4},?\s+\d{1,2}:\d{2}|^https?:\/\//i;

export function parseOrders(text: string): OrderRow[] {
  const lines = text.split(/\r?\n/)
    .map((l) => l.replace(/\s+/g, ' ').trim())
    .filter((l) => l !== '' && !PRINT_FURNITURE.test(l));

  const rows: OrderRow[] = [];
  let pending: string[] = [];
  for (let i = 0; i < lines.length; i++) {
    const m = DATE_LINE.exec(lines[i]);
    if (m && pending.length) {
      const month = MONTHS.indexOf(m[1].toLowerCase()) + 1;
      const day = Number(m[2]);
      const year = Number(m[3]);
      const valid = month > 0 && day >= 1 && day <= new Date(Date.UTC(year, month, 0)).getUTCDate();
      if (valid) {
        // A title is at most two lines. If the first of two has lower-case letters and the second
        // doesn't, the first is leftover page text rather than the start of the title.
        let titleLines = pending.slice(-2);
        if (titleLines.length === 2 && /[a-z]/.test(titleLines[0]) && !/[a-z]/.test(titleLines[1])) {
          titleLines = titleLines.slice(1);
        }
        const next = lines[i + 1] ?? '';
        const venue = next && !BOUNDARY.test(next) && !DATE_LINE.test(next) ? next : '';
        rows.push({
          title: titleLines.join(' '),
          date: `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`,
          venue,
        });
        pending = [];
        if (venue) i++;
        continue;
      }
    }
    if (BOUNDARY.test(lines[i])) {
      pending = [];
    } else {
      pending.push(lines[i]);
    }
  }

  // Two orders for the same show (bought separately) are one event.
  const seen = new Set<string>();
  return rows.filter((r) => {
    const key = `${r.title.toLowerCase()}|${r.date}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
