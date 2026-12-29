import { useCallback, useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { Notice } from '../CrowdNote/Message';
import { api } from '../api';
import { AuthLayout } from '../SignIn';
import { EmailKind, KINDS } from '../Dashboard/components/Notifications/kinds';
import '../Dashboard/components/Account/css/Account.css';
import './EmailSettings.css';

interface Settings {
  username: string;
  email: Record<EmailKind, boolean>;
}

/** /emails#<secret>, at the bottom of every notification email: choose which you get, or stop them all, without logging in. */
export function EmailSettings() {
  const token = useLocation().hash.slice(1);
  const [data, setData] = useState<Settings | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const send = useCallback(
    (settings?: Partial<Record<EmailKind, boolean>>) => {
      setBusy(true);
      setError('');
      api
        .post<Settings>('email-settings/', { token, ...(settings ? { settings } : {}) })
        .then(({ data: now }) => setData(now))
        .catch((e) => setError(e.response?.data?.message ?? 'That didn’t work. Please try again in a moment.'))
        .finally(() => setBusy(false));
    },
    [token],
  );
  useEffect(() => send(), [send]);

  if (!data) return <AuthLayout page="login" title="Your emails" subtitle={error || 'One moment…'}><span /></AuthLayout>;

  const kinds = KINDS.filter((k): k is typeof k & { id: EmailKind } => k.id !== 'chat');
  const none = kinds.every(({ id }) => !data.email[id]);
  return (
    <AuthLayout page="login" title="Your emails" subtitle={<>What CrowdNote emails <strong>@{data.username}</strong> about.</>}>
      <div className="email-settings">
        {none && <Notice tone="ok">Notification emails are off. We’ll still email you about your account, such as a password reset.</Notice>}
        {kinds.map(({ id, name, about }) => (
          <label className="account-switch" key={id}>
            <span><strong>{name}</strong><small>{about}</small></span>
            <input type="checkbox" role="switch" checked={data.email[id]} disabled={busy} onChange={(e) => send({ [id]: e.target.checked })} />
          </label>
        ))}
        {error && <Notice>{error}</Notice>}
        {!none && (
          <button type="button" className="glass auth-submit" disabled={busy} onClick={() => send(Object.fromEntries(kinds.map(({ id }) => [id, false])))}>
            Stop all of them
          </button>
        )}
      </div>
    </AuthLayout>
  );
}
