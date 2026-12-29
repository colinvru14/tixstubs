import { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { api } from '../api';
import { AuthLayout } from '../SignIn';

/** /confirm-email#<secret>, from the email that asks whether an address is yours, or to use a new one. */
export function ConfirmEmail() {
  const token = useLocation().hash.slice(1);
  const [email, setEmail] = useState('');
  const [changed, setChanged] = useState(false);
  const [error, setError] = useState('');
  const asked = useRef(false);

  useEffect(() => {
    if (asked.current) return;
    asked.current = true;
    api
      .post<{ email: string; changed: boolean }>('account/email/confirm/', { token })
      .then(({ data }) => {
        setChanged(data.changed);
        setEmail(data.email);
      })
      .catch((e) => setError(e.response?.data?.message ?? 'That didn’t work. Please try the link again in a moment.'));
  }, [token]);

  return (
    <AuthLayout
      page="login"
      title={email ? (changed ? 'Email changed' : 'Email confirmed') : error ? 'Couldn’t confirm it' : 'Confirming…'}
      subtitle={email ? changed ? <>Your account now uses {email}.</> : <>We’ll email {email} about the things you choose.</> : error || 'One moment…'}
    >
      {(email || error) && <Link to="/go?account=1" className="glass glass-primary auth-submit email-go">{changed ? 'Go to your account' : 'Choose your notifications'}</Link>}
    </AuthLayout>
  );
}
