import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Notice } from '../CrowdNote/Message';
import { api } from '../api';
import { useAuth } from '../auth';
import { AuthLayout } from '../SignIn';
import { EventTile } from '../Dashboard/components/EventTile';
import { savePendingInvite } from './pendingInvite';
import './css/Invite.css';

interface Opened {
  from: { fname: string; lname: string };
  email: string;
  show: { artist: string; shared_with: string; date: string; end_date?: string; location: string; cover_img: string } | null;
}

/**
 * Where the link in an emailed invite goes: /invite#<secret> (after the #, so it isn't in server logs).
 * Says who it's from and shows the stub, then on to signing up or logging in; or, with ?stop=1, stops
 * invites to that address.
 */
export function InvitePage() {
  const [token] = useState(() => window.location.hash.slice(1));
  const stopping = new URLSearchParams(window.location.search).get('stop') === '1';
  return stopping ? <StopInvites token={token} /> : <OpenInvite token={token} />;
}

function OpenInvite({ token }: { token: string }) {
  const { auth, logout } = useAuth();
  const navigate = useNavigate();
  const [invite, setInvite] = useState<Opened | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    api
      .post<Opened>('email-invite/open/', { token })
      .then(({ data }) => !cancelled && setInvite(data))
      .catch((e) => !cancelled && setError(e.response?.data?.message ?? 'Couldn’t open this invite. Check your connection and try again.'));
    return () => {
      cancelled = true;
    };
  }, [token]);

  // kept from here on, so whichever way they sign up or log in, it's used afterwards
  const keep = () => invite && savePendingInvite({ token, email: invite.email, from: invite.from.fname, show: invite.show?.artist ?? null });
  const out = auth.status === 'out';
  useEffect(() => {
    if (out) keep();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [out, invite]);

  if (error) {
    return (
      <AuthLayout page="signup" title="This invite is closed" subtitle={`${error} You can still join CrowdNote, and add each other as friends once you’re in.`}>
        <Link to={auth.status === 'in' ? '/' : '/signup'} className="glass glass-primary auth-submit invite-go">
          {auth.status === 'in' ? 'Go to CrowdNote' : 'Create an account'}
        </Link>
      </AuthLayout>
    );
  }
  if (!invite || auth.status === 'loading') {
    return <AuthLayout page="signup" title="Opening your invite" subtitle="One moment…"><span /></AuthLayout>;
  }

  const name = `${invite.from.fname} ${invite.from.lname}`;
  const show = invite.show;
  const accept = () => {
    keep();
    navigate('/', { replace: true });
  };

  return (
    <AuthLayout
      page="signup"
      title={show ? 'Your stub is waiting' : `${invite.from.fname} invited you`}
      subtitle={
        show
          ? <><strong>{name}</strong> added you to this {show.end_date ? 'festival' : 'show'} on CrowdNote. Join to keep the stub and share it with everyone who was there.</>
          : <><strong>{name}</strong> wants to be your friend on CrowdNote, a diary of every concert you’ve been to.</>
      }
    >
      {show && (
        <div className="invite-stub">
          <EventTile title={show.artist} location={show.location} coverImg={show.cover_img} start={show.date} end={show.end_date} preview />
        </div>
      )}
      {auth.status === 'in' ? (
        <>
          <button type="button" className="glass glass-primary auth-submit" onClick={accept}>Accept as {auth.user.fname}</button>
          <p className="auth-switch">Not {auth.user.fname} (@{auth.user.username})? <button type="button" className="invite-link" onClick={() => logout()}>Log out</button></p>
        </>
      ) : (
        <>
          <Link to="/signup" className="glass glass-primary auth-submit invite-go">Create an account</Link>
          <p className="auth-switch">Already have an account? <Link to="/login">Log in</Link></p>
        </>
      )}
    </AuthLayout>
  );
}

function StopInvites({ token }: { token: string }) {
  const [state, setState] = useState<'asking' | 'busy' | 'done'>('asking');
  const [error, setError] = useState('');
  const stop = () => {
    setState('busy');
    setError('');
    api
      .post('email-invite/stop/', { token })
      .then(() => setState('done'))
      .catch((e) => {
        setError(e.response?.data?.message ?? 'That didn’t work. Please try again.');
        setState('asking');
      });
  };
  // a button, so an email scanner that opens every link doesn't press it
  return state === 'done' ? (
    <AuthLayout page="signup" title="No more invites" subtitle="We won’t email invites to your address again, whoever sends them."><span /></AuthLayout>
  ) : (
    <AuthLayout page="signup" title="Stop invites?" subtitle="We won’t email CrowdNote invites to your address again, whoever sends them.">
      <button type="button" className="glass glass-primary auth-submit" onClick={stop} disabled={state === 'busy'}>
        {state === 'busy' ? 'One moment…' : 'Stop emailing me'}
      </button>
      {error && <Notice className="auth-error invite-error-text">{error}</Notice>}
    </AuthLayout>
  );
}
