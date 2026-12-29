import { useEffect, useState } from 'react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faBell, faCircleExclamation, faEnvelope, faRotateRight } from '@fortawesome/free-solid-svg-icons';
import { EmptyState, Notice } from '../../../CrowdNote/Message';
import { api } from '../../../api';
import { BrowserPush, browserPushState, turnOffBrowserPush, turnOnBrowserPush } from '../Notifications/browserPush';
import { EmailKind, KINDS, PushKind } from '../Notifications/kinds';

interface Settings {
  push: Record<PushKind, boolean>;
  email: Record<EmailKind, boolean>;
  address: string;
  confirmed: boolean;
  /** This site can send email. */
  emails: boolean;
  browser_key: string;
}
type Channel = 'push' | 'email';

const problem = (e: unknown, fallback: string) => (e as { response?: { data?: { message?: string } } }).response?.data?.message || fallback;

/** Which notifications you get, by push and by email. Each switch saves as you flip it. */
export function NotificationSettings({ newEmail, onChangeEmail }: { /** One they still have to confirm. */ newEmail: string; onChangeEmail: () => void }) {
  const [settings, setSettings] = useState<Settings | null>(null);
  const [failed, setFailed] = useState(false);
  const [error, setError] = useState('');

  const load = () => {
    setFailed(false);
    api.get<Settings>('notifications/settings/').then(({ data }) => setSettings(data)).catch(() => setFailed(true));
  };
  useEffect(load, []);

  const flip = (channel: Channel, id: PushKind, on: boolean) => {
    const put = (value: boolean) => setSettings((s) => s && { ...s, [channel]: { ...s[channel], [id]: value } });
    setError('');
    put(on);
    api.post('notifications/settings/', { channel, settings: { [id]: on } }).catch((e) => {
      put(!on);
      setError(problem(e, 'That couldn’t be saved. Please try again.'));
    });
  };

  return (
    <section className="account-panel" id="notifications">
      <h2 className="account-panel-title"><FontAwesomeIcon icon={faBell} /> Notifications</h2>
      <p className="account-panel-sub">Everything turns up in the bell. These are for when you don’t have CrowdNote open.</p>
      {failed && (
        <EmptyState small icon={faCircleExclamation} title="Couldn’t load these" role="alert">
          Check your connection and try again.
          <button type="button" className="glass empty-action" onClick={load}><FontAwesomeIcon icon={faRotateRight} /> Try again</button>
        </EmptyState>
      )}
      {!failed && !settings && <Notice tone="busy">One moment…</Notice>}
      {settings && (
        <>
          <ThisBrowser browserKey={settings.browser_key} />
          {settings.emails && !settings.confirmed && (newEmail ? <Notice tone="info" className="notify-waiting">You can turn on emails once you’ve opened the link we sent to {newEmail}.</Notice> : <ConfirmAddress address={settings.address} onChange={onChangeEmail} />)}
          <table className="notify-grid">
            <thead>
              <tr>
                <td />
                <th scope="col"><FontAwesomeIcon icon={faBell} /> Push</th>
                {settings.emails && <th scope="col"><FontAwesomeIcon icon={faEnvelope} /> Email</th>}
              </tr>
            </thead>
            <tbody>
              {KINDS.map(({ id, name, about }) => (
                <tr key={id}>
                  <th scope="row"><strong>{name}</strong><small>{about}</small></th>
                  <td><input type="checkbox" role="switch" className="switch" aria-label={`${name}: push`} checked={settings.push[id]} onChange={(e) => flip('push', id, e.target.checked)} /></td>
                  {settings.emails && (
                    <td>{id === 'chat' ? <span className="notify-none" title="Chat isn’t emailed">–</span> : <input type="checkbox" role="switch" className="switch" aria-label={`${name}: email`} checked={settings.email[id]} disabled={!settings.confirmed} onChange={(e) => flip('email', id, e.target.checked)} />}</td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
          {error && <Notice className="account-error">{error}</Notice>}
          <p className="account-note notify-note">
            Push goes to the iPhone app and to browsers you turn on.{settings.emails && settings.confirmed && <> Emails go to {settings.address}, gathered into one, and only if you haven’t opened CrowdNote in the meantime.</>}
          </p>
        </>
      )}
    </section>
  );
}

const BROWSER_SAYS: Record<BrowserPush, string> = {
  on: 'This browser shows them, even while CrowdNote is closed.',
  off: 'Turn them on to hear about things while CrowdNote is closed.',
  blocked: 'Notifications from CrowdNote are blocked. Allow them in this browser’s settings for the site, then come back.',
  unsupported: 'This browser can’t show them. On an iPhone or iPad, add CrowdNote to your home screen and turn them on from there.',
};

function ThisBrowser({ browserKey }: { browserKey: string }) {
  const [state, setState] = useState<BrowserPush | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    browserPushState().then(setState).catch(() => setState('unsupported'));
  }, []);

  const flip = () => {
    setBusy(true);
    setError('');
    (state === 'on' ? turnOffBrowserPush().then((): BrowserPush => 'off') : turnOnBrowserPush(browserKey))
      .then(setState)
      .catch((e) => {
        console.error(e);
        setError('This browser wouldn’t turn them on. Please try again.');
      })
      .finally(() => setBusy(false));
  };

  if (!state) return null;
  return (
    <>
      <label className="account-switch notify-browser">
        <span>
          <strong>Push in this browser</strong>
          <small>{BROWSER_SAYS[state]}</small>
        </span>
        {(state === 'on' || state === 'off') && <input type="checkbox" role="switch" checked={state === 'on'} disabled={busy} onChange={flip} />}
      </label>
      {error && <Notice className="account-error">{error}</Notice>}
    </>
  );
}

/** Emails only go to an address its owner has confirmed. */
function ConfirmAddress({ address, onChange }: { address: string; onChange: () => void }) {
  const [state, setState] = useState<'ask' | 'busy' | 'sent'>('ask');
  const [error, setError] = useState('');

  const send = () => {
    setState('busy');
    setError('');
    api
      .post('account/email/')
      .then(() => setState('sent'))
      .catch((e) => {
        setState('ask');
        setError(problem(e, 'Couldn’t send it. Please try again.'));
      });
  };

  return (
    <div className="notify-confirm">
      <span>
        <strong>{state === 'sent' ? 'Check your email' : 'Confirm your email to get emails'}</strong>
        <small>{state === 'sent' ? <>We sent a link to {address}. If it isn’t there in a few minutes, look in your spam folder.</> : <>We’ll send a link to {address}.</>} <button type="button" className="link-button" onClick={onChange}>Wrong address?</button></small>
      </span>
      {state !== 'sent' && <button type="button" className="glass" onClick={send} disabled={state === 'busy'}>{state === 'busy' ? 'Sending…' : 'Send the link'}</button>}
      {error && <Notice className="account-error">{error}</Notice>}
    </div>
  );
}
