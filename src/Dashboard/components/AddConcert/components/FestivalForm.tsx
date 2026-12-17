import { useEffect, useState } from 'react';
import { api } from '../../../../api';
import { EventTile, invalidateList } from '../../EventTile';
import { Field } from './FormParts';
import './css/AddForm.css';

const SAMPLE = {
  festival: 'Download Festival',
  start_date: '2023-06-07',
  end_date: '2023-06-10',
  location: 'Castle Donington, England',
  cover_img: 'https://prismic-images.tmol.io/ticketmaster-tm-au/1efe8ad1-f596-440f-bb51-ef4f39463e89_ColdChiselCrowd_Jan2020_JyeTalbotImagery-122.jpg?auto=compress,format&rect=0,0,2560,1707&w=900&h=600',
};

const EMPTY = { festival: '', start_date: '', end_date: '', location: '', cover_img: '' };
type Fields = typeof EMPTY;

interface Props {
  onAdded: () => void;
  onCancel: () => void;
}

export function FestivalForm({ onAdded, onCancel }: Props) {
  const [fields, setFields] = useState<Fields>(EMPTY);
  const [nameQuery, setNameQuery] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  // Look up a photo for the festival once typing pauses for a second.
  useEffect(() => {
    const name = nameQuery.trim();
    if (!name) return;
    let cancelled = false;
    const timer = setTimeout(() => {
      api
        .get<{ url: string | null }>('artist-image/', { params: { artist: name } })
        .then(({ data }) => {
          if (!cancelled && data.url) setFields((f) => ({ ...f, cover_img: data.url as string }));
        })
        .catch((e) => console.error(e));
    }, 1000);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [nameQuery]);

  const set = (name: keyof Fields) => (event: React.ChangeEvent<HTMLInputElement>) => {
    const value = event.target.value;
    setFields((f) => {
      const next = { ...f, [name]: value };
      // a one-day festival unless told otherwise; and never ending before it starts
      if (name === 'start_date' && (!f.end_date || f.end_date < value)) next.end_date = value;
      return next;
    });
    if (name === 'festival') setNameQuery(value);
  };

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    api
      .post('festivals/', fields)
      .then(() => {
        invalidateList('festivals/');
        onAdded();
      })
      .catch((e) => {
        console.error(e);
        setBusy(false);
        setError(e.response?.data?.message ?? "Couldn't add this festival. Please try again.");
      });
  };

  return (
    <div className="add-layout">
      <form onSubmit={handleSubmit} className="add-card glass-panel">
        <div className="add-fields">
          <Field label="Festival" required>
            <input className="glass-input" type="text" value={fields.festival} onChange={set('festival')} required maxLength={200} placeholder="e.g. Osheaga 2025" />
          </Field>
          <div className="add-row even">
            <Field label="First day" required>
              <input className="glass-input" type="date" value={fields.start_date} onChange={set('start_date')} required />
            </Field>
            <Field label="Last day" required>
              <input className="glass-input" type="date" value={fields.end_date} min={fields.start_date || undefined} onChange={set('end_date')} required />
            </Field>
          </div>
          <Field label="Where">
            <input className="glass-input" type="text" value={fields.location} onChange={set('location')} maxLength={200} placeholder="Park or venue, City" />
          </Field>
          <Field label="Cover image" hint="Found for you from the festival's name. Paste a link to use another photo.">
            <input className="glass-input" type="url" value={fields.cover_img} onChange={set('cover_img')} placeholder="https://…" />
          </Field>
        </div>

        <footer className="add-actions">
          {error && <p className="add-error" role="alert">{error}</p>}
          <button type="button" className="glass" onClick={onCancel} disabled={busy}>Cancel</button>
          <button type="submit" className="glass glass-primary" disabled={busy}>{busy ? 'Adding…' : 'Add festival'}</button>
        </footer>
      </form>

      <aside className="add-preview">
        <p className="add-preview-label">Preview</p>
        <EventTile
          preview
          title={fields.festival || SAMPLE.festival}
          location={fields.location || (fields.festival ? '' : SAMPLE.location)}
          coverImg={fields.cover_img || SAMPLE.cover_img}
          start={fields.start_date || SAMPLE.start_date}
          end={fields.end_date || (fields.start_date ? fields.start_date : SAMPLE.end_date)}
        />
        <p className="add-preview-caption">This is how it'll look in your collection.</p>
      </aside>
    </div>
  );
}
