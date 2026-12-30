import { FormEvent, useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faCamera, faCircleExclamation, faDownload, faEnvelope, faKey, faLock, faRotateRight, faTrashCan, faUser, faAt, faEye } from '@fortawesome/free-solid-svg-icons';
import { FaApple } from 'react-icons/fa';
import { FcGoogle } from 'react-icons/fc';
import { EmptyState, Notice } from '../../../CrowdNote/Message';
import { api } from '../../../api';
import { useAuth } from '../../../auth';
import { AuthField } from '../../../SignIn/AuthField';
import { Avatar } from '../People';
import { clearProfiles, profilePath } from '../Profile';
import { NotificationSettings } from './NotificationSettings';
import { PhotoCropper } from './PhotoCropper';
import '../../../SignIn/css/Auth.css';
import { BlockedPeople } from '../Safety';
import './css/Account.css';

interface AccountData {
  username: string;
  fname: string;
  lname: string;
  email: string;
  email_confirmed: boolean;
  /** The address they want instead, until they open its link. */
  new_email: string;
  photo: string;
  member_since: string; // YYYY-MM-DD
  has_password: boolean;
  /** Friends don't see past shows you haven't rated on your profile. */
  hide_unrated: boolean;
  photos: boolean;
  sign_ins: ('google' | 'apple')[];
}

const errorMessage = (e: unknown, fallback: string) =>
  (e as { response?: { data?: { message?: string } } }).response?.data?.message || fallback;

/** "December 16, 2026" from "2026-12-16", without time zones moving the day. */
function longDate(ymd: string): string {
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' });
}

/** How long since a date, in words: "today", "5 days", "3 months", "1 year and 2 months". */
export function memberFor(ymd: string, now = new Date()): string {
  const [y, m, d] = ymd.split('-').map(Number);
  const start = new Date(y, m - 1, d);
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const days = Math.round((today.getTime() - start.getTime()) / 86_400_000);
  if (days <= 0) return 'today';
  let months = (today.getFullYear() - start.getFullYear()) * 12 + today.getMonth() - start.getMonth();
  if (today.getDate() < start.getDate()) months -= 1;
  const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;
  if (months < 1) return plural(days, 'day');
  if (months < 12) return plural(months, 'month');
  const years = Math.floor(months / 12);
  const rest = months % 12;
  return rest ? `${plural(years, 'year')} and ${plural(rest, 'month')}` : plural(years, 'year');
}

/** Your account: profile photo and how long you've been here, your name, password, and deleting it all. */
export function AccountPage() {
  const [account, setAccount] = useState<AccountData | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [editEmail, setEditEmail] = useState(false);
  const { refresh } = useAuth();

  const load = useCallback(() => {
    setLoadError(false);
    api
      .get<AccountData>('account/')
      .then(({ data }) => setAccount(data))
      .catch(() => setLoadError(true));
  }, []);
  useEffect(load, [load]);

  // the link may be opened in another tab
  const waiting = !!account?.new_email;
  useEffect(() => {
    if (!waiting) return;
    const back = () => document.visibilityState === 'visible' && load();
    document.addEventListener('visibilitychange', back);
    return () => document.removeEventListener('visibilitychange', back);
  }, [waiting, load]);

  if (loadError) {
    return (
      <EmptyState icon={faCircleExclamation} title="Couldn’t load your account" role="alert">
        Check your connection and try again.
        <button type="button" className="glass empty-action" onClick={load}><FontAwesomeIcon icon={faRotateRight} /> Try again</button>
      </EmptyState>
    );
  }
  if (!account) {
    return (
      <div className="account-layout" aria-label="Loading">
        <div className="account-panel skeleton tall" />
        <div className="account-main">
          <div className="account-panel skeleton" />
          <div className="account-panel skeleton" />
        </div>
      </div>
    );
  }

  const update = (changes: Partial<AccountData>) => {
    setAccount({ ...account, ...changes });
    refresh(); // the navbar's name and photo
  };

  return (
    <div className="account-layout">
      <ProfileCard account={account} onChange={update} />
      <div className="account-main">
        <NameForm account={account} onChange={update} />
        <EmailForm account={account} open={editEmail} setOpen={setEditEmail} onChange={(new_email) => setAccount({ ...account, new_email })} />
        <NotificationSettings
          key={account.email /* another address: ask again whether it's confirmed */}
          newEmail={account.new_email}
          onChangeEmail={() => {
            setEditEmail(true);
            document.getElementById('email')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
          }}
        />
        <PrivacyForm account={account} onChange={update} />
        <BlockedPeople />
        {account.has_password && <PasswordForm />}
        <DownloadData />
        <DeleteAccount account={account} />
      </div>
    </div>
  );
}

function ProfileCard({ account, onChange }: { account: AccountData; onChange: (c: Partial<AccountData>) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const pick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const chosen = e.target.files?.[0];
    e.target.value = ''; // picking the same file again still opens the cropper
    setError(null);
    if (chosen) setFile(chosen);
  };

  const upload = (square: Blob) => {
    setBusy(true);
    setError(null);
    const form = new FormData();
    form.append('photo', square, 'photo.jpg');
    api
      .post<{ photo: string }>('account/photo/', form)
      .then(({ data }) => {
        onChange({ photo: data.photo });
        setFile(null);
      })
      .catch((e) => setError(errorMessage(e, 'The photo couldn’t be saved. Please try again.')))
      .finally(() => setBusy(false));
  };

  const remove = () => {
    setBusy(true);
    setError(null);
    api
      .delete('account/photo/')
      .then(() => onChange({ photo: '' }))
      .catch((e) => setError(errorMessage(e, 'The photo couldn’t be removed. Please try again.')))
      .finally(() => setBusy(false));
  };

  const since = memberFor(account.member_since);

  return (
    <section className="account-panel account-profile" aria-label="Profile">
      <div className="account-photo">
        <Avatar person={account} size={132} />
        {account.photos && (
          <button
            type="button"
            className="glass account-photo-button"
            onClick={() => input.current?.click()}
            disabled={busy}
            aria-label={account.photo ? 'Change photo' : 'Add a photo'}
            title={account.photo ? 'Change photo' : 'Add a photo'}
          >
            <FontAwesomeIcon icon={faCamera} />
          </button>
        )}
      </div>
      <h2 className="account-name">{account.fname} {account.lname}</h2>
      <p className="account-username">@{account.username}</p>

      <div className="account-since">
        <span className="account-since-label">Member {since === 'today' ? 'since' : 'for'}</span>
        <strong>{since === 'today' ? 'Today' : since}</strong>
        <span className="account-since-date">Joined {longDate(account.member_since)}</span>
      </div>

      {account.photos ? (
        <div className="account-photo-actions">
          <button type="button" className="glass" onClick={() => input.current?.click()} disabled={busy}>
            {account.photo ? 'Change photo' : 'Add a photo'}
          </button>
          {account.photo && (
            <button type="button" className="glass" onClick={remove} disabled={busy}>Remove</button>
          )}
        </div>
      ) : (
        <p className="account-note">Profile photos aren’t available yet.</p>
      )}
      <p className="account-note">Your photo shows wherever your name does: to friends, in the Feed and on shared shows.</p>
      {error && !file && <Notice className="account-error">{error}</Notice>}
      <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={pick} />

      <dl className="account-facts">
        <div>
          <dt>Email</dt>
          <dd>{account.email || '—'}</dd>
        </div>
        <div>
          <dt>Signs in with</dt>
          <dd className="account-signins">
            {account.has_password && <span>Password</span>}
            {account.sign_ins.includes('google') && <span><FcGoogle aria-hidden="true" /> Google</span>}
            {account.sign_ins.includes('apple') && <span><FaApple aria-hidden="true" /> Apple</span>}
          </dd>
        </div>
      </dl>

      {file && <PhotoCropper file={file} busy={busy} error={error} onCancel={() => setFile(null)} onSave={upload} />}
    </section>
  );
}

function NameForm({ account, onChange }: { account: AccountData; onChange: (c: Partial<AccountData>) => void }) {
  const [fname, setFname] = useState(account.fname);
  const [lname, setLname] = useState(account.lname);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const changed = fname.trim() !== account.fname || lname.trim() !== account.lname;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setSaved(false);
    api
      .post<{ fname: string; lname: string }>('account/', { fname, lname })
      .then(({ data }) => {
        onChange({ fname: data.fname, lname: data.lname });
        setFname(data.fname);
        setLname(data.lname);
        setSaved(true);
      })
      .catch((e) => setError(errorMessage(e, 'Your name couldn’t be saved. Please try again.')))
      .finally(() => setBusy(false));
  };

  return (
    <section className="account-panel">
      <h2 className="account-panel-title"><FontAwesomeIcon icon={faUser} /> Your name</h2>
      <p className="account-panel-sub">How friends see you. Your username, @{account.username}, stays the same, since that’s how friends find you.</p>
      <form className="account-form" onSubmit={submit}>
        <div className="account-row">
          <AuthField id="account-fname" icon={faUser} label="First name" placeholder="First name" autoComplete="given-name" value={fname} onChange={(e) => { setFname(e.target.value); setSaved(false); }} required />
          <AuthField id="account-lname" icon={faUser} label="Last name" placeholder="Last name" autoComplete="family-name" value={lname} onChange={(e) => { setLname(e.target.value); setSaved(false); }} required />
        </div>
        {error && <Notice className="account-error">{error}</Notice>}
        <div className="account-actions">
          {saved && <Notice tone="ok" className="account-saved">Saved</Notice>}
          <button type="submit" className="glass glass-primary" disabled={busy || !changed}>{busy ? 'Saving…' : 'Save name'}</button>
        </div>
      </form>
    </section>
  );
}

/** The address emails go to, and changing it: the new one gets a link, and nothing changes until it's opened. */
function EmailForm({ account, open, setOpen, onChange }: { account: AccountData; open: boolean; setOpen: (open: boolean) => void; onChange: (newEmail: string) => void }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [again, setAgain] = useState(false);

  const run = (request: Promise<unknown>, done: () => void) => {
    setBusy(true);
    setError('');
    request
      .then(done)
      .catch((e) => setError(errorMessage(e, 'That didn’t work. Please try again.')))
      .finally(() => setBusy(false));
  };
  const close = () => {
    setOpen(false);
    setEmail('');
    setPassword('');
    setError('');
  };
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const wanted = email.trim();
    run(api.post('account/email/', { email: wanted, ...(account.has_password && { password }) }), () => {
      close();
      setAgain(false);
      onChange(wanted);
    });
  };

  return (
    <section className="account-panel" id="email">
      <h2 className="account-panel-title"><FontAwesomeIcon icon={faEnvelope} /> Your email</h2>
      <p className="account-panel-sub">
        <strong className="account-address">{account.email || 'None yet'}</strong> Only you see it. It’s where notifications{account.has_password && ' and password resets'} go.
      </p>
      {account.new_email && !open && (
        <div className="notify-confirm" role="status">
          <span>
            <strong>{again ? 'Sent again' : 'Check your new email'}</strong>
            <small>Open the link we sent to {account.new_email} and it becomes your email. If it isn’t there in a few minutes, look in your spam folder.</small>
          </span>
          <div className="account-email-actions">
            <button type="button" className="glass" disabled={busy} onClick={() => run(api.delete('account/email/'), () => onChange(''))}>Cancel</button>
            <button type="button" className="glass" disabled={busy} onClick={() => run(api.post('account/email/'), () => setAgain(true))}>Send again</button>
          </div>
        </div>
      )}
      {open && (
        <form className="account-form" onSubmit={submit}>
          <div className={account.has_password ? 'account-row' : undefined}>
            <AuthField id="account-email" type="email" icon={faEnvelope} label="New email" placeholder="New email" autoComplete="email" maxLength={100} value={email} onChange={(e) => setEmail(e.target.value)} required autoFocus />
            {account.has_password && <AuthField id="account-email-password" type="password" icon={faLock} label="Your password" placeholder="Your password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />}
          </div>
          {error && <Notice className="account-error">{error}</Notice>}
          <div className="account-actions">
            <button type="button" className="glass" onClick={close} disabled={busy}>Cancel</button>
            <button type="submit" className="glass glass-primary" disabled={busy || !email.trim() || (account.has_password && !password)}>{busy ? 'Sending…' : 'Send the link'}</button>
          </div>
        </form>
      )}
      {!open && error && <Notice className="account-error">{error}</Notice>}
      {!open && (
        <div className="account-actions">
          <button type="button" className="glass" onClick={() => setOpen(true)}>{account.new_email ? 'Use a different one…' : 'Change email…'}</button>
        </div>
      )}
    </section>
  );
}

/** Whether friends see shows you haven't rated. Saves as you switch it. */
function PrivacyForm({ account, onChange }: { account: AccountData; onChange: (c: Partial<AccountData>) => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const shown = !account.hide_unrated;

  const flip = () => {
    setBusy(true);
    setError('');
    api
      .post('account/privacy/', { hide_unrated: shown })
      .then(() => {
        clearProfiles(); // your own profile, as friends see it
        onChange({ hide_unrated: shown });
      })
      .catch((e) => setError(errorMessage(e, 'That couldn’t be saved. Please try again.')))
      .finally(() => setBusy(false));
  };

  return (
    <section className="account-panel">
      <h2 className="account-panel-title"><FontAwesomeIcon icon={faEye} /> Your profile</h2>
      <p className="account-panel-sub">Only your friends can open it. <Link to={profilePath(account.username)}>See what they see</Link></p>
      <label className="account-switch">
        <span>
          <strong>Show friends the shows I haven’t rated</strong>
          <small>Past shows only. Upcoming shows are never on your profile.</small>
        </span>
        <input type="checkbox" role="switch" checked={shown} disabled={busy} onChange={flip} />
      </label>
      {error && <Notice className="account-error">{error}</Notice>}
    </section>
  );
}

function PasswordForm() {
  const [current, setCurrent] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    setSaved(false);
    if (password !== confirm) {
      setError('The new passwords don’t match.');
      return;
    }
    setBusy(true);
    setError(null);
    api
      .post('account/password/', { current, password })
      .then(() => {
        setCurrent('');
        setPassword('');
        setConfirm('');
        setSaved(true);
      })
      .catch((e) => setError(errorMessage(e, 'Your password couldn’t be changed. Please try again.')))
      .finally(() => setBusy(false));
  };

  return (
    <section className="account-panel">
      <h2 className="account-panel-title"><FontAwesomeIcon icon={faKey} /> Change password</h2>
      <p className="account-panel-sub">At least 8 characters. Your other devices will be logged out. <Link to="/forgot">Forgot your current one?</Link></p>
      <form className="account-form" onSubmit={submit}>
        <AuthField id="account-current" type="password" icon={faLock} label="Current password" placeholder="Current password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} required />
        <div className="account-row">
          <AuthField id="account-new" type="password" icon={faKey} label="New password" placeholder="New password" autoComplete="new-password" minLength={8} maxLength={72} value={password} onChange={(e) => setPassword(e.target.value)} required />
          <AuthField id="account-confirm" type="password" icon={faKey} label="New password again" placeholder="New password again" autoComplete="new-password" minLength={8} maxLength={72} value={confirm} onChange={(e) => setConfirm(e.target.value)} required />
        </div>
        {error && <Notice className="account-error">{error}</Notice>}
        <div className="account-actions">
          {saved && <Notice tone="ok" className="account-saved">Password changed</Notice>}
          <button type="submit" className="glass glass-primary" disabled={busy || !current || !password || !confirm}>
            {busy ? 'Saving…' : 'Change password'}
          </button>
        </div>
      </form>
    </section>
  );
}

/** Everything they've put in, as a .zip. */
function DownloadData() {
  const [state, setState] = useState<'idle' | 'busy' | 'done'>('idle');
  const [error, setError] = useState('');

  const download = () => {
    setState('busy');
    setError('');
    api
      .get<Blob>('account/export/', { responseType: 'blob' })
      .then(({ data }) => {
        const link = document.createElement('a');
        link.href = URL.createObjectURL(data);
        link.download = `crowdnote-${new Date().toISOString().slice(0, 10)}.zip`;
        link.click();
        window.setTimeout(() => URL.revokeObjectURL(link.href), 60000);
        setState('done');
      })
      .catch((e) => {
        setError(e.response?.status === 429 ? 'That’s a lot of downloads. Try again in an hour.' : 'Your download couldn’t be made. Please try again.');
        setState('idle');
      });
  };

  return (
    <section className="account-panel">
      <h2 className="account-panel-title"><FontAwesomeIcon icon={faDownload} /> Download your data</h2>
      <p className="account-panel-sub">
        A .zip of everything you’ve added: your shows as a spreadsheet, your photos and videos, and the rest, like ratings, comments
        and friends, in a file other apps can read.
      </p>
      {error && <Notice className="account-error">{error}</Notice>}
      <div className="account-actions">
        {state === 'done' && <Notice tone="ok" className="account-saved">It’s in your downloads</Notice>}
        <button type="button" className="glass" onClick={download} disabled={state === 'busy'}>{state === 'busy' ? 'Putting it together…' : 'Download my data'}</button>
      </div>
    </section>
  );
}

function DeleteAccount({ account }: { account: AccountData }) {
  const { logout } = useAuth();
  const [open, setOpen] = useState(false);
  const [confirmation, setConfirmation] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    api
      .delete('account/', { data: account.has_password ? { password: confirmation } : { username: confirmation } })
      .then(() => logout()) // clears what the app kept in memory and goes to the login page
      .catch((e) => {
        setError(errorMessage(e, 'Your account couldn’t be deleted. Please try again.'));
        setBusy(false);
      });
  };

  return (
    <section className="account-panel account-danger">
      <h2 className="account-panel-title"><FontAwesomeIcon icon={faTrashCan} /> Delete account</h2>
      <p className="account-panel-sub">
        Deletes your account and everything in it for good: your shows, ratings, notes, comments, friends, photo and
        connected Spotify. Friends keep their own copies of shows you went to together. This can’t be undone.
      </p>
      {!open ? (
        <div className="account-actions">
          <button type="button" className="glass glass-danger" onClick={() => setOpen(true)}>Delete my account…</button>
        </div>
      ) : (
        <form className="account-form" onSubmit={submit}>
          {account.has_password ? (
            <AuthField id="account-delete-password" type="password" icon={faLock} label="Your password" placeholder="Your password, to confirm" autoComplete="current-password" value={confirmation} onChange={(e) => setConfirmation(e.target.value)} required autoFocus />
          ) : (
            <AuthField id="account-delete-username" icon={faAt} label="Your username" placeholder={`Type ${account.username} to confirm`} autoComplete="off" value={confirmation} onChange={(e) => setConfirmation(e.target.value)} required autoFocus />
          )}
          {error && <Notice className="account-error">{error}</Notice>}
          <div className="account-actions">
            <button type="button" className="glass" onClick={() => { setOpen(false); setConfirmation(''); setError(null); }} disabled={busy}>Cancel</button>
            <button type="submit" className="glass glass-danger" disabled={busy || !confirmation || (!account.has_password && confirmation !== account.username)}>
              {busy ? 'Deleting…' : 'Delete everything'}
            </button>
          </div>
        </form>
      )}
    </section>
  );
}
