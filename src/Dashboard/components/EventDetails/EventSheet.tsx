import { ReactNode } from 'react';
import { CoverImage, relativeLabel } from '../EventTile';
import { Stars } from '../StarRating';

/** "2025-12-06" → { y, m, d }, without time zones getting involved. */
export function dateParts(date: string): { y: number; m: number; d: number } | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date ?? '');
  return match ? { y: +match[1], m: +match[2], d: +match[3] } : null;
}

const asUtc = (date: string) => {
  const p = dateParts(date);
  return p ? new Date(Date.UTC(p.y, p.m - 1, p.d)) : null;
};

/** "Saturday, December 6, 2025" */
export function longDate(date: string): string {
  const d = asUtc(date);
  return d
    ? d.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' })
    : '';
}

/** "Jul 31 – Aug 2, 2026", "Jul 4 – 6, 2026", "Dec 30, 2025 – Jan 1, 2026" */
export function dateRange(start: string, end: string): string {
  const s = asUtc(start);
  const e = asUtc(end);
  if (!s) return '';
  const md = (d: Date) => d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
  if (!e || e.getTime() === s.getTime()) return `${md(s)}, ${s.getUTCFullYear()}`;
  if (s.getUTCFullYear() !== e.getUTCFullYear()) return `${md(s)}, ${s.getUTCFullYear()} – ${md(e)}, ${e.getUTCFullYear()}`;
  const endText = s.getUTCMonth() === e.getUTCMonth() ? String(e.getUTCDate()) : md(e);
  return `${md(s)} – ${endText}, ${e.getUTCFullYear()}`;
}

/** Number of days a festival runs, counting both ends. */
export function dayCount(start: string, end: string): number {
  const s = asUtc(start);
  const e = asUtc(end);
  return s && e ? Math.round((e.getTime() - s.getTime()) / 86400000) + 1 : 1;
}

/** "Centre Bell, Montreal" → ["Centre Bell", "Montreal"]; no comma → [whole, ""]. */
export function splitVenue(location: string): [string, string] {
  const at = (location ?? '').lastIndexOf(', ');
  return at > 0 ? [location.slice(0, at), location.slice(at + 2)] : [location ?? '', ''];
}

interface HeroProps {
  title: string;
  sharedWith?: string;
  coverImg: string;
  /** YYYY-MM-DD, for the "1 year ago" chip */
  date: string;
  /** Small label above the title, e.g. "Festival · 3 days" */
  kicker?: string;
  /** Shown as stars beside the kicker. */
  rating?: number | null;
}

/**
 * The top of an event pop-up: the photo with the name over it, ending in the ticket's perforated
 * edge (the notches are cut in EventModal.css, at --hero).
 */
export function SheetHero({ title, sharedWith, coverImg, date, kicker, rating }: HeroProps) {
  const chip = relativeLabel(date);
  return (
    <header className={`sheet-hero${coverImg ? '' : ' no-cover'}`}>
      {coverImg && <CoverImage className="sheet-photo" src={coverImg} size="hero" eager />}
      <div className="sheet-shade" />
      {chip && <span className="sheet-chip">{chip}</span>}
      <div className="sheet-hero-text">
        {(kicker || rating != null) && (
          <p className="sheet-kicker">
            {kicker}
            {rating != null && <Stars value={rating} className="sheet-stars" />}
          </p>
        )}
        <h1 className="sheet-title">{title}</h1>
        {sharedWith && <p className="sheet-with">with {sharedWith}</p>}
      </div>
      <span className="sheet-perf" aria-hidden="true" />
    </header>
  );
}

interface FactProps {
  icon: ReactNode;
  label: string;
  value: string;
  detail?: string;
}

/** One of the glass cards under the photo: an icon bubble, a label and the value. */
export function Fact({ icon, label, value, detail }: FactProps) {
  return (
    <div className="sheet-fact">
      <span className="sheet-fact-icon" aria-hidden="true">{icon}</span>
      <div className="sheet-fact-text">
        <span className="sheet-fact-label">{label}</span>
        <span className="sheet-fact-value">{value || '—'}</span>
        {detail && <span className="sheet-fact-detail">{detail}</span>}
      </div>
    </div>
  );
}

interface SectionProps {
  title: string;
  badge?: string;
  /** What a stub's tab bar (SheetTabs) finds it by. */
  tab?: string;
  children: ReactNode;
}

export function SheetSection({ title, badge, tab, children }: SectionProps) {
  return (
    <section className="sheet-section" data-tab={tab}>
      <div className="sheet-section-head">
        <h3>{title}</h3>
        {badge && <span className="sheet-badge">{badge}</span>}
      </div>
      {children}
    </section>
  );
}

/** A quiet placeholder card for a section with nothing in it yet. */
export function SheetEmpty({ icon, children }: { icon: ReactNode; children: ReactNode }) {
  return (
    <div className="sheet-empty">
      <span className="sheet-empty-icon" aria-hidden="true">{icon}</span>
      <span>{children}</span>
    </div>
  );
}
