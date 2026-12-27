import { FormEvent, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faCircleInfo, faUser } from '@fortawesome/free-solid-svg-icons';
import { Notice } from '../CrowdNote/Message';
import { api } from '../api';
import { AuthField, AuthLayout } from '../SignIn';

/** /forgot: asks for a username or email, and emails a link to pick a new password. */
export function ForgotPassword() {
  const [who, setWho] = useState((useLocation().state as { who?: string } | null)?.who ?? '');
  const [sent, setSent] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    api
      .post<{ message: string }>('password-reset/', { who })
      .then(({ data }) => setSent(data.message))
      .catch((e) => setError(e.response?.data?.message ?? 'That didn’t go through. Please try again.'))
      .finally(() => setBusy(false));
  };

  if (sent) {
    return (
      <AuthLayout page="login" title="Check your email" subtitle={sent}>
        <p className="auth-notice" role="status">
          <FontAwesomeIcon icon={faCircleInfo} />
          <span>Nothing after a few minutes? Look in your spam folder, and check that you typed it right.</span>
        </p>
        <button type="button" className="glass auth-submit" onClick={() => setSent('')}>Try another username or email</button>
        <p className="auth-switch"><Link to="/login">Back to log in</Link></p>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout page="login" title="Forgot your password?" subtitle="Type your username or email, and we’ll email you a link to pick a new one.">
      <form className="auth-form" onSubmit={submit}>
        <AuthField
          id="who" icon={faUser} label="Username or email" placeholder="Username or email" autoComplete="username" autoCapitalize="none"
          maxLength={100} value={who} onChange={(e) => setWho(e.target.value)} required autoFocus
        />
        {error && <Notice>{error}</Notice>}
        <button type="submit" className="glass glass-primary auth-submit" disabled={busy}>{busy ? 'Sending…' : 'Email me a link'}</button>
      </form>
      <p className="auth-switch"><Link to="/login">Back to log in</Link></p>
    </AuthLayout>
  );
}
