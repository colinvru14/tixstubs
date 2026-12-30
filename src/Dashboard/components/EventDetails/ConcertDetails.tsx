import { useCallback, useEffect, useRef, useState } from 'react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faCalendarDays, faCampground, faCheck, faChevronRight, faComments, faLocationDot, faShareNodes, faUsers, faStar } from '@fortawesome/free-solid-svg-icons';
import { Notice, SheetEmpty } from '../../../CrowdNote/Message';
import { api } from '../../../api';
import { Concert } from '../Home';
import { daysFromToday } from '../EventTile';
import { StarInput, ratingWords } from '../StarRating';
import { Visibility, VisibilityPicker } from '../Visibility';
import { Fact, SheetHero, SheetSection, longDate, splitVenue } from './EventSheet';
import { Comments, WentWith, useStub } from './StubPanels';
import { SetlistSection } from './Setlist';
import { MediaSection } from './Media';
import { SheetTab, SheetTabs } from './SheetTabs';
import { ShareCard } from '../ShareCard';
import { useEditEvent } from './editEvent';
import { useOpenEvent } from './openEvent';
import { SongPicker } from '../Band/SongPicker';
import { useOpenBand } from '../Band/openBand';
import { useOpenFestivalPage } from '../FestivalPage/openFestivalPage';
import './css/EventDetails.css';

const TABS: SheetTab[] = [
  { id: 'top', label: 'Details' },
  { id: 'rating', label: 'Rating' },
  { id: 'privacy', label: 'Privacy' },
  { id: 'friends', label: 'Friends' },
  { id: 'setlist', label: 'Setlist' },
  { id: 'photos', label: 'Photos' },
  { id: 'comments', label: 'Comments' },
];

interface Props {
  concert: Concert;
  /** Called with the concert after a change saved here (the rating), so the list can update. */
  onChange?: (concert: Concert) => void;
  /** Called once the concert is deleted. */
  onDeleted?: () => void;
  /** Closes the pop-up, when going to another page from it. */
  onLeave?: () => void;
}

export function ConcertDetails({ concert, onChange, onDeleted, onLeave }: Props) {
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [busy, setBusy] = useState(false);
  const [deleteFailed, setDeleteFailed] = useState(false);
  const edit = useEditEvent();
  const openBand = useOpenBand();
  const openEvent = useOpenEvent();
  const openPage = useOpenFestivalPage();
  const [finding, setFinding] = useState<'idle' | 'busy' | 'failed'>('idle');
  const [sharing, setSharing] = useState(false);
  const stopSharing = useCallback(() => setSharing(false), []);
  const festivalId = concert.festival_id;
  const { stub, reload: reloadStub, failed: stubFailed } = useStub(`concert/${concert.id}`);

  const upcoming = (daysFromToday(concert.date) ?? -1) >= 0;
  const [venue, city] = splitVenue(concert.location);

  const toShowPage = () => {
    setFinding('busy');
    api
      .get<{ id: number }>('show-pages/', { params: { concert: concert.id } })
      .then(({ data }) => {
        onLeave?.();
        openPage?.(data.id, 'show');
      })
      .catch((error) => {
        console.error(error);
        setFinding('failed');
      });
  };

  const remove = () => {
    setBusy(true);
    setDeleteFailed(false);
    api
      .delete('concert/', { params: { id: concert.id } })
      .then(() => onDeleted?.())
      .catch((error) => {
        console.error(error);
        setBusy(false);
        setDeleteFailed(true);
      });
  };

  return (
    <div className="event-sheet">
      <SheetHero
        title={concert.artist}
        sharedWith={concert.shared_with}
        coverImg={concert.cover_img}
        date={concert.date}
        kicker={upcoming ? 'Upcoming show' : 'Concert'}
        rating={concert.rating}
      />

      <SheetTabs key={concert.id} tabs={stubFailed && !stub ? TABS.filter((t) => t.id !== 'comments') : TABS} />

      <div className="sheet-body">
        <div className="sheet-facts">
          <Fact icon={<FontAwesomeIcon icon={faCalendarDays} />} label="Date" value={longDate(concert.date)} />
          <Fact icon={<FontAwesomeIcon icon={faLocationDot} />} label="Venue" value={venue} detail={city} />
        </div>

        {festivalId && openEvent && (
          <button type="button" className="glass sheet-band-link" onClick={() => openEvent({ kind: 'festival', id: festivalId })}>
            <FontAwesomeIcon icon={faCampground} />
            <span>At {concert.festival}{concert.stage && ` · ${concert.stage}`}</span>
            <FontAwesomeIcon icon={faChevronRight} />
          </button>
        )}

        {openPage && !festivalId && (
          <button type="button" className="glass sheet-band-link" onClick={toShowPage} disabled={finding === 'busy'}>
            <FontAwesomeIcon icon={faComments} />
            <span>{finding === 'busy' ? 'Opening…' : finding === 'failed' ? 'Couldn’t open the show page. Try again' : upcoming ? 'Show page: ticket prices, chat and tips' : 'Show page: forum, chat and ratings'}</span>
            <FontAwesomeIcon icon={faChevronRight} />
          </button>
        )}

        {openBand && (
          <button type="button" className="glass sheet-band-link" onClick={() => { onLeave?.(); openBand(concert.artist); }}>
            <FontAwesomeIcon icon={faUsers} />
            <span>What everyone thinks of {concert.artist}</span>
            <FontAwesomeIcon icon={faChevronRight} />
          </button>
        )}

        <button type="button" className="glass sheet-band-link" onClick={() => setSharing(true)}>
          <FontAwesomeIcon icon={faShareNodes} />
          <span>Share as a picture</span>
          <FontAwesomeIcon icon={faChevronRight} />
        </button>
        {sharing && <ShareCard concert={concert} upcoming={upcoming} onClose={stopSharing} />}

        {upcoming ? (
          <SheetSection title="Your rating" tab="rating">
            <SheetEmpty icon={<FontAwesomeIcon icon={faStar} />}>You can rate it after the show.</SheetEmpty>
          </SheetSection>
        ) : (
          <RatingCard concert={concert} onChange={onChange} />
        )}

        <VisibilitySection concert={concert} shared={concert.friends.length > 0 || !!stub?.shared} upcoming={upcoming} onChange={onChange} />

        <WentWith of={`concert/${concert.id}`} mine={{ rating: concert.rating, rating_note: concert.rating_note }} stub={stub} failed={stubFailed} reload={reloadStub} upcoming={upcoming} onlyMe={concert.visibility === 'private'} />

        <SetlistSection artist={concert.artist} date={concert.date} favourite={concert.favourite_song} />

        <MediaSection stub={`concert/${concert.id}`} onShared={reloadStub} />

        <Comments of={`concert/${concert.id}`} stub={stub} reload={reloadStub} />
      </div>

      <footer className={`sheet-actions${confirmingDelete ? ' confirming' : ''}`}>
        {confirmingDelete ? (
          <>
            {deleteFailed && <Notice className="sheet-delete-failed">That didn’t work, so your concert is still here. Please try again.</Notice>}
            <span className="sheet-confirm">Delete this concert?</span>
            <button type="button" className="glass" onClick={() => { setConfirmingDelete(false); setDeleteFailed(false); }} disabled={busy}>Cancel</button>
            <button type="button" className="glass glass-danger" onClick={remove} disabled={busy}>
              {busy ? 'Deleting…' : 'Delete'}
            </button>
          </>
        ) : (
          <>
            <button type="button" className="glass glass-danger sheet-delete" onClick={() => setConfirmingDelete(true)}>Delete</button>
            {edit && (
              <button type="button" className="glass glass-primary" onClick={() => edit({ kind: 'concert', concert })}>Edit</button>
            )}
          </>
        )}
      </footer>
    </div>
  );
}

type SaveState = 'idle' | 'saving' | 'saved' | 'error';

/**
 * Rate the show: stars and the favourite song save as soon as you pick them; the note saves with its button (or
 * Cmd/Ctrl+Enter), and also goes along whenever the stars change.
 */
function RatingCard({ concert, onChange }: { concert: Concert; onChange?: (concert: Concert) => void }) {
  const [rating, setRating] = useState<number | null>(concert.rating);
  const [note, setNote] = useState(concert.rating_note ?? '');
  const [song, setSong] = useState(concert.favourite_song ?? '');
  const [state, setState] = useState<SaveState>('idle');
  const timer = useRef<number>();
  const latestSong = useRef(song);
  const latest = useRef(0); // only the newest save's answer counts
  const noteChanged = rating !== null && note.trim() !== (concert.rating_note ?? '');

  useEffect(() => () => window.clearTimeout(timer.current), []);

  const save = (nextRating: number | null, nextNote: string, nextSong: string) => {
    const request = ++latest.current;
    setState('saving');
    api
      .post<{ rating: number | null; note: string; favourite_song: string }>('rating/', { rating: nextRating, note: nextNote, favourite_song: nextSong }, { params: { id: concert.id } })
      .then(({ data }) => {
        if (request !== latest.current) return;
        setState('saved');
        onChange?.({ ...concert, rating: data.rating, rating_note: data.note, favourite_song: data.favourite_song });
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
    timer.current = window.setTimeout(() => save(value, note, latestSong.current), 350);
  };

  const pickSong = (next: string) => {
    window.clearTimeout(timer.current); // stars picked a moment ago go along with it
    setSong(next);
    latestSong.current = next;
    save(rating, note, next);
  };

  const clear = () => {
    window.clearTimeout(timer.current);
    setRating(null);
    setNote('');
    setSong('');
    latestSong.current = '';
    save(null, '', '');
  };

  return (
    <SheetSection title="Your rating" tab="rating">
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
            if (e.key === 'Enter' && (e.metaKey || e.ctrlKey) && noteChanged) save(rating, note, song);
          }}
          placeholder={rating === null ? 'Pick your stars first, then add a note' : 'What made it? The opener, the crowd, that encore…'}
          disabled={rating === null}
          maxLength={1000}
          rows={3}
          aria-label="A note about your rating"
        />
        <SongPicker artist={concert.artist} date={concert.date} value={song} onChange={pickSong} disabled={rating === null} />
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
            <button type="button" className="glass glass-primary rating-save" onClick={() => save(rating, note, song)}>
              Save note
            </button>
          )}
        </div>
      </div>
    </SheetSection>
  );
}

/** Everyone, friends or only you. Saves as soon as you pick. */
function VisibilitySection({ concert, shared, upcoming, onChange }: { concert: Concert; shared: boolean; upcoming: boolean; onChange?: (concert: Concert) => void }) {
  const [value, setValue] = useState<Visibility>(concert.visibility);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const pick = (next: Visibility) => {
    setValue(next);
    setBusy(true);
    setError('');
    api
      .post('concert/visibility/', { visibility: next }, { params: { id: concert.id } })
      .then(() => onChange?.({ ...concert, visibility: next }))
      .catch((error) => {
        console.error(error);
        setValue(concert.visibility);
        setError(error.response?.data?.message ?? 'That couldn’t be saved, so it’s still as it was. Please try again.');
      })
      .finally(() => setBusy(false));
  };

  return (
    <SheetSection title="Who can see this" tab="privacy">
      <VisibilityPicker value={value} onChange={pick} upcoming={upcoming} shared={shared} disabled={busy} />
      {error && <Notice className="visibility-error">{error}</Notice>}
    </SheetSection>
  );
}
