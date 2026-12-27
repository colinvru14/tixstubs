import { useState } from 'react';
import { FaSpotify } from 'react-icons/fa';
import { Notice } from '../../../CrowdNote/Message';
import { api } from '../../../api';
import { timeAgo } from '../People';
import { SpotifyStatus } from './useDiscover';

interface Props {
  status: SpotifyStatus;
  /** The connection changed (refreshed or disconnected): the page's picks change with it. */
  onChange: (status: SpotifyStatus) => void;
}

/** Start connecting: the server gives the Spotify page to go to, which comes back to /spotify/callback. */
export function connectSpotify(): Promise<void> {
  return api.post<{ url: string }>('spotify/connect/', {}).then(({ data }) => {
    window.location.assign(data.url);
  });
}

/** Connecting Spotify, or what's connected: the artists read from it, refresh and disconnect. */
export function SpotifyCard({ status, onChange }: Props) {
  const [busy, setBusy] = useState<'connect' | 'refresh' | 'disconnect' | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState('');

  const run = (what: 'connect' | 'refresh' | 'disconnect') => {
    setBusy(what);
    setError('');
    const call =
      what === 'connect' ? connectSpotify() :
      what === 'refresh' ? api.post<SpotifyStatus>('spotify/', {}).then(({ data }) => onChange(data)) :
      api.delete<SpotifyStatus>('spotify/').then(({ data }) => onChange(data));
    call
      // connecting leaves the page for Spotify's, so the button stays busy unless it fails
      .then(() => what !== 'connect' && setBusy(null))
      .catch((e) => {
        setError(e.response?.data?.message || "Spotify didn't answer. Try again in a moment.");
        setBusy(null);
      })
      .finally(() => setConfirming(false));
  };

  if (!status.connected || status.broken) {
    return (
      <section className="spotify-card" aria-label="Spotify">
        <header className="spotify-head">
          <FaSpotify className="spotify-logo" aria-hidden="true" />
          <h2>{status.broken ? 'Connect Spotify again' : 'Add what you listen to'}</h2>
        </header>
        <p className="spotify-text">
          {status.broken
            ? 'Spotify stopped letting CrowdNote read your artists. Connect again to keep your picks up to date.'
            : 'Connect Spotify and we’ll add the artists you play most and follow to your picks. We only read them, and never post anything.'}
        </p>
        {status.available ? (
          <button type="button" className="glass spotify-connect" onClick={() => run('connect')} disabled={busy !== null}>
            <FaSpotify aria-hidden="true" />
            {busy === 'connect' ? 'Opening Spotify…' : status.broken ? 'Connect again' : 'Connect Spotify'}
          </button>
        ) : (
          <p className="spotify-off">Connecting Spotify isn’t switched on yet.</p>
        )}
        {error && <Notice className="spotify-error">{error}</Notice>}
      </section>
    );
  }

  return (
    <section className="spotify-card connected" aria-label="Spotify">
      <header className="spotify-head">
        <FaSpotify className="spotify-logo" aria-hidden="true" />
        <div>
          <h2>Spotify</h2>
          <p className="spotify-who">
            {status.name}
            {status.synced_at && <> · updated {timeAgo(status.synced_at)}</>}
          </p>
        </div>
      </header>
      {status.artists.length > 0 ? (
        <ul className="spotify-faces" aria-label="Artists you play most">
          {status.artists.slice(0, 8).map((a) => (
            <li key={a.name}>
              <a href={a.url || undefined} target="_blank" rel="noopener noreferrer" title={`${a.name} on Spotify`}>
                <Face name={a.name} image={a.image} />
                <span className="spotify-face-name">{a.name}</span>
              </a>
            </li>
          ))}
        </ul>
      ) : (
        <p className="spotify-text">Spotify hasn’t told us your top artists yet. Play some more, then refresh.</p>
      )}
      <div className={`spotify-actions${confirming ? ' confirming' : ''}`}>
        {confirming ? (
          <>
            <span>Disconnect Spotify?</span>
            <button type="button" className="glass" onClick={() => setConfirming(false)} disabled={busy !== null}>Cancel</button>
            <button type="button" className="glass glass-danger" onClick={() => run('disconnect')} disabled={busy !== null}>
              {busy === 'disconnect' ? 'Disconnecting…' : 'Disconnect'}
            </button>
          </>
        ) : (
          <>
            <button type="button" className="glass" onClick={() => run('refresh')} disabled={busy !== null}>
              {busy === 'refresh' ? 'Refreshing…' : 'Refresh'}
            </button>
            <button type="button" className="spotify-disconnect" onClick={() => setConfirming(true)}>Disconnect</button>
          </>
        )}
      </div>
      {error && <Notice className="spotify-error">{error}</Notice>}
    </section>
  );
}

/** An artist's round Spotify photo, or their first letter if there's none or it won't load. */
function Face({ name, image }: { name: string; image: string }) {
  const [broken, setBroken] = useState(false);
  return image && !broken
    ? <img src={image} alt="" loading="lazy" onError={() => setBroken(true)} />
    : <span className="spotify-face-letter">{name[0]}</span>;
}
