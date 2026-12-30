import { Concert } from '../Home';
import { coverUrl } from '../EventTile/CoverImage';
import { STAR, ratingWords } from '../StarRating';
import { dateParts, longDate, splitVenue } from '../EventDetails/EventSheet';

/** A story on Instagram and the like: 9 by 16. */
export const WIDTH = 1080;
export const HEIGHT = 1920;

/** The ticket, clear of the top and bottom where those apps put their own buttons. */
const CARD = { x: 90, y: 250, w: 900, h: 1360, r: 56 };
const PHOTO_H = 590;
const FONT = '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif';

export interface CardOptions {
  rating: boolean;
  note: boolean;
}

/** The photo, loaded in a way that lets it be drawn and saved. Null: there isn't one, or its site doesn't allow that. */
export async function loadPhoto(url: string): Promise<ImageBitmap | null> {
  for (const address of url ? Array.from(new Set([coverUrl(url, 'tile'), url])) : []) {
    try {
      // the copy the browser kept for the page came without the permission to use it here, so ask again
      const response = await fetch(address, { mode: 'cors', credentials: 'omit', cache: 'no-cache' });
      if (response.ok) return await createImageBitmap(await response.blob());
    } catch {
      // the next one, or none
    }
  }
  return null;
}

type Pen = CanvasRenderingContext2D;

/** Breaks text into lines that fit, the last ending in … if there's more. */
function lines(pen: Pen, text: string, width: number, most: number): string[] {
  const out: string[] = [];
  let line = '';
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const longer = line ? `${line} ${word}` : word;
    if (pen.measureText(longer).width <= width || !line) line = longer;
    else {
      out.push(line);
      line = word;
    }
  }
  if (line) out.push(line);
  const shown = out.slice(0, most);
  return shown.map((l, i) => {
    let fitted = i === most - 1 && out.length > most ? `${l}…` : l;
    while (pen.measureText(fitted).width > width && fitted.length > 2) fitted = `${fitted.replace(/…$/, '').slice(0, -1).trimEnd()}…`;
    return fitted;
  });
}

/** Fills a box with the photo, cropped. Faces are more often near the top. */
function cover(pen: Pen, photo: CanvasImageSource & { width: number; height: number }, x: number, y: number, w: number, h: number) {
  const scale = Math.max(w / photo.width, h / photo.height);
  const [sw, sh] = [w / scale, h / scale];
  pen.drawImage(photo, (photo.width - sw) / 2, (photo.height - sh) * 0.3, sw, sh, x, y, w, h);
}

function box(pen: Pen, x: number, y: number, w: number, h: number, r: number) {
  pen.beginPath();
  pen.moveTo(x + r, y);
  pen.arcTo(x + w, y, x + w, y + h, r);
  pen.arcTo(x + w, y + h, x, y + h, r);
  pen.arcTo(x, y + h, x, y, r);
  pen.arcTo(x, y, x + w, y, r);
  pen.closePath();
}

function stars(pen: Pen, value: number, x: number, y: number, size: number) {
  const star = new Path2D(STAR);
  for (let i = 0; i < 5; i += 1) {
    pen.save();
    pen.translate(x + i * (size + 10), y);
    pen.scale(size / 24, size / 24);
    pen.fillStyle = 'rgba(255, 255, 255, 0.16)';
    pen.fill(star);
    pen.beginPath();
    pen.rect(0, 0, 24 * Math.max(0, Math.min(1, value - i)), 24);
    pen.clip();
    pen.fillStyle = '#ffc94d';
    pen.fill(star);
    pen.restore();
  }
}

export function drawCard(canvas: HTMLCanvasElement, concert: Concert, photo: ImageBitmap | null, upcoming: boolean, options: CardOptions) {
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  const pen = canvas.getContext('2d');
  if (!pen) return;
  pen.textBaseline = 'alphabetic';

  // behind it: the same photo, blurred by drawing it tiny and large again (Safari has no blur here)
  const back = pen.createLinearGradient(0, 0, WIDTH, HEIGHT);
  back.addColorStop(0, '#2a2f6b');
  back.addColorStop(1, '#0d0e20');
  pen.fillStyle = back;
  pen.fillRect(0, 0, WIDTH, HEIGHT);
  if (photo) {
    let small = document.createElement('canvas');
    [small.width, small.height] = [18, 32];
    const tiny = small.getContext('2d');
    if (tiny) cover(tiny, photo, 0, 0, 18, 32);
    for (const w of [72, 288]) { // a step at a time, or the squares show
      const next = document.createElement('canvas');
      [next.width, next.height] = [w, (w * 16) / 9];
      const p = next.getContext('2d');
      if (p) {
        p.imageSmoothingQuality = 'high';
        p.drawImage(small, 0, 0, next.width, next.height);
      }
      small = next;
    }
    pen.imageSmoothingQuality = 'high';
    pen.drawImage(small, 0, 0, WIDTH, HEIGHT);
    pen.fillStyle = 'rgba(11, 12, 30, 0.58)';
    pen.fillRect(0, 0, WIDTH, HEIGHT);
  }

  // the ticket: its two halves are torn apart by notches, so it's drawn on its own and they're cut out
  const ticket = document.createElement('canvas');
  [ticket.width, ticket.height] = [CARD.w, CARD.h];
  const t = ticket.getContext('2d');
  if (!t) return;
  box(t, 0, 0, CARD.w, CARD.h, CARD.r);
  t.clip();
  t.fillStyle = '#171936';
  t.fillRect(0, 0, CARD.w, CARD.h);
  if (photo) cover(t, photo, 0, 0, CARD.w, PHOTO_H);
  else {
    const fill = t.createLinearGradient(0, 0, CARD.w, PHOTO_H);
    fill.addColorStop(0, '#5b6fe0');
    fill.addColorStop(1, '#2a2f6b');
    t.fillStyle = fill;
    t.fillRect(0, 0, CARD.w, PHOTO_H);
  }
  const shade = t.createLinearGradient(0, PHOTO_H * 0.25, 0, PHOTO_H);
  shade.addColorStop(0, 'rgba(23, 25, 54, 0)');
  shade.addColorStop(1, 'rgba(23, 25, 54, 0.96)');
  t.fillStyle = shade;
  t.fillRect(0, 0, CARD.w, PHOTO_H);

  const pad = 64;
  const inner = CARD.w - pad * 2;
  // the name sits on the bottom of the photo, smaller if it's long
  let size = 104;
  let name: string[];
  do {
    t.font = `800 ${size}px ${FONT}`;
    name = lines(t, concert.artist, inner, 9);
    size -= 8;
  } while ((name.length > 2 || name.some((l) => t.measureText(l).width > inner - 1)) && size > 56);
  name = lines(t, concert.artist, inner, 3);
  const step = (size + 8) * 1.06;
  t.fillStyle = '#ffffff';
  name.forEach((l, i) => t.fillText(l, pad, PHOTO_H - 34 - (name.length - 1 - i) * step));
  t.fillStyle = '#c3cdf7';
  t.font = `700 30px ${FONT}`;
  t.fillText(upcoming ? 'I’M GOING TO' : 'I WAS THERE', pad + 3, PHOTO_H - 34 - name.length * step - 4);

  let y = PHOTO_H + 26;
  const say = (text: string, font: string, color: string, height: number, most = 1) => {
    t.font = font;
    t.fillStyle = color;
    for (const l of lines(t, text, inner, most)) {
      y += height;
      t.fillText(l, pad, y);
    }
  };
  if (concert.shared_with) say(`with ${concert.shared_with}`, `600 34px ${FONT}`, '#c3cdf7', 42);
  if (concert.festival) say(concert.festival, `700 36px ${FONT}`, '#a9b8f3', 46);
  const [venue, city] = splitVenue(concert.location);
  say(dateParts(concert.date) ? longDate(concert.date) : concert.date, `600 38px ${FONT}`, '#ffffff', 52);
  say([venue, city].filter(Boolean).join(', '), `500 36px ${FONT}`, '#b4bad6', 48, 2);

  const tear = CARD.h - 210;
  const rated = options.rating && concert.rating !== null;
  if (rated && concert.rating !== null) {
    y += 40;
    stars(t, concert.rating, pad, y, 62);
    t.font = `700 38px ${FONT}`;
    t.fillStyle = '#ffd77a';
    t.fillText(ratingWords(concert.rating), pad + 5 * 72 + 20, y + 45);
    y += 62;
    if (concert.favourite_song) {
      y += 14;
      say(`♥ ${concert.favourite_song}`, `600 34px ${FONT}`, '#ffc2cf', 44);
    }
  }
  if (options.note && concert.rating_note) {
    y += 14;
    const room = Math.max(1, Math.floor((tear - 24 - y) / 44));
    say(`“${concert.rating_note.trim()}”`, `italic 500 33px ${FONT}`, '#dfe5ff', 44, Math.min(room, 5));
  }

  // the stub below the tear
  t.strokeStyle = 'rgba(255, 255, 255, 0.35)';
  t.lineWidth = 4;
  t.setLineDash([14, 14]);
  t.beginPath();
  t.moveTo(56, tear);
  t.lineTo(CARD.w - 56, tear);
  t.stroke();
  t.setLineDash([]);
  t.fillStyle = 'rgba(255, 255, 255, 0.85)';
  let x = CARD.w - pad - 226;
  for (const [bar, gap] of [[8, 6], [4, 8], [12, 6], [4, 4], [8, 10], [16, 6], [4, 6], [8, 8], [4, 4], [12, 8], [6, 6], [14, 6], [4, 10], [8, 4], [12, 6], [4, 0]]) {
    t.fillRect(x, tear + 56, bar, 96);
    x += bar + gap;
  }
  t.fillStyle = '#ffffff';
  t.font = `800 46px ${FONT}`;
  t.fillText('CrowdNote', pad, tear + 102);
  t.fillStyle = '#a9b8f3';
  t.font = `500 28px ${FONT}`;
  t.fillText('crowdnote.colinmatti.com', pad, tear + 144);

  t.globalCompositeOperation = 'destination-out';
  for (const side of [0, CARD.w]) {
    t.beginPath();
    t.arc(side, tear, 34, 0, Math.PI * 2);
    t.fill();
  }

  pen.save();
  pen.shadowColor = 'rgba(0, 0, 0, 0.5)';
  pen.shadowBlur = 80;
  pen.shadowOffsetY = 30;
  pen.drawImage(ticket, CARD.x, CARD.y);
  pen.restore();
}
