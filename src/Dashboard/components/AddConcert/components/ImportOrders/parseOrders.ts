/**
 * Reads the events out of the text of a ticket site's order history, printed to PDF or copied and
 * pasted: Ticketmaster's "My Tickets → Past Events" page or StubHub's "My Tickets → Orders" page.
 *
 * Ticketmaster lays out each event as:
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
  /** When the page names the city (StubHub does), so the server doesn't need to look it up. */
  city?: string;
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
  const rows = lines.some((l) => STUBHUB_ORDER.test(l)) ? parseStubHub(lines) : parseTicketmaster(lines);
  return dedupe(rows);
}

/** Rows from several files (both sites, or several pages) as one list, each show once. */
export function mergeOrders(lists: OrderRow[][]): OrderRow[] {
  return dedupe(lists.flat());
}

/** Two orders for the same show (bought separately) are one event. */
function dedupe(rows: OrderRow[]): OrderRow[] {
  const seen = new Set<string>();
  return rows.filter((r) => {
    const key = `${r.title.toLowerCase()}|${r.date}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function isoDate(year: number, month: number, day: number): string | null {
  if (month < 1 || month > 12 || day < 1 || day > new Date(Date.UTC(year, month, 0)).getUTCDate()) return null;
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function parseTicketmaster(lines: string[]): OrderRow[] {
  const rows: OrderRow[] = [];
  let pending: string[] = [];
  for (let i = 0; i < lines.length; i++) {
    const m = DATE_LINE.exec(lines[i]);
    if (m && pending.length) {
      const date = isoDate(Number(m[3]), MONTHS.indexOf(m[1].toLowerCase()) + 1, Number(m[2]));
      if (date) {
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
          date,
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

  return rows;
}

/**
 * StubHub lays out each order as:
 *
 *   ORDER NUMBER: 658650818 Ended
 *   SUN
 *   Nov 1,
 *   2026                                   ← can land after the venue when the order spans pages
 *   Blue October                           ← title (sometimes two lines)
 *   8:00 PM (event local time) at
 *   MTELUS, Montreal                       ← venue, city (sometimes two lines)
 *   Section Balcon | Row B | Seats 23-23 Show more
 */
const STUBHUB_ORDER = /^order number:?\s*\d+/i;
const STUBHUB_END = /^missing tickets\?/i;
const STUBHUB_FURNITURE = /^(buy sell my tickets|orders$|current past$)/i;
const MONTH_DAY = /^([a-z]{3})[a-z]*\.?\s+(\d{1,2}),?(?:\s+(\d{4}))?$/i;
const TIME_AT = /\(event local time\)\s*at$|^\d{1,2}:\d{2}\s*[ap]\.?m\.?\b.*\sat$/i;
const SEATS = /^(?:(\d{4})\s+)?section\b|show more$/i;

function parseStubHub(lines: string[]): OrderRow[] {
  const found: { title: string; month: number; day: number; year: number | null; venue: string; city: string }[] = [];
  let block: string[] | null = null;
  const blocks: string[][] = [];
  for (const line of lines) {
    if (STUBHUB_END.test(line)) break;
    if (STUBHUB_ORDER.test(line)) {
      block = [];
      blocks.push(block);
    } else if (block && !STUBHUB_FURNITURE.test(line)) {
      block.push(line);
    }
  }

  for (const b of blocks) {
    const dateAt = b.findIndex((l) => MONTH_DAY.test(l));
    const timeAt = b.findIndex((l, i) => i > dateAt && TIME_AT.test(l));
    if (dateAt < 0 || timeAt < 0) continue;
    const m = MONTH_DAY.exec(b[dateAt])!;
    const month = MONTHS.indexOf(m[1].toLowerCase()) + 1;
    let year = m[3] ? Number(m[3]) : null;
    let titleStart = dateAt + 1;
    if (year === null && /^\d{4}$/.test(b[dateAt + 1] ?? '')) {
      year = Number(b[dateAt + 1]);
      titleStart++;
    }
    if (year === null) {
      const later = b.slice(timeAt + 1).map((l) => /^(\d{4})(\s+section\b|$)/i.exec(l)).find(Boolean);
      if (later) year = Number(later[1]);
    }
    const seatsAt = b.findIndex((l, i) => i > timeAt && SEATS.test(l));
    const place = b.slice(timeAt + 1, seatsAt < 0 ? undefined : seatsAt).join(' ');
    const comma = place.lastIndexOf(', ');
    const venue = (comma < 0 ? place : place.slice(0, comma))
      .replace(/\s*\([^)]*\)/g, '')   // "(formerly Rideau Carleton Casino)"
      .replace(/\s+-\s+.*$/, '')       // "Hard Rock Hotel & Casino Ottawa - Complex"
      .trim();
    found.push({
      title: b.slice(titleStart, timeAt).join(' '),
      month,
      day: Number(m[2]),
      year,
      venue,
      city: comma < 0 ? '' : place.slice(comma + 2).trim(),
    });
  }

  // A missing year: orders are listed newest first, so take the neighbour's, a year earlier if the
  // month is later than the newer order's.
  found.forEach((f, i) => {
    if (f.year !== null) return;
    const newer = found.slice(0, i).reverse().find((g) => g.year !== null);
    const older = found.slice(i + 1).find((g) => g.year !== null);
    if (newer) f.year = f.month > newer.month ? newer.year! - 1 : newer.year;
    else if (older) f.year = f.month < older.month ? older.year! + 1 : older.year;
  });

  const rows: OrderRow[] = [];
  for (const f of found) {
    const date = f.year !== null ? isoDate(f.year, f.month, f.day) : null;
    if (date && f.title) rows.push({ title: f.title, date, venue: f.venue, city: f.city });
  }
  return rows;
}
