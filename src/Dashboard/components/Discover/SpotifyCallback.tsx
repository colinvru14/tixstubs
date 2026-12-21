import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { FaSpotify } from 'react-icons/fa';
import { api } from '../../../api';
import { SpotifyResult } from './Discover';

// one request per code: React's dev mode runs effects twice, and a code (and our state) work only once
const sent = new Map<string, Promise<SpotifyResult>>();

function finish(code: string, state: string): Promise<SpotifyResult> {
  if (!sent.has(code)) {
    sent.set(code, api
      .post('spotify/callback/', { code, state })
      .then(() => 'connected' as const)
      .catch((e) => (['not_allowed', 'expired'].includes(e.response?.data?.error) ? e.response.data.error : 'failed')));
  }
  return sent.get(code)!;
}

/**
 * Where Spotify sends people back to (/spotify/callback?code=...&state=..., or ?error=access_denied).
 * Hands the code to the API, then goes to Discover saying how it went.
 */
export function SpotifyCallback() {
  const navigate = useNavigate();

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const code = params.get('code');
    const state = params.get('state') ?? '';
    const done = (result: SpotifyResult) => navigate('/discover', { replace: true, state: { spotify: result } });
    if (!code) {
      done(params.get('error') === 'access_denied' ? 'denied' : 'failed');
      return;
    }
    finish(code, state).then(done);
  }, [navigate]);

  return (
    <div className="spotify-callback" role="status">
      <FaSpotify className="spotify-callback-logo" aria-hidden="true" />
      <p>Connecting Spotify…</p>
    </div>
  );
}
