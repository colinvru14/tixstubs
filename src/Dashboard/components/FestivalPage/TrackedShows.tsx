import { useEffect, useState } from 'react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faArrowUpRightFromSquare } from '@fortawesome/free-solid-svg-icons';
import { api } from '../../../api';
import { EventTile, TileGrid } from '../EventTile';
import { money } from './money';
import { useOpenFestivalPage } from './openFestivalPage';
import './css/FestivalPage.css';

interface Tracked {
  id: number;
  name: string;
  location: string;
  start_date: string;
  cover_img: string;
  price: { amount: number; fees: boolean; currency: string; seller: string; by: string; url: string } | null;
}

/** Shows whose prices you're tracking, under your upcoming ones. Nothing if there are none. */
export function TrackedShows() {
  const [shows, setShows] = useState<Tracked[]>([]);
  const openPage = useOpenFestivalPage();

  useEffect(() => {
    let cancelled = false;
    api.get<{ shows: Tracked[] }>('show-pages/').then(({ data }) => !cancelled && setShows(data.shows)).catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  if (!shows.length || !openPage) return null;
  return (
    <section className="tracked-shows">
      <div className="section-head">
        <h2>Tracking prices</h2>
        <span className="count">{shows.length}</span>
      </div>
      <TileGrid>
        {shows.map((s) => (
          <div key={s.id}>
            <EventTile title={s.name} location={s.location} coverImg={s.cover_img} start={s.start_date} onClick={() => openPage(s.id, 'show')} />
            {s.price && (
              <p className="tracked-price">
                <strong>{money(s.price.amount, s.price.currency)}</strong> on {s.price.seller}, {s.price.fees ? 'with' : 'before'} fees
                <a href={s.price.url} target="_blank" rel="noopener noreferrer">{s.price.by} <FontAwesomeIcon icon={faArrowUpRightFromSquare} /></a>
              </p>
            )}
          </div>
        ))}
      </TileGrid>
    </section>
  );
}
