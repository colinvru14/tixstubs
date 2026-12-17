import { useEffect, useState } from 'react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faCalendarDays, faCamera, faListOl, faLocationDot, faUserGroup } from '@fortawesome/free-solid-svg-icons';
import { api } from '../../../api';
import { Concert } from '../Home';
import { daysFromToday } from '../EventTile';
import { Fact, SheetEmpty, SheetHero, SheetSection, longDate, splitVenue } from './EventSheet';
import './css/EventDetails.css';

interface Props {
  concert: Concert;
}

interface Song {
  name: string;
  info: string;
}

type Fields = Pick<Concert, 'artist' | 'shared_with' | 'date' | 'location' | 'cover_img'>;

export function ConcertDetails({ concert }: Props) {
  const [setlist, setSetlist] = useState<Song[] | null>(null); // null while loading
  const [editing, setEditing] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [busy, setBusy] = useState(false);
  const [fields, setFields] = useState<Fields>(() => pickFields(concert));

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
      />

      <div className="sheet-body">
        {editing ? (
          <form id="concert-edit" className="sheet-form" onSubmit={save}>
            <label>
              Artist
              <input type="text" value={fields.artist} onChange={setField('artist')} required maxLength={200} />
            </label>
            <label>
              Shared bill with
              <input type="text" value={fields.shared_with} onChange={setField('shared_with')} placeholder="Other headliners" maxLength={500} />
            </label>
            <div className="sheet-form-row">
              <label>
                Date
                <input type="date" value={fields.date} onChange={setField('date')} required />
              </label>
              <label>
                Venue
                <input type="text" value={fields.location} onChange={setField('location')} placeholder="Venue, City" />
              </label>
            </div>
            <label>
              Cover image
              <input type="url" value={fields.cover_img} onChange={setField('cover_img')} placeholder="https://…" />
            </label>
          </form>
        ) : (
          <>
            <div className="sheet-facts">
              <Fact icon={<FontAwesomeIcon icon={faCalendarDays} />} label="Date" value={longDate(concert.date)} />
              <Fact icon={<FontAwesomeIcon icon={faLocationDot} />} label="Venue" value={venue} detail={city} />
            </div>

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

            <div className="sheet-pair">
              <SheetSection title="Photos">
                <SheetEmpty icon={<FontAwesomeIcon icon={faCamera} />}>No photos yet</SheetEmpty>
              </SheetSection>
              <SheetSection title="Went with">
                <SheetEmpty icon={<FontAwesomeIcon icon={faUserGroup} />}>Nobody added yet</SheetEmpty>
              </SheetSection>
            </div>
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

function pickFields(concert: Concert): Fields {
  return {
    artist: concert.artist ?? '',
    shared_with: concert.shared_with ?? '',
    date: concert.date ?? '',
    location: concert.location ?? '',
    cover_img: concert.cover_img ?? '',
  };
}
