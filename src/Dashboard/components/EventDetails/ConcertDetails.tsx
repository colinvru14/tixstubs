import { useEffect, useRef, useState } from 'react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faCalendarDays, faCamera, faCheck, faListOl, faLocationDot, faStar } from '@fortawesome/free-solid-svg-icons';
import { api } from '../../../api';
import { Concert } from '../Home';
import { daysFromToday } from '../EventTile';
import { StarInput, ratingWords } from '../StarRating';
import { Fact, SheetEmpty, SheetHero, SheetSection, longDate, splitVenue } from './EventSheet';
import { Comments, WentWith, useStub } from './StubPanels';
import './css/EventDetails.css';

interface Props {
  concert: Concert;
  /** Called with the concert after a change saved here (the rating), so the list can update. */
  onChange?: (concert: Concert) => void;
}

interface Song {
  name: string;
  info: string;
}

type Fields = Pick<Concert, 'artist' | 'shared_with' | 'date' | 'location' | 'cover_img'>;

export function ConcertDetails({ concert, onChange }: Props) {
  const [setlist, setSetlist] = useState<Song[] | null>(null); // null while loading
  const [editing, setEditing] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [busy, setBusy] = useState(false);
  const [fields, setFields] = useState<Fields>(() => pickFields(concert));
  const { stub, reload: reloadStub, failed: stubFailed } = useStub(concert.id);

  const upcoming = (daysFromToday(concert.date) ?? -1) >= 0;
  const [venue, city] = splitVenue(concert.location);

  useEffect(() => {
    if (upcoming) {
      setSetlist([]);
      return;
    }
    let cancelled = false;
    api
      .get<{ songs: Song[] }>('setlist/', { params: { artist: concert.artist, date: concert.date } })
      .then((response) => !cancelled && setSetlist(response.data.songs ?? []))
      .catch((error) => {
        console.error(error);
        if (!cancelled) setSetlist([]);
      });
    return () => {
      cancelled = true;
    };
  }, [concert.artist, concert.date, upcoming]);

  const setField = (name: keyof Fields) => (event: React.ChangeEvent<HTMLInputElement>) =>
    setFields((current) => ({ ...current, [name]: event.target.value }));

  const save = (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    api
      .post('concert/', fields, { params: { id: concert.id } })
      .then(() => window.location.reload())
      .catch((error) => {
        console.error(error);
        setBusy(false);
        alert(error.response?.data?.message ?? "Couldn't save your changes. Please try again.");
      });
  };

  const remove = () => {
    setBusy(true);
    api
      .delete('concert/', { params: { id: concert.id } })
      .then(() => window.location.reload())
      .catch((error) => {
        console.error(error);
        setBusy(false);
        alert("Couldn't delete this concert. Please try again.");
      });
  };

  const discard = () => {
    setFields(pickFields(concert));
    setEditing(false);
  };

  return (
    <div className="event-sheet">
      <SheetHero
        title={editing ? fields.artist || concert.artist : concert.artist}
        sharedWith={editing ? fields.shared_with : concert.shared_with}
        coverImg={editing ? fields.cover_img : concert.cover_img}
        date={concert.date}
        kicker={upcoming ? 'Upcoming show' : 'Concert'}
        rating={editing ? null : concert.rating}
      />

      <div className="sheet-body">
        {editing ? (
          <form id="concert-edit" className="sheet-form" onSubmit={save}>
            <label>
              Artist
              <input className="glass-input" type="text" value={fields.artist} onChange={setField('artist')} required maxLength={200} />
            </label>
            <label>
              Shared bill with
              <input className="glass-input" type="text" value={fields.shared_with} onChange={setField('shared_with')} placeholder="Other headliners" maxLength={500} />
            </label>
            <div className="sheet-form-row">
              <label>
                Date
                <input className="glass-input" type="date" value={fields.date} onChange={setField('date')} required />
              </label>
              <label>
                Venue
                <input className="glass-input" type="text" value={fields.location} onChange={setField('location')} placeholder="Venue, City" />
              </label>
            </div>
            <label>
              Cover image
              <input className="glass-input" type="url" value={fields.cover_img} onChange={setField('cover_img')} placeholder="https://…" />
            </label>
          </form>
        ) : (
          <>
            <div className="sheet-facts">
              <Fact icon={<FontAwesomeIcon icon={faCalendarDays} />} label="Date" value={longDate(concert.date)} />
              <Fact icon={<FontAwesomeIcon icon={faLocationDot} />} label="Venue" value={venue} detail={city} />
            </div>

            {upcoming ? (
              <SheetSection title="Your rating">
                <SheetEmpty icon={<FontAwesomeIcon icon={faStar} />}>You can rate it after the show.</SheetEmpty>
              </SheetSection>
            ) : (
              <RatingCard concert={concert} onChange={onChange} />
            )}

            <WentWith concert={concert} stub={stub} failed={stubFailed} reload={reloadStub} upcoming={upcoming} />

            <SheetSection title="Setlist" badge={setlist && setlist.length > 0 ? `${setlist.length} songs` : undefined}>
              {setlist === null ? (
                <div className="setlist-loading" aria-label="Loading the setlist">
                  {[70, 52, 64, 45].map((w) => <span key={w} style={{ width: `${w}%` }} />)}
                </div>
              ) : setlist.length > 0 ? (
                <ol className="setlist">
                  {setlist.map((song, i) => (
                    <li key={i}>
                      <span className="setlist-n">{i + 1}</span>
                      <span className="setlist-song">
                        {song.name}
                        {song.info && <span className="setlist-info">{song.info}</span>}
                      </span>
                    </li>
                  ))}
                </ol>
              ) : (
                <SheetEmpty icon={<FontAwesomeIcon icon={faListOl} />}>
                  {upcoming ? 'The setlist shows up here after the show.' : 'No setlist on setlist.fm for this show yet.'}
                </SheetEmpty>
              )}
              {setlist && setlist.length > 0 && <p className="sheet-source">From setlist.fm</p>}
            </SheetSection>

            <SheetSection title="Photos & videos">
              <SheetEmpty icon={<FontAwesomeIcon icon={faCamera} />}>
                {stub?.stub_id ? 'Soon you’ll be able to share photos and videos here with everyone on this stub.' : 'Photos and videos are coming soon.'}
              </SheetEmpty>
            </SheetSection>

            <Comments concertId={concert.id} stub={stub} reload={reloadStub} />
          </>
        )}
      </div>

      <footer className={`sheet-actions${confirmingDelete ? ' confirming' : ''}`}>
        {editing ? (
          <>
            <button type="button" className="glass" onClick={discard} disabled={busy}>Discard</button>
            <button type="submit" form="concert-edit" className="glass glass-primary" disabled={busy}>
              {busy ? 'Saving…' : 'Save changes'}
            </button>
          </>
        ) : confirmingDelete ? (
          <>
            <span className="sheet-confirm">Delete this concert?</span>
            <button type="button" className="glass" onClick={() => setConfirmingDelete(false)} disabled={busy}>Cancel</button>
            <button type="button" className="glass glass-danger" onClick={remove} disabled={busy}>
              {busy ? 'Deleting…' : 'Delete'}
            </button>
          </>
        ) : (
          <>
            <button type="button" className="glass glass-danger sheet-delete" onClick={() => setConfirmingDelete(true)}>Delete</button>
            <button type="button" className="glass glass-primary" onClick={() => setEditing(true)}>Edit</button>
          </>
        )}
      </footer>
    </div>
  );
}

type SaveState = 'idle' | 'saving' | 'saved' | 'error';

/**
 * Rate the show: stars save as soon as you pick them; the note saves with its button (or
 * Cmd/Ctrl+Enter), and also goes along whenever the stars change.
 */
function RatingCard({ concert, onChange }: { concert: Concert; onChange?: (concert: Concert) => void }) {
  const [rating, setRating] = useState<number | null>(concert.rating);
  const [note, setNote] = useState(concert.rating_note ?? '');
  const [state, setState] = useState<SaveState>('idle');
  const timer = useRef<number>();
  const latest = useRef(0); // only the newest save's answer counts
  const noteChanged = rating !== null && note.trim() !== (concert.rating_note ?? '');

  useEffect(() => () => window.clearTimeout(timer.current), []);

  const save = (nextRating: number | null, nextNote: string) => {
    const request = ++latest.current;
    setState('saving');
    api
      .post<{ rating: number | null; note: string }>('rating/', { rating: nextRating, note: nextNote }, { params: { id: concert.id } })
      .then(({ data }) => {
        if (request !== latest.current) return;
        setState('saved');
        onChange?.({ ...concert, rating: data.rating, rating_note: data.note });
      })
      .catch((error) => {
        console.error(error);
        if (request === latest.current) setState('error');
      });
  };

  // a short wait, so sliding or arrowing across the stars saves once at the end
  const pick = (value: number) => {
    setRating(value);
    setState('saving');
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => save(value, note), 350);
  };

  const clear = () => {
    window.clearTimeout(timer.current);
    setRating(null);
    setNote('');
    save(null, '');
  };

  return (
    <SheetSection title="Your rating">
      <div className="rating-card">
        <div className="rating-top">
          <StarInput value={rating} onChange={pick} />
          <div className="rating-readout" aria-live="polite">
            {rating === null ? (
              <span className="rating-hint">Tap a star · left half for ½</span>
            ) : (
              <>
                <span className="rating-number">{rating}</span>
                <span className="rating-words">{ratingWords(rating)}</span>
              </>
            )}
          </div>
        </div>
        <textarea
          className="rating-note glass-input"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && (e.metaKey || e.ctrlKey) && noteChanged) save(rating, note);
          }}
          placeholder={rating === null ? 'Pick your stars first, then add a note' : 'What made it? The opener, the crowd, that encore…'}
          disabled={rating === null}
          maxLength={1000}
          rows={3}
          aria-label="A note about your rating"
        />
        <div className="rating-foot">
          <span className={`rating-status ${state}`} role="status">
            {state === 'saving' && 'Saving…'}
            {state === 'saved' && !noteChanged && <><FontAwesomeIcon icon={faCheck} /> Saved</>}
            {state === 'error' && "Couldn't save. Try again."}
          </span>
          {rating !== null && (
            <button type="button" className="rating-clear" onClick={clear}>Remove rating</button>
          )}
          {noteChanged && (
            <button type="button" className="glass glass-primary rating-save" onClick={() => save(rating, note)}>
              Save note
            </button>
          )}
        </div>
      </div>
    </SheetSection>
  );
}

function pickFields(concert: Concert): Fields {
  return {
    artist: concert.artist ?? '',
    shared_with: concert.shared_with ?? '',
    date: concert.date ?? '',
    location: concert.location ?? '',
    cover_img: concert.cover_img ?? '',
  };
}
