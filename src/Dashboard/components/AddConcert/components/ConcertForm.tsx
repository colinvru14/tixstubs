import { useEffect, useState } from 'react';
import { Notice } from '../../../../CrowdNote/Message';
import { api } from '../../../../api';
import { EventTile, daysFromToday, invalidateList } from '../../EventTile';
import { CoverField, Field, RatingPicker } from './FormParts';
import type { Concert } from '../../Home';
import { Visibility, VisibilityPicker } from '../../Visibility';
import { ImportedConcert, ImportLink } from './ImportLink';
import '../../EventDetails/css/EventDetails.css'; // the rating styles
import './css/AddForm.css';

/** What the preview shows until the matching field is filled in. */
const SAMPLE = {
  artist: 'The Hamstring Ticklers',
  date: '2023-03-17',
  location: 'Budweiser Stage, Toronto',
  cover_img: 'https://prismic-images.tmol.io/ticketmaster-tm-au/1efe8ad1-f596-440f-bb51-ef4f39463e89_ColdChiselCrowd_Jan2020_JyeTalbotImagery-122.jpg?auto=compress,format&rect=0,0,2560,1707&w=900&h=600',
};

const EMPTY = { artist: '', shared_with: '', date: '', location: '', cover_img: '' };
type Fields = typeof EMPTY;

interface Props {
  /** Edit this concert instead of adding a new one. */
  concert?: Concert;
  /** Called once the concert is saved, with its date (to show the right list). */
  onDone: (date: string) => void;
  onCancel: () => void;
  /** Open the import-your-whole-history screen instead (adding only). */
  onImportHistory?: () => void;
}

export function ConcertForm({ concert, onDone, onCancel, onImportHistory }: Props) {
  const [fields, setFields] = useState<Fields>(() =>
    concert
      ? { artist: concert.artist, shared_with: concert.shared_with, date: concert.date, location: concert.location, cover_img: concert.cover_img }
      : EMPTY,
  );
  const [rating, setRating] = useState<number | null>(concert?.rating ?? null);
  const [note, setNote] = useState(concert?.rating_note ?? '');
  const [song, setSong] = useState(concert?.favourite_song ?? '');
  const [visibility, setVisibility] = useState<Visibility>(concert?.visibility ?? 'public');
  const [artistQuery, setArtistQuery] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const upcoming = fields.date !== '' && (daysFromToday(fields.date) ?? -1) >= 0;

  // Look up a photo of the artist once typing pauses for a second.
  useEffect(() => {
    const artist = artistQuery.trim();
    if (!artist) return;
    let cancelled = false;
    const timer = setTimeout(() => {
      api
        .get<{ url: string | null }>('artist-image/', { params: { artist } })
        .then(({ data }) => {
          if (!cancelled && data.url) setFields((f) => ({ ...f, cover_img: data.url as string }));
        })
        .catch((e) => console.error(e));
    }, 1000);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [artistQuery]);

  const set = (name: keyof Fields, lookUpPhoto = true) => (event: React.ChangeEvent<HTMLInputElement>) => {
    const value = event.target.value;
    setFields((f) => ({ ...f, [name]: value }));
    // editing: keep the photo they have; Find a photo is there if they want a new one
    if (name === 'artist' && lookUpPhoto && !concert) setArtistQuery(value);
  };

  /** Fills the form (and the preview) from a Ticketmaster link. The photo usually comes with it. */
  const handleImport = (concert: ImportedConcert) => {
    setArtistQuery(concert.cover_img ? '' : concert.artist);
    setFields((f) => ({
      ...f,
      artist: concert.artist,
      date: concert.date,
      location: concert.location,
      cover_img: concert.cover_img || f.cover_img,
    }));
  };

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    const rated = !upcoming && rating !== null;
    const save = concert
      ? // who can see it goes first: a new rating never shows to more people than it should, and if it's refused nothing's half saved
        (visibility !== concert.visibility ? api.post('concert/visibility/', { visibility }, { params: { id: concert.id } }) : Promise.resolve())
        .then(() => api.post('concert/', fields, { params: { id: concert.id } }))
        .then(() => {
          // the rating has its own endpoint; only touch it if it changed (it moves the show up feeds)
          const newNote = rated ? note.trim() : '';
          const newSong = rated ? song : '';
          const changed = !upcoming && (rating !== concert.rating || newNote !== concert.rating_note || newSong !== concert.favourite_song);
          return changed ? api.post('rating/', { rating: rated ? rating : null, note: newNote, favourite_song: newSong }, { params: { id: concert.id } }) : null;
        })
      : api.post('concerts/', { ...fields, rating: rated ? rating : null, rating_note: rated ? note : '', favourite_song: rated ? song : '', visibility });
    save
      .then(() => {
        invalidateList('concerts/');
        onDone(fields.date);
      })
      .catch((e) => {
        console.error(e);
        setBusy(false);
        setError(e.response?.data?.message ?? (concert ? "Couldn't save your changes. Please try again." : "Couldn't add this concert. Please try again."));
      });
  };

  return (
    <div className="add-layout">
      <form onSubmit={handleSubmit} className="add-card glass-panel">
        {!concert && onImportHistory && (
          <>
            <ImportLink onImport={handleImport} onImportHistory={onImportHistory} />
            <div className="add-divider"><span>or fill it in yourself</span></div>
          </>
        )}

        <div className="add-fields">
          <Field label="Artist" required>
            <input className="glass-input" type="text" value={fields.artist} onChange={set('artist')} required maxLength={200} placeholder="Who did you see?" />
          </Field>
          <Field label="Shared bill with" hint="Other headliners on the night, if it was a shared bill.">
            <input className="glass-input" type="text" value={fields.shared_with} onChange={set('shared_with')} maxLength={500} placeholder="e.g. Headstones & Finger Eleven" />
          </Field>
          <div className="add-row">
            <Field label="Date" required>
              <input className="glass-input" type="date" value={fields.date} onChange={set('date')} required />
            </Field>
            <Field label="Venue">
              <input className="glass-input" type="text" value={fields.location} onChange={set('location')} maxLength={200} placeholder="Venue, City" />
            </Field>
          </div>
          <CoverField value={fields.cover_img} onChange={(url) => setFields((f) => ({ ...f, cover_img: url }))} name={fields.artist} what="artist" />
        </div>

        <RatingPicker
          rating={rating}
          note={note}
          song={song}
          artist={fields.artist}
          date={fields.date}
          onRating={setRating}
          onNote={setNote}
          onSong={setSong}
          upcoming={upcoming}
        />

        <section className="add-rating">
          <div className="add-section-head"><h2>Who can see this</h2></div>
          <VisibilityPicker value={visibility} onChange={setVisibility} upcoming={upcoming} shared={(concert?.friends.length ?? 0) > 0} disabled={busy} />
        </section>

        <footer className="add-actions">
          {error && <Notice className="add-error">{error}</Notice>}
          <button type="button" className="glass" onClick={onCancel} disabled={busy}>Cancel</button>
          <button type="submit" className="glass glass-primary" disabled={busy}>
            {concert ? (busy ? 'Saving…' : 'Save changes') : busy ? 'Adding…' : 'Add concert'}
          </button>
        </footer>
      </form>

      <aside className="add-preview">
        <p className="add-preview-label">Preview</p>
        <EventTile
          festival={concert?.festival}
          preview
          title={fields.artist || SAMPLE.artist}
          sharedWith={fields.shared_with}
          location={fields.location || (fields.artist ? '' : SAMPLE.location)}
          coverImg={fields.cover_img || SAMPLE.cover_img}
          start={fields.date || SAMPLE.date}
          rating={upcoming ? null : rating}
          visibility={visibility}
        />
        <p className="add-preview-caption">{concert ? 'Your ticket, with your changes.' : 'This is how it\'ll look in your collection.'}</p>
      </aside>
    </div>
  );
}
