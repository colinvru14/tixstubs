import { useState } from 'react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import {
  faArrowUpRightFromSquare, faCheck, faCircleExclamation, faLocationDot, faRotateRight, faStar, faTicket, faWandMagicSparkles, faXmark,
} from '@fortawesome/free-solid-svg-icons';
import { FaSpotify } from 'react-icons/fa';
import { EmptyState, Notice, SheetEmpty } from '../../../CrowdNote/Message';
import { api } from '../../../api';
import { NavItem } from '../../../CrowdNote';
import { EventTile, invalidateList } from '../EventTile';
import { useOpenShow } from '../FestivalPage/useOpenShow';
import { timeAgo } from '../People';
import { AreaPicker } from './AreaPicker';
import { SpotifyCard, connectSpotify } from './SpotifyCard';
import { DiscoverPage, DiscoverShow, useDiscover } from './useDiscover';
import './css/Discover.css';

/** How connecting Spotify went, from the /spotify/callback page. */
export type SpotifyResult = 'connected' | 'denied' | 'not_allowed' | 'expired' | 'failed';

interface Props {
  spotifyResult: SpotifyResult | null;
  onDismissResult: () => void;
  onGoTo: (nav: NavItem) => void;
}

/** Upcoming shows near you: your own artists coming to town, and more in the sound you like. */
export function Discover({ spotifyResult, onDismissResult, onGoTo }: Props) {
  const { page, failed, loading, reload, setPage } = useDiscover();
  const [editingArea, setEditingArea] = useState(false);
  // the picks are being worked out again (new area, Spotify changed): show the skeleton, not the old ones
  const [rebuilding, setRebuilding] = useState(false);
  const rebuild = () => {
    setRebuilding(true);
    reload().finally(() => setRebuilding(false));
  };

  if (!page) {
    return failed ? (
      <EmptyState icon={faCircleExclamation} title="Couldn’t load Discover" role="alert">
        Check your connection and try again.
        <button className="glass empty-action" onClick={() => reload()}>
          <FontAwesomeIcon icon={faRotateRight} /> Try again
        </button>
      </EmptyState>
    ) : (
      <DiscoverSkeleton />
    );
  }

  if (!page.ready) {
    return (
      <EmptyState icon={faLocationDot} title="Discover isn’t switched on yet">
        Finding shows near you needs Ticketmaster, which isn’t set up on this server.
      </EmptyState>
    );
  }

  const notice = spotifyResult && <SpotifyNotice result={spotifyResult} onClose={onDismissResult} />;
  const spotify = (
    <SpotifyCard
      status={page.spotify}
      onChange={(status) => {
        setPage((p) => ({ ...p, spotify: status }));
        rebuild();
      }}
    />
  );

  if (!page.area) {
    return (
      <div className="discover">
        {notice}
        <div className="discover-setup">
          <AreaPicker area={null} onSaved={(area) => { setPage((p) => ({ ...p, area })); rebuild(); }} />
          {spotify}
        </div>
      </div>
    );
  }

  const { area, taste, sections } = page;
  const nothingToGoOn = taste.artists.length === 0;

  return (
    <div className="discover">
      {notice}
      <div className="discover-top">
        <section className="taste-card" aria-label="What your picks are based on">
          <p className="taste-area">
            <FontAwesomeIcon icon={faLocationDot} />
            <span>Near <strong>{area.label}</strong>, within {area.radius_km} km</span>
            <button type="button" className="taste-change" onClick={() => setEditingArea(!editingArea)} aria-expanded={editingArea}>
              Change
            </button>
          </p>
          {editingArea && (
            <AreaPicker
              area={area}
              onCancel={() => setEditingArea(false)}
              onCleared={() => {
                setEditingArea(false);
                setPage((p) => ({ ...p, area: null, sections: { favorites: [], sound: [] } }));
              }}
              onSaved={(next) => {
                setEditingArea(false);
                setPage((p) => ({ ...p, area: next }));
                rebuild();
              }}
            />
          )}
          {nothingToGoOn ? (
            <SheetEmpty icon={<FontAwesomeIcon icon={faWandMagicSparkles} />}>Add shows you’ve been to and rate them, or connect Spotify, and we’ll find more like them.</SheetEmpty>
          ) : (
            <>
              <h2 className="taste-heading">Picked from</h2>
              <ul className="taste-artists">
                {taste.artists.map((a) => (
                  <li key={a.name} className="taste-artist">
                    {a.name}
                    {a.rating !== null && a.rating >= 4 && (
                      <span className="taste-badge" title={`You gave them ${a.rating} stars`}>
                        <FontAwesomeIcon icon={faStar} /> {a.rating}
                      </span>
                    )}
                    {a.spotify && <FaSpotify className="taste-spotify" title="From your Spotify" />}
                  </li>
                ))}
              </ul>
              {taste.sounds.length > 0 && (
                <p className="taste-sounds">
                  Your sound: {taste.sounds.join(' · ')}
                </p>
              )}
            </>
          )}
        </section>
        {spotify}
      </div>

      {nothingToGoOn ? (
        <EmptyState title="Nothing to go on yet" icon={faWandMagicSparkles}>
          Your picks come from the shows you’ve added and how you rated them, plus your Spotify if you connect it.
          <span className="empty-actions">
            <button className="glass glass-primary empty-action" onClick={() => onGoTo('home')}>
              <FontAwesomeIcon icon={faTicket} /> Add a show
            </button>
            {page.spotify.available && !page.spotify.connected && (
              <button className="glass empty-action" onClick={() => connectSpotify().catch(() => {})}>
                <FaSpotify /> Connect Spotify
              </button>
            )}
          </span>
        </EmptyState>
      ) : rebuilding || (loading && !page.built_at) ? (
        <DiscoverSkeleton label={`Finding shows near ${area.label}…`} />
      ) : (
        <>
          <ShowSection
            title="Your artists, coming to town"
            hint={`Playing within ${area.radius_km} km in the next year`}
            shows={sections.favorites}
            setPage={setPage}
            empty={
              <>
                None of your artists are playing within {area.radius_km} km in the next year.
                {area.radius_km < 200 && <WiderButton area={area} onSaved={(next) => { setPage((p) => ({ ...p, area: next })); rebuild(); }} />}
              </>
            }
          />
          <ShowSection
            title="More in your sound"
            hint="Shows in the next six months like the ones you love"
            shows={sections.sound}
            setPage={setPage}
            empty={<>Nothing in your sound nearby in the next six months.</>}
          />
          <p className="discover-credit">
            Shows and tickets from Ticketmaster
            {page.built_at && <> · Updated {timeAgo(page.built_at)}</>}
            {' · '}
            <button type="button" onClick={() => rebuild()} disabled={loading}>Look again</button>
          </p>
        </>
      )}
    </div>
  );
}

/** "Look within 100 km": the next radius up, in one press. */
function WiderButton({ area, onSaved }: { area: NonNullable<DiscoverPage['area']>; onSaved: (a: NonNullable<DiscoverPage['area']>) => void }) {
  const next = [25, 50, 100, 200].find((r) => r > area.radius_km) ?? 200;
  const [busy, setBusy] = useState(false);
  return (
    <button
      type="button"
      className="glass empty-action"
      disabled={busy}
      onClick={() => {
        setBusy(true);
        api.post('discover/area/', { radius_km: next }).then(({ data }) => onSaved(data.area)).catch(() => setBusy(false));
      }}
    >
      {busy ? 'Looking…' : `Look within ${next} km`}
    </button>
  );
}

interface SectionProps {
  title: string;
  hint: string;
  shows: DiscoverShow[];
  empty: React.ReactNode;
  setPage: (update: (p: DiscoverPage) => DiscoverPage) => void;
}

function ShowSection({ title, hint, shows, empty, setPage }: SectionProps) {
  return (
    <section className="discover-section">
      <div className="section-head">
        <h2>{title}</h2>
        {shows.length > 0 && <span className="count">{shows.length}</span>}
      </div>
      <p className="discover-hint">{hint}</p>
      {shows.length === 0 ? (
        <div className="discover-none">{empty}</div>
      ) : (
        <div className="tile-grid discover-grid">
          {shows.map((show) => (
            <ShowCard key={show.id} show={show} setPage={setPage} />
          ))}
        </div>
      )}
    </section>
  );
}

function money({ min, currency }: { min: number; currency: string }) {
  try {
    return new Intl.NumberFormat(undefined, { style: 'currency', currency, maximumFractionDigits: 0 }).format(min);
  } catch {
    return `${Math.round(min)} ${currency}`;
  }
}

function showTime(time: string) {
  const [h, m] = time.split(':').map(Number);
  if (Number.isNaN(h)) return '';
  return new Date(2000, 0, 1, h, m).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}

/** A suggested show: the ticket, why it's here, and ways to act on it. */
function ShowCard({ show, setPage }: { show: DiscoverShow; setPage: SectionProps['setPage'] }) {
  const [state, setState] = useState<'idle' | 'adding' | 'added' | 'failed'>('idle');
  const page = useOpenShow();
  const location = [show.venue, show.city.split(',')[0]].filter(Boolean).join(', ');

  const going = () => {
    setState('adding');
    api
      .post('concerts/', { artist: show.artist, shared_with: show.with, date: show.date, location, cover_img: show.image })
      .then(() => {
        setState('added');
        invalidateList('concerts/');
      })
      .catch(() => setState('failed'));
  };
  const hide = () => setPage((p) => ({
    ...p,
    sections: {
      favorites: p.sections.favorites.filter((s) => s.id !== show.id),
      sound: p.sections.sound.filter((s) => s.id !== show.id),
    },
  }));

  const facts = [
    showTime(show.time),
    show.more_dates > 0 && `+${show.more_dates} more date${show.more_dates === 1 ? '' : 's'}`,
    show.price && `From ${money(show.price)}`,
  ].filter(Boolean);

  return (
    <article className={`discover-card${state === 'added' ? ' added' : ''}`}>
      <EventTile title={show.artist} sharedWith={show.with} location={`${show.venue}${show.city ? `, ${show.city}` : ''}`} coverImg={show.image} start={show.date} />
      <div className="discover-card-foot">
        <p className="discover-why">{show.reason}</p>
        {show.title && <p className="discover-title">{show.title}</p>}
        {facts.length > 0 && <p className="discover-facts">{facts.join(' · ')}</p>}
        <div className="discover-actions">
          {state === 'added' ? (
            <span className="discover-added">
              <FontAwesomeIcon icon={faCheck} /> In your Upcoming
            </span>
          ) : (
            <>
              {show.url && (
                <a className="glass glass-primary" href={show.url} target="_blank" rel="noopener noreferrer">
                  Tickets <FontAwesomeIcon icon={faArrowUpRightFromSquare} />
                </a>
              )}
              <button type="button" className="glass" onClick={going} disabled={state === 'adding'} title="Add it to your Upcoming shows">
                {state === 'adding' ? 'Adding…' : state === 'failed' ? 'Try again' : 'I’m going'}
              </button>
            </>
          )}
          <button type="button" className="glass" onClick={() => page.open(show.id, show.artist)} disabled={page.busy !== null} title={page.error || 'Ticket prices, tips and a chat for this show'}>
            {page.busy ? 'Opening…' : page.error ? 'Try again' : 'Prices'}
          </button>
          <button type="button" className="discover-hide" onClick={hide} aria-label={`Hide ${show.artist}`} title="Hide">
            <FontAwesomeIcon icon={faXmark} />
          </button>
        </div>
      </div>
    </article>
  );
}

const NOTICES: Record<SpotifyResult, { title: string; text: string; good?: boolean }> = {
  connected: { title: 'Spotify connected', text: 'Your picks now include the artists you play most and follow.', good: true },
  denied: { title: 'Spotify wasn’t connected', text: 'No problem. You can connect it any time.' },
  not_allowed: {
    title: 'Spotify didn’t let CrowdNote in yet',
    text: 'CrowdNote’s Spotify access is still in testing, and Spotify only allows accounts that have been added to it by hand. Your picks still come from the shows you’ve added.',
  },
  expired: { title: 'That took too long', text: 'Connecting Spotify timed out, or started in another tab. Please try again.' },
  failed: { title: 'Spotify didn’t answer', text: 'Something went wrong connecting Spotify. Please try again in a moment.' },
};

function SpotifyNotice({ result, onClose }: { result: SpotifyResult; onClose: () => void }) {
  const n = NOTICES[result];
  return (
    <div className={`discover-notice${n.good ? ' good' : ''}`} role="status">
      <FaSpotify className="discover-notice-logo" aria-hidden="true" />
      <div>
        <strong>{n.title}</strong>
        <p>{n.text}</p>
      </div>
      <button type="button" className="discover-notice-close" onClick={onClose} aria-label="Dismiss">
        <FontAwesomeIcon icon={faXmark} />
      </button>
    </div>
  );
}

function DiscoverSkeleton({ label = 'Loading' }: { label?: string }) {
  return (
    <section className="discover-section" aria-busy="true" aria-label={label}>
      {label !== 'Loading' && <Notice tone="busy" className="discover-finding">{label}</Notice>}
      <div className="section-head">
        <span className="skeleton-heading" />
      </div>
      <div className="tile-grid discover-grid">
        {[0, 1, 2].map((i) => (
          <div key={i} className="discover-card skeleton">
            <div className="tile skeleton" aria-hidden="true">
              <div className="tile-ticket">
                <div className="tile-stub" />
                <div className="skeleton-lines"><span className="skeleton-chip" /><span className="skeleton-title" /><span className="skeleton-line" /></div>
              </div>
            </div>
            <div className="discover-card-foot"><span className="skeleton-line" /></div>
          </div>
        ))}
      </div>
    </section>
  );
}
