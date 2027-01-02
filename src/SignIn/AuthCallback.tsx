import { useEffect } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { FaApple } from 'react-icons/fa';
import { FcGoogle } from 'react-icons/fc';
import { api } from '../api';
import { useAuth } from '../auth';
import { PROVIDER_NAMES, Provider } from './SocialButtons';
import './css/Auth.css';

type Finish =
  | { status: 'in' }
  | { status: 'link'; provider: Provider; email: string }
  | { status: 'new'; provider: Provider; profile: SocialProfile };

export interface SocialProfile {
  fname: string;
  lname: string;
  email: string;
  username: string;
}

// one request per code: React's dev mode runs effects twice, and a code (and our state) work only once
const sent = new Map<string, Promise<Finish | { error: string }>>();

/**
 * Where Google (/auth/google) and Apple (/auth/apple, via api/auth/apple/return/) send people back to.
 * Hands the code to the API and goes on: into the app, to log in (to connect an account that has the
 * same email), or to signup to pick a username.
 */
export function AuthCallback() {
  const { provider = '' } = useParams();
  const navigate = useNavigate();
  const { auth, refresh } = useAuth();
  const checking = auth.status === 'loading';
  // Signing in from the iPhone or Android app (see api/lib/oauth.php): this page is in its sign-in sheet, and only passes
  // the answer on. The app finishes with its own session, which this browser doesn't have.
  const { search } = window.location;
  const toApp = /^(ios|android)-/.test(new URLSearchParams(search).get('state') ?? '') ? `crowdnote://auth/${provider}${search}` : null;

  useEffect(() => {
    if (toApp) {
      window.location.replace(toApp);
      return;
    }
    // Wait for the app's first "who's logged in?" check. Sent alongside, it would carry the session
    // cookie that finishing a sign-in replaces, and could undo the new login.
    if (checking) return;
    const params = new URLSearchParams(window.location.search);
    const code = params.get('code');
    const name = PROVIDER_NAMES[provider as Provider] ?? 'that';
    if (!code) {
      const cancelled = ['access_denied', 'user_cancelled_authorize'].includes(params.get('error') ?? '');
      navigate('/login', { replace: true, state: { authError: cancelled ? null : `Signing in with ${name} didn’t work. Please try again.` } });
      return;
    }
    if (!sent.has(code)) {
      sent.set(code, api
        .post<Finish>('auth/finish/', { provider, code, state: params.get('state') ?? '', fname: params.get('fname') ?? '', lname: params.get('lname') ?? '' })
        .then(({ data }) => data)
        .catch((e) => ({ error: e.response?.data?.message || `Signing in with ${name} didn’t work. Please try again.` })));
    }
    sent.get(code)!.then((result) => {
      if ('error' in result) navigate('/login', { replace: true, state: { authError: result.error } });
      else if (result.status === 'in') refresh().then(() => navigate('/', { replace: true }));
      else if (result.status === 'link') navigate('/login', { replace: true, state: { link: { provider: result.provider, email: result.email } } });
      else navigate('/signup?finish=1', { replace: true, state: { social: { provider: result.provider, profile: result.profile } } });
    });
  }, [provider, navigate, refresh, checking, toApp]);

  return (
    <div className="auth-callback" role="status">
      {provider === 'apple' ? <FaApple className="auth-callback-logo" /> : <FcGoogle className="auth-callback-logo" />}
      <p>Signing you in…</p>
      {toApp && <a href={toApp}>Go back to CrowdNote</a>}
    </div>
  );
}
