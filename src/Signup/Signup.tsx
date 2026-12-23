import { FormEvent, useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { faAt, faEnvelope, faLock, faUser } from '@fortawesome/free-solid-svg-icons';
import { api } from '../api';
import { useAuth } from '../auth';
import { AuthField, AuthLayout, PROVIDER_NAMES, Provider, SocialButtons, SocialProfile } from '../SignIn';
import { InviteNotice, pendingInvite } from '../Invite';

interface Social {
  provider: Provider;
  profile: SocialProfile;
}

export function Signup() {
  const navigate = useNavigate();
  const { refresh } = useAuth();
  // back from Google or Apple as someone new: only a username (and the name) left to pick
  const [social, setSocial] = useState<Social | null>((useLocation().state as { social?: Social } | null)?.social ?? null);
  const [invite] = useState(pendingInvite); // came from an emailed invite
  const [fields, setFields] = useState({
    fname: social?.profile.fname ?? '',
    lname: social?.profile.lname ?? '',
    username: social?.profile.username ?? '',
    email: invite?.email ?? '',
    password: '',
  });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  // a reload loses the page's state, but the server still has the half-made account for a while
  useEffect(() => {
    if (social || new URLSearchParams(window.location.search).get('finish') !== '1') return;
    api.get<Social>('auth/complete/').then(({ data }) => {
      setSocial(data);
      setFields((f) => ({ ...f, fname: data.profile.fname, lname: data.profile.lname, username: data.profile.username }));
    }).catch(() => {});
  }, [social]);

  const set = (name: keyof typeof fields) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setFields({ ...fields, [name]: e.target.value });

  const submit = (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    const call = social
      ? api.post('auth/complete/', { username: fields.username, fname: fields.fname, lname: fields.lname })
      : api.post('signup/', fields);
    call
      .then(({ data }) => {
        if (data.status === 1) return refresh().then(() => navigate('/', { replace: true }));
        setError(data.message);
        setBusy(false);
      })
      .catch((e) => {
        setError(e.response?.data?.message || 'Something went wrong on our end. Please try again in a moment.');
        setBusy(false);
      });
  };

  const consent = (
    <p className="auth-terms">
      By creating an account, you agree to the{' '}
      <a href="/terms" target="_blank" rel="noopener noreferrer">Terms and Conditions</a> and{' '}
      <a href="/privacy" target="_blank" rel="noopener noreferrer">Privacy Policy</a>.
    </p>
  );

  if (social) {
    return (
      <AuthLayout
        page="signup"
        title="Almost there"
        subtitle={<>You’re signing up with {PROVIDER_NAMES[social.provider]}{social.profile.email && <> as <strong>{social.profile.email}</strong></>}. Pick the username your friends will find you by.</>}
      >
        {invite && <InviteNotice invite={invite} />}
        <form className="auth-form" onSubmit={submit}>
          <div className="auth-row">
            <AuthField id="fname" icon={faUser} label="First name" placeholder="First name" autoComplete="given-name" value={fields.fname} onChange={set('fname')} required />
            <AuthField id="lname" icon={faUser} label="Last name" placeholder="Last name" autoComplete="family-name" value={fields.lname} onChange={set('lname')} required />
          </div>
          <AuthField id="username" icon={faAt} label="Username" placeholder="Username" autoComplete="username" value={fields.username} onChange={set('username')} required autoFocus />
          <p className="auth-hint">6 to 20 letters or numbers. Friends can only find you by typing it exactly.</p>
          {error && <p className="auth-error" role="alert">{error}</p>}
          <button type="submit" className="glass glass-primary auth-submit" disabled={busy}>
            {busy ? 'Creating your account…' : 'Create account'}
          </button>
          {consent}
        </form>
        <p className="auth-switch">Not you? <Link to="/signup" replace onClick={() => setSocial(null)}>Start over</Link></p>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout page="signup" title="Join CrowdNote" subtitle="Keep every show you’ve been to, rate them, and see what your friends thought.">
      {invite && <InviteNotice invite={invite} />}
      <form className="auth-form" onSubmit={submit}>
        <div className="auth-row">
          <AuthField id="fname" icon={faUser} label="First name" placeholder="First name" autoComplete="given-name" value={fields.fname} onChange={set('fname')} required autoFocus />
          <AuthField id="lname" icon={faUser} label="Last name" placeholder="Last name" autoComplete="family-name" value={fields.lname} onChange={set('lname')} required />
        </div>
        <AuthField id="username" icon={faAt} label="Username" placeholder="Username" autoComplete="username" value={fields.username} onChange={set('username')} required />
        <AuthField id="email" icon={faEnvelope} label="Email" type="email" placeholder="Email" autoComplete="email" value={fields.email} onChange={set('email')} required />
        <AuthField id="password" icon={faLock} label="Password" type="password" placeholder="Password, at least 8 characters" autoComplete="new-password" value={fields.password} onChange={set('password')} minLength={8} maxLength={72} required />
        {error && <p className="auth-error" role="alert">{error}</p>}
        <button type="submit" className="glass glass-primary auth-submit" disabled={busy}>
          {busy ? 'Creating your account…' : 'Create account'}
        </button>
        {consent}
      </form>
      <SocialButtons onError={setError} />
      <p className="auth-switch">Already have an account? <Link to="/login">Log in</Link></p>
    </AuthLayout>
  );
}
