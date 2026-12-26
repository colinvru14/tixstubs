import { useId, useRef } from 'react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faEarthAmericas, faLock, faUserGroup } from '@fortawesome/free-solid-svg-icons';
import { useStickyBubble } from '../../../CrowdNote/useStickyBubble';
import './css/Visibility.css';

/** Who can see a stub: everyone, your friends, or only you. */
export type Visibility = 'public' | 'friends' | 'private';

const CHOICES = [
  { id: 'public', label: 'Everyone', icon: faEarthAmericas },
  { id: 'friends', label: 'Friends only', icon: faUserGroup },
  { id: 'private', label: 'Only me', icon: faLock },
] as const;

/** What the choice means, in words. */
function meaning(value: Visibility, upcoming: boolean): string {
  if (value === 'private') return 'Only you can see this show. It isn’t on your profile, in any feed or on the artist’s page.';
  if (value === 'friends') {
    return upcoming
      ? 'Once you’ve been, only your friends can see this show and your rating.'
      : 'Only your friends can see this show and your rating. It stays out of the Everyone feed, and out of the artist’s reviews and average.';
  }
  return upcoming
    ? 'Nobody sees upcoming shows. Once you rate it, everyone on CrowdNote can see your rating, note and favourite song.'
    : 'Everyone on CrowdNote can see your rating, note and favourite song. Until you rate it, only your friends see the show.';
}

interface PickerProps {
  value: Visibility;
  onChange: (value: Visibility) => void;
  upcoming?: boolean;
  /** Friends are on the stub or invited to it, so it can't be only yours. */
  shared?: boolean;
  disabled?: boolean;
}

export function VisibilityPicker({ value, onChange, upcoming = false, shared, disabled }: PickerProps) {
  const name = useId();
  const trackRef = useRef<HTMLDivElement>(null);
  const bubbleRef = useRef<HTMLSpanElement>(null);
  useStickyBubble(trackRef, bubbleRef, value);
  return (
    <div className="visibility">
      <div className="visibility-choices glass-track" role="radiogroup" aria-label="Who can see this" ref={trackRef}>
        <span className="tab-bubble" ref={bubbleRef} aria-hidden="true" />
        {CHOICES.map((c) => (
          <label key={c.id} className={value === c.id ? 'active' : shared && c.id === 'private' ? 'off' : ''}>
            <input type="radio" name={name} value={c.id} checked={value === c.id} disabled={disabled || (shared && c.id === 'private')} onChange={() => onChange(c.id)} />
            <FontAwesomeIcon icon={c.icon} />
            <span>{c.label}</span>
          </label>
        ))}
      </div>
      <p className="visibility-hint">
        {meaning(value, upcoming)}
        {shared && ' It can’t be “Only me” while friends are on this stub or invited to it.'}
      </p>
    </div>
  );
}

/** A little sign that a stub isn't public; nothing if it is. */
export function VisibilityMark({ value, words }: { value: Visibility; words?: boolean }) {
  const choice = CHOICES.find((c) => c.id === value);
  if (!choice || value === 'public') return null;
  return (
    <span className="visibility-mark" title={choice.label} role="img" aria-label={choice.label}>
      <FontAwesomeIcon icon={choice.icon} />{words && ` ${choice.label}`}
    </span>
  );
}
