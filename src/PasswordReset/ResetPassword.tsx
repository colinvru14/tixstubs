import { FormEvent, useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { faKey } from '@fortawesome/free-solid-svg-icons';
import { Notice } from '../CrowdNote/Message';
import { api } from '../api';
import { useAuth } from '../auth';
import { AuthField, AuthLayout } from '../SignIn';

/** /reset#<secret>, from the email: picks a new password and logs in. The part after # is never sent to a server log. */
export function ResetPassword() {
  const navigate = useNavigate();
  const token = useLocation().hash.slice(1);
  const { refresh } = useAuth();
  const [username, setUsername] = useState('');
  const [closed, setClosed] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let current = true;
    setClosed('');
    setUsername('');
    api
      .post<{ username: string }>('password-reset/check/', { token })
      .then(({ data }) => current && setUsername(data.username))
      .catch((e) => current && setClosed(e.response?.status === 410 ? e.response.data.message : 'We couldn’t check your link. Please open it again in a moment.'));
    return () => {
      current = false;
    };
  }, [token]);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (password !== confirm) {
      setError('The passwords don’t match.');
      return;
    }
    setBusy(true);
    setError('');
    api
      .post('password-reset/finish/', { token, password })
      .then(() => refresh())
      .then(() => navigate('/', { replace: true }))
      .catch((e) => {
        if (e.response?.status === 410) setClosed(e.response.data.message);
        else setError(e.response?.data?.message ?? 'Your password couldn’t be changed. Please try again.');
        setBusy(false);
      });
  };

  if (closed) {
    return (
      <AuthLayout page="login" title="This link doesn’t work" subtitle={closed}>
        <Link to="/forgot" className="glass glass-primary auth-submit invite-go">Send me a new link</Link>
      </AuthLayout>
    );
  }
  if (!username) {
    return <AuthLayout page="login" title="Pick a new password" subtitle="One moment…"><span /></AuthLayout>;
  }

  return (
    <AuthLayout page="login" title="Pick a new password" subtitle={<>For <strong>@{username}</strong>. At least 8 characters. You’ll be logged out on your other devices.</>}>
      <form className="auth-form" onSubmit={submit}>
        {/* so password managers save it for the right account */}
        <input type="text" name="username" autoComplete="username" value={username} readOnly hidden />
        <AuthField
          id="new-password" icon={faKey} label="New password" type="password" placeholder="New password" autoComplete="new-password"
          minLength={8} maxLength={72} value={password} onChange={(e) => setPassword(e.target.value)} required autoFocus
        />
        <AuthField
          id="new-password-again" icon={faKey} label="New password again" type="password" placeholder="New password again" autoComplete="new-password"
          minLength={8} maxLength={72} value={confirm} onChange={(e) => setConfirm(e.target.value)} required
        />
        {error && <Notice>{error}</Notice>}
        <button type="submit" className="glass glass-primary auth-submit" disabled={busy}>{busy ? 'Saving…' : 'Save and log in'}</button>
      </form>
    </AuthLayout>
  );
}
