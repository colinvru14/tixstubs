import { FormEvent, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faCircleInfo, faLock, faUser } from '@fortawesome/free-solid-svg-icons';
import { Notice } from '../CrowdNote/Message';
import { api } from '../api';
import { useAuth } from '../auth';
import { AuthField, AuthLayout, PROVIDER_NAMES, Provider, SocialButtons } from '../SignIn';
import { InviteNotice, pendingInvite } from '../Invite';

interface LoginState {
  /** Where they were going, from a notification or an email. */
  go?: string;
  /** Back from Google or Apple with the email of a password account: log in once to connect them. */
  link?: { provider: Provider; email: string };
  authError?: string | null;
}

export function Login() {
  const navigate = useNavigate();
  const { refresh } = useAuth();
  const state = (useLocation().state ?? {}) as LoginState;
  const [invite] = useState(pendingInvite); // came from an emailed invite
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState(state.authError ?? '');
  const [busy, setBusy] = useState(false);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    api
      .post('login/', { username, password })
      .then(({ data }) => {
        if (data.status === 1) return refresh().then(() => navigate(state.go ?? '/', { replace: true }));
        setError('That username and password don’t match.');
        setBusy(false);
      })
      .catch((e) => {
        setError(e.response?.status === 429 ? e.response.data.message : 'Something went wrong on our end. Please try again in a moment.');
        setBusy(false);
      });
  };

  return (
    <AuthLayout page="login" title="Welcome back" subtitle="Log in to your shows, your ratings and what your friends thought.">
      {invite && <InviteNotice invite={invite} />}
      {state.link && (
        <p className="auth-notice">
          <FontAwesomeIcon icon={faCircleInfo} />
          <span>
            You already have a CrowdNote account with <strong>{state.link.email}</strong>. Log in with your password once to
            connect {PROVIDER_NAMES[state.link.provider]}, and after that it signs you straight in.
          </span>
        </p>
      )}
      <form className="auth-form" onSubmit={submit}>
        <AuthField
          id="username" icon={faUser} label="Username" placeholder="Username" autoComplete="username"
          value={username} onChange={(e) => setUsername(e.target.value)} required autoFocus
        />
        <AuthField
          id="password" icon={faLock} label="Password" type="password" placeholder="Password" autoComplete="current-password"
          value={password} onChange={(e) => setPassword(e.target.value)} required
        />
        <Link to="/forgot" state={{ who: username }} className="auth-forgot">Forgot your password?</Link>
        {error && <Notice>{error}</Notice>}
        <button type="submit" className="glass glass-primary auth-submit" disabled={busy}>
          {busy ? 'Logging in…' : 'Log in'}
        </button>
      </form>
      {!state.link && <SocialButtons onError={setError} />}
      <p className="auth-switch">New to CrowdNote? <Link to="/signup">Create an account</Link></p>
    </AuthLayout>
  );
}
