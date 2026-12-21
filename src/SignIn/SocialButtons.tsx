import { useEffect, useState } from 'react';
import { FaApple } from 'react-icons/fa';
import { FcGoogle } from 'react-icons/fc';
import { api } from '../api';

export type Provider = 'google' | 'apple';
export const PROVIDER_NAMES: Record<Provider, string> = { google: 'Google', apple: 'Apple' };

let known: Record<Provider, boolean> | null = null;

/** "Continue with Google" and "Continue with Apple", for the ones set up on this server (none: nothing shows). */
export function SocialButtons({ onError }: { onError: (message: string) => void }) {
  const [ready, setReady] = useState(known);
  const [busy, setBusy] = useState<Provider | null>(null);

  useEffect(() => {
    if (known) return;
    api.get<Record<Provider, boolean>>('auth/providers/').then(({ data }) => {
      known = data;
      setReady(data);
    }).catch(() => {});
  }, []);

  const go = (provider: Provider) => {
    setBusy(provider);
    api
      .post<{ url: string }>('auth/start/', { provider })
      .then(({ data }) => window.location.assign(data.url))
      .catch((e) => {
        setBusy(null);
        onError(e.response?.data?.message || `Couldn’t reach ${PROVIDER_NAMES[provider]}. Please try again.`);
      });
  };

  const providers = (['google', 'apple'] as Provider[]).filter((p) => ready?.[p]);
  if (providers.length === 0) return null;

  return (
    <>
      <div className="auth-or"><span>or</span></div>
      <div className="auth-social">
        {providers.map((p) => (
          <button key={p} type="button" className={`glass auth-social-button ${p}`} onClick={() => go(p)} disabled={busy !== null}>
            {p === 'google' ? <FcGoogle aria-hidden="true" /> : <FaApple aria-hidden="true" />}
            {busy === p ? `Opening ${PROVIDER_NAMES[p]}…` : `Continue with ${PROVIDER_NAMES[p]}`}
          </button>
        ))}
      </div>
    </>
  );
}
