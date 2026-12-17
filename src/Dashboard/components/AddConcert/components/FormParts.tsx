import { ReactNode } from 'react';
import { StarInput, ratingWords } from '../../StarRating';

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
  onRating: (rating: number | null) => void;
  onNote: (note: string) => void;
  /** The show hasn't happened yet: nothing to rate. */
  upcoming?: boolean;
}

/** "Your rating" on the add form: stars, a few words, and a note. Saved along with the concert. */
export function RatingPicker({ rating, note, onRating, onNote, upcoming }: RatingPickerProps) {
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
        </>
      )}
    </section>
  );
}
