import { KeyboardEvent } from 'react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faCampground, faChevronDown, faLocationDot } from '@fortawesome/free-solid-svg-icons';
import { Stars, ratingLabel } from '../StarRating';
import { CoverImage } from './CoverImage';
import { AvatarStack, Person, namesList } from '../People';
import { Visibility, VisibilityMark } from '../Visibility';
import './css/EventTile.css';

interface Props {
  title: string;
  /** Other headliners of a shared bill, shown under the title as "with ...". */
  sharedWith?: string;
  location: string;
  coverImg: string;
  /** YYYY-MM-DD */
  start: string;
  /** YYYY-MM-DD, for festivals */
  end?: string;
  /** The festival it was at, shown above the title. */
  festival?: string | null;
  /** The user's rating, 0 to 5 in half stars; shown on the stub. */
  rating?: number | null;
  /** Marked if it isn't for everyone. */
  visibility?: Visibility;
  /** Friends on the same stub; shown as little avatars. */
  friends?: Person[];
  /** It stands for several shows (a festival's) and opens into them: how many, and who played. */
  stack?: { count: number; names: string; open: boolean };
  onClick?: () => void;
  selected?: boolean;
  /** The add-form preview: no hover lift, no click. */
  preview?: boolean;
}

const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];

/** Splits YYYY-MM-DD without time zones getting involved (new Date('2024-06-09') is UTC midnight). */
function parts(date: string): { y: number; m: number; d: number } | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date ?? '');
  return match ? { y: +match[1], m: +match[2], d: +match[3] } : null;
}

export function daysFromToday(date: string): number | null {
  const p = parts(date);
  if (!p) return null;
  const now = new Date();
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((Date.UTC(p.y, p.m - 1, p.d) - today) / 86400000);
}

/** "Today", "In 5 days", "3 weeks ago", "In 2 months", "1 year ago" */
export function relativeLabel(date: string): string {
  const days = daysFromToday(date);
  if (days === null) return '';
  if (days === 0) return 'Today';
  if (days === 1) return 'Tomorrow';
  if (days === -1) return 'Yesterday';
  const abs = Math.abs(days);
  const [n, unit] =
    abs < 14 ? [abs, 'day'] :
    abs < 60 ? [Math.round(abs / 7), 'week'] :
    abs < 365 ? [Math.round(abs / 30.4), 'month'] :
    [Math.round(abs / 365), 'year'];
  const amount = `${n} ${unit}${n === 1 ? '' : 's'}`;
  return days > 0 ? `In ${amount}` : `${amount} ago`;
}

const pad = (n: number) => String(n).padStart(2, '0');

/** What the stub shows: month line, big day line, year. */
function stubDate(start: string, end?: string) {
  const s = parts(start);
  if (!s) return { month: '---', day: '--', year: '' };
  const e = end ? parts(end) : null;
  if (!e || (e.y === s.y && e.m === s.m && e.d === s.d)) {
    return { month: MONTHS[s.m - 1], day: pad(s.d), year: String(s.y) };
  }
  return {
    month: e.m === s.m ? MONTHS[s.m - 1] : `${MONTHS[s.m - 1]}–${MONTHS[e.m - 1]}`,
    day: `${pad(s.d)}–${pad(e.d)}`,
    year: e.y === s.y ? String(s.y) : `${s.y}–${String(e.y).slice(2)}`,
    range: true,
  };
}

/**
 * An event tile: the artist photo fills the card, with a Liquid Glass ticket stub on the left
 * (translucent, so the photo shows through) separated by a perforated edge with notches.
 */
export function EventTile({ title, sharedWith, location, coverImg, start, end, festival, rating, visibility = 'public', friends = [], stack, onClick, selected, preview }: Props) {
  const rated = rating !== null && rating !== undefined;
  const date = stubDate(start, end);
  const chip = relativeLabel(start);

  const onKeyDown = (event: KeyboardEvent) => {
    if (onClick && (event.key === 'Enter' || event.key === ' ')) {
      event.preventDefault();
      onClick();
    }
  };

  return (
    <article
      className={`tile${selected ? ' selected' : ''}${preview || !onClick ? ' preview' : ''}${coverImg ? '' : ' no-cover'}${stack ? ' stack' : ''}`}
      aria-expanded={stack?.open}
      onClick={onClick}
      onKeyDown={onKeyDown}
      role={onClick ? 'button' : undefined}
      tabIndex={onClick ? 0 : undefined}
      aria-label={onClick ? [title, sharedWith && `with ${sharedWith}`, festival && `at ${festival}`, stack && `${stack.count} shows: ${stack.names}`, location, rated && `rated ${ratingLabel(rating)}`, visibility === 'friends' && 'friends only', visibility === 'private' && 'only you can see it', friends.length > 0 && `went with ${namesList(friends)}`].filter(Boolean).join(', ') : undefined}
    >
      <div className={`tile-ticket${rated ? ' rated' : ''}`}>
        {coverImg && (
          <>
            <CoverImage className="tile-photo" src={coverImg} size="tile" eager={preview} />
            {/* the same photo, blurred, showing through the glass stub (cheaper than backdrop-filter) */}
            <CoverImage className="tile-stub-photo" src={coverImg} size="tile" eager={preview} />
          </>
        )}
        <div className="tile-shade" />

        <div className="tile-stub">
          <span className="stub-admit">Admit one</span>
          <div className={`stub-date${date.range ? ' range' : ''}`}>
            <span className="stub-month">{date.month}</span>
            <span className="stub-day">{date.day}</span>
            <span className="stub-year">{date.year}</span>
            {rated && <Stars value={rating} className="stub-rating" />}
          </div>
          <span className="stub-barcode" aria-hidden="true" />
        </div>

        <div className="tile-body">
          <div className="tile-top">
            {friends.length > 0 && (
              <span className="tile-friends" title={`Went with ${namesList(friends)}`}>
                <AvatarStack people={friends} size={26} />
              </span>
            )}
            <VisibilityMark value={visibility} />
            {chip && <span className="tile-chip">{chip}</span>}
          </div>
          <div className="tile-text">
            {festival && (
              <p className="tile-festival" title={festival}>
                <FontAwesomeIcon icon={faCampground} /> <span>{festival}</span>
              </p>
            )}
            {stack && (
              <p className="tile-festival">
                <FontAwesomeIcon icon={faCampground} /> <span>{stack.count} shows</span> <FontAwesomeIcon icon={faChevronDown} className="stack-chevron" />
              </p>
            )}
            <h3 className="tile-title">{title}</h3>
            {stack && <p className="tile-with">{stack.names}</p>}
            {sharedWith && <p className="tile-with">with {sharedWith}</p>}
            {location && (
              <p className="tile-location">
                <FontAwesomeIcon icon={faLocationDot} /> {location}
              </p>
            )}
          </div>
        </div>
      </div>
    </article>
  );
}

/** A grey ticket that shimmers while the list loads. */
export function TileSkeleton() {
  return (
    <div className="tile skeleton" aria-hidden="true">
      <div className="tile-ticket">
        <div className="tile-stub" />
        <div className="skeleton-lines">
          <span className="skeleton-chip" />
          <span className="skeleton-title" />
          <span className="skeleton-line" />
        </div>
      </div>
    </div>
  );
}

/** Placeholder for a list that's still loading: a heading and a few shimmering tickets. */
export function TileGridSkeleton({ count = 6 }: { count?: number }) {
  return (
    <section aria-busy="true" aria-label="Loading">
      <div className="section-head">
        <span className="skeleton-heading" />
      </div>
      <div className="tile-grid">
        {Array.from({ length: count }, (_, i) => <TileSkeleton key={i} />)}
      </div>
    </section>
  );
}

/** Grid that keeps every tile the same size. */
export function TileGrid({ className = '', children }: { className?: string; children: React.ReactNode }) {
  return <div className={`tile-grid ${className}`.trim()}>{children}</div>;
}
