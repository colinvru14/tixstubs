import { KeyboardEvent, PointerEvent, useRef, useState } from 'react';
import './css/StarRating.css';

/** One star, in a box of 24 by 24. */
export const STAR = 'M12 2.6l2.9 5.98 6.58.92-4.79 4.6 1.17 6.53L12 17.5l-5.86 3.13 1.17-6.53L2.52 9.5l6.58-.92z';

/** A few words for each rating, shown next to the stars. */
export function ratingWords(value: number): string {
  if (value === 0) return 'Rough night';
  if (value <= 1) return 'Not for me';
  if (value <= 2) return 'Meh';
  if (value <= 3) return 'Solid';
  if (value <= 4) return 'Great show';
  if (value < 5) return 'Incredible';
  return 'All-timer';
}

/** "4.5 stars", "1 star" */
export function ratingLabel(value: number): string {
  return `${value} star${value === 1 ? '' : 's'}`;
}

function Star({ fill }: { fill: number }) {
  return (
    <span className="star">
      <svg viewBox="0 0 24 24" className="star-empty" aria-hidden="true"><path d={STAR} /></svg>
      {fill > 0 && (
        <span className="star-fill" style={{ width: `${fill * 100}%` }}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d={STAR} /></svg>
        </span>
      )}
    </span>
  );
}

interface StarsProps {
  value: number;
  className?: string;
}

/** Five stars showing a rating, halves included. Read-only. */
export function Stars({ value, className = '' }: StarsProps) {
  return (
    <span className={`stars ${className}`} role="img" aria-label={`Rated ${value} out of 5`}>
      {[0, 1, 2, 3, 4].map((i) => (
        <Star key={i} fill={Math.max(0, Math.min(1, value - i))} />
      ))}
    </span>
  );
}

interface StarInputProps {
  value: number | null;
  /** Called with the new rating when the user picks one (click, drag or keys). */
  onChange: (value: number) => void;
  disabled?: boolean;
}

/**
 * Stars you can rate with: tap or drag across them, left half of a star for a half. The space just
 * left of the first star is 0. Arrow keys move by half a star.
 */
export function StarInput({ value, onChange, disabled }: StarInputProps) {
  const [preview, setPreview] = useState<number | null>(null);
  const [dragging, setDragging] = useState(false);
  const [popped, setPopped] = useState(0); // bumps to replay the "landed" pop
  const row = useRef<HTMLDivElement>(null);
  const shown = preview ?? value ?? 0;

  const valueAt = (clientX: number): number => {
    const stars = row.current?.querySelectorAll<HTMLElement>('.star');
    if (!stars || stars.length === 0) return 0;
    const first = stars[0].getBoundingClientRect();
    if (clientX < first.left + first.width * 0.12) return 0;
    for (let i = 0; i < stars.length; i++) {
      const r = stars[i].getBoundingClientRect();
      const nextLeft = i + 1 < stars.length ? stars[i + 1].getBoundingClientRect().left : Infinity;
      if (clientX < nextLeft) {
        return clientX < r.left + r.width / 2 ? i + 0.5 : i + 1;
      }
    }
    return 5;
  };

  const pick = (next: number) => {
    setPopped((n) => n + 1);
    onChange(next);
  };

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (disabled || event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    setDragging(true);
    setPreview(valueAt(event.clientX));
  };

  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (disabled) return;
    if (dragging || event.pointerType === 'mouse') setPreview(valueAt(event.clientX));
  };

  const onPointerUp = (event: PointerEvent<HTMLDivElement>) => {
    if (!dragging) return;
    setDragging(false);
    const next = valueAt(event.clientX);
    setPreview(event.pointerType === 'mouse' ? next : null);
    pick(next);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (disabled) return;
    const current = value ?? 0;
    const next =
      event.key === 'ArrowRight' || event.key === 'ArrowUp' ? Math.min(5, current + 0.5) :
      event.key === 'ArrowLeft' || event.key === 'ArrowDown' ? Math.max(0, current - 0.5) :
      event.key === 'Home' ? 0 :
      event.key === 'End' ? 5 :
      /^[0-5]$/.test(event.key) ? Number(event.key) :
      null;
    if (next === null) return;
    event.preventDefault();
    if (next !== value) pick(next);
  };

  // after a pick, the star the rating landed on pops
  const popIndex = popped && value !== null ? Math.max(0, Math.ceil(value) - 1) : null;

  return (
    <div
      ref={row}
      className={`star-input${dragging ? ' dragging' : ''}${preview !== null ? ' previewing' : ''}`}
      role="slider"
      tabIndex={disabled ? -1 : 0}
      aria-label="Your rating"
      aria-valuemin={0}
      aria-valuemax={5}
      aria-valuenow={value ?? undefined}
      aria-valuetext={value === null ? 'Not rated' : `${ratingLabel(value)}, ${ratingWords(value)}`}
      aria-disabled={disabled || undefined}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={() => { setDragging(false); setPreview(null); }}
      onPointerLeave={() => !dragging && setPreview(null)}
      onKeyDown={onKeyDown}
    >
      {[0, 1, 2, 3, 4].map((i) => (
        <span key={i === popIndex ? `pop-${popped}` : i} className={i === popIndex ? 'star-slot pop' : 'star-slot'}>
          <Star fill={Math.max(0, Math.min(1, shown - i))} />
        </span>
      ))}
    </div>
  );
}
