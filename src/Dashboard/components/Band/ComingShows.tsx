import { useEffect, useState } from 'react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faChevronRight, faTicket } from '@fortawesome/free-solid-svg-icons';
import { Notice } from '../../../CrowdNote/Message';
import { SearchBox } from '../FestivalPage/SearchBox';
import { useOpenShow } from '../FestivalPage/useOpenShow';
import { api } from '../../../api';
import { SheetSection } from '../EventDetails/EventSheet';
import '../FestivalPage/css/FestivalPage.css';

interface Show {
  event: string;
  date: string;
  location: string;
}

const SHOWN = 5;
const plain = (text: string) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/** An artist's coming shows on Ticketmaster; each opens its page, with prices, tips, a forum and a chat. Nothing if there are none. */
export function ComingShows({ artist }: { artist: string }) {
  const [shows, setShows] = useState<Show[]>([]);
  const [all, setAll] = useState(false);
  const [search, setSearch] = useState('');
  const { open, busy, error } = useOpenShow();

  useEffect(() => {
    let cancelled = false;
    api.get<{ shows: Show[] }>('show-pages/', { params: { artist } }).then(({ data }) => !cancelled && setShows(data.shows)).catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [artist]);

  if (!shows.length) return null;
  const words = plain(search).split(/\s+/).filter(Boolean);
  const found = shows.filter((s) => words.every((w) => plain(s.location).includes(w)));
  const shown = all || words.length ? found : found.slice(0, SHOWN);
  return (
    <section className="band-panel coming-shows">
      <SheetSection title="Coming shows" badge={String(shows.length)}>
        {shows.length > SHOWN && <SearchBox value={search} onChange={setSearch} label="Find a city or venue" />}
        {error && <Notice>{error}</Notice>}
        <ul>
          {shown.map((s) => (
            <li key={s.event}>
              <button type="button" className="glass" disabled={busy !== null} onClick={() => open(s.event, artist)}>
                <FontAwesomeIcon icon={faTicket} />
                <span>
                  <strong>{new Date(`${s.date}T00:00:00Z`).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' })}</strong>
                  <small>{busy === s.event ? 'Opening…' : s.location || 'Place not announced'}</small>
                </span>
                <FontAwesomeIcon icon={faChevronRight} />
              </button>
            </li>
          ))}
        </ul>
        {words.length > 0 && found.length === 0 && <p className="festival-muted" role="status">No shows in “{search.trim()}”.</p>}
        {!all && !words.length && shows.length > SHOWN && <button type="button" className="glass coming-shows-all" onClick={() => setAll(true)}>Show all {shows.length}</button>}
      </SheetSection>
    </section>
  );
}
