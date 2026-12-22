import { ReactNode, useId, useState } from 'react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faImage, faMagnifyingGlass } from '@fortawesome/free-solid-svg-icons';
import { api } from '../../../../api';
import { CoverImage } from '../../EventTile/CoverImage';
import { StarInput, ratingWords } from '../../StarRating';
import { SongPicker } from '../../Band/SongPicker';

interface FieldProps {
  label: string;
  required?: boolean;
  hint?: ReactNode;
  children: ReactNode;
}

/** A labelled form field: small caps label, the input, and an optional hint under it. */
export function Field({ label, required, hint, children }: FieldProps) {
  return (
    <label className="field">
      <span className="field-label">
        {label}
        {required && <span className="field-required" aria-hidden="true">Required</span>}
      </span>
      {children}
      {hint && <span className="field-hint">{hint}</span>}
    </label>
  );
}

interface RatingPickerProps {
  rating: number | null;
  note: string;
  song: string;
  onSong: (song: string) => void;
  /** The show, to look up what they played. */
  artist: string;
  date: string;
  onRating: (rating: number | null) => void;
  onNote: (note: string) => void;
  /** The show hasn't happened yet: nothing to rate. */
  upcoming?: boolean;
}

/** "Your rating" on the add form: stars, a few words, a note and a favourite song. Saved along with the concert. */
export function RatingPicker({ rating, note, song, artist, date, onRating, onNote, onSong, upcoming }: RatingPickerProps) {
  return (
    <section className="add-rating">
      <div className="add-section-head">
        <h2>Your rating</h2>
        <span className="add-optional">Optional</span>
      </div>
      {upcoming ? (
        <p className="add-rating-later">It's an upcoming show, so you can rate it after you've been.</p>
      ) : (
        <>
          <div className="rating-top">
            <StarInput value={rating} onChange={onRating} />
            <div className="rating-readout" aria-live="polite">
              {rating === null ? (
                <span className="rating-hint">Tap a star · left half for ½</span>
              ) : (
                <>
                  <span className="rating-number">{rating}</span>
                  <span className="rating-words">{ratingWords(rating)}</span>
                  <button type="button" className="rating-clear" onClick={() => onRating(null)}>Clear</button>
                </>
              )}
            </div>
          </div>
          <textarea
            className="rating-note glass-input"
            value={note}
            onChange={(e) => onNote(e.target.value)}
            placeholder={rating === null ? 'Pick your stars first, then add a note' : 'What made it? The opener, the crowd, that encore…'}
            disabled={rating === null}
            maxLength={1000}
            rows={3}
            aria-label="A note about your rating"
          />
          <SongPicker artist={artist} date={date} value={rating === null ? '' : song} onChange={onSong} disabled={rating === null} />
          <p className="rating-public">Everyone on CrowdNote can see your rating, note and favourite song.</p>
        </>
      )}
    </section>
  );
}

interface CoverFieldProps {
  value: string;
  onChange: (url: string) => void;
  /** The artist or festival to look a photo up for. */
  name: string;
  /** "artist" or "festival", for the hint. */
  what: string;
}

/**
 * The cover photo: a small preview, the link, and a button that looks a photo up again from the
 * name (handy when the one found first is wrong). Pasting a link uses any photo you like.
 */
export function CoverField({ value, onChange, name, what }: CoverFieldProps) {
  const id = useId();
  const [finding, setFinding] = useState(false);
  const [message, setMessage] = useState('');
  const who = name.trim();

  const find = () => {
    if (!who || finding) return;
    setFinding(true);
    setMessage('');
    api
      .get<{ url: string | null }>('artist-image/', { params: { artist: who } })
      .then(({ data }) => {
        if (!data.url) setMessage(`Couldn’t find a photo of ${who}. Paste a link to one instead.`);
        else if (data.url === value) setMessage('That’s the best match there is. Paste a link to use another photo.');
        else onChange(data.url);
      })
      .catch(() => setMessage('Couldn’t look that up. Try again.'))
      .finally(() => setFinding(false));
  };

  return (
    <div className="field cover-field">
      <label className="field-label" htmlFor={id}>Cover photo</label>
      <div className="cover-field-row">
        <span className="cover-field-thumb" aria-hidden="true">
          {value ? <CoverImage key={value} src={value} size="tile" className="cover-field-img" eager /> : <FontAwesomeIcon icon={faImage} />}
        </span>
        <input
          id={id}
          className="glass-input"
          type="url"
          value={value}
          onChange={(e) => {
            setMessage('');
            onChange(e.target.value);
          }}
          placeholder="https://…"
        />
      </div>
      <div className="cover-field-foot">
        <button type="button" className="glass cover-field-find" onClick={find} disabled={!who || finding}>
          <FontAwesomeIcon icon={faMagnifyingGlass} />
          {finding ? 'Looking…' : who ? `Find a photo of ${who.length > 28 ? who.slice(0, 27) + '…' : who}` : 'Find a photo'}
        </button>
        {value && (
          <button type="button" className="text-button cover-field-clear" onClick={() => onChange('')}>Remove photo</button>
        )}
      </div>
      <span className="field-hint" role={message ? 'status' : undefined}>
        {message || `Found for you from the ${what}'s name. Paste a link to use a different photo.`}
      </span>
    </div>
  );
}
