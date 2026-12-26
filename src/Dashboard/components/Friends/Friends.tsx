import { useState } from 'react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faCheck, faCopy, faEnvelope, faUserGroup, faUserPlus } from '@fortawesome/free-solid-svg-icons';
import { api } from '../../../api';
import { NavItem } from '../../../CrowdNote';
import { useUser } from '../../../auth';
import { Invite, ShowInvites } from '../Invites';
import { Avatar, fullName, timeAgo } from '../People';
import { PersonLink } from '../Profile/PersonLink';
import { EmailInvite, FriendRequest, FriendsData, cancelEmailInvite, looksLikeEmail, sendEmailInvite, sendFriendRequest } from './useFriends';
import './css/Friends.css';

interface Props {
  invites: Invite[] | null;
  friends: FriendsData | null;
  reloadInvites: () => Promise<void>;
  reloadFriends: () => Promise<void>;
  onGoTo: (list: NavItem) => void;
}

/**
 * Friends: shows you were added to, friend requests, adding someone by their exact username, and
 * your friends. Only friends can find you and add you to shows.
 */
export function FriendsPage({ invites, friends, reloadInvites, reloadFriends, onGoTo }: Props) {
  if (invites === null || friends === null) {
    return (
      <div className="friends-layout" aria-label="Loading">
        <div className="friends-main">
          {[0, 1].map((i) => <div key={i} className="invite-card skeleton" />)}
        </div>
        <div className="friends-side"><div className="friends-panel skeleton" /></div>
      </div>
    );
  }

  const nothingWaiting = invites.length === 0 && friends.incoming.length === 0;

  return (
    <div className="friends-layout">
      <div className="friends-main">
        <ShowInvites invites={invites} reload={reloadInvites} onGoTo={onGoTo} />
        <Requests requests={friends.incoming} reload={reloadFriends} />
        {nothingWaiting && (
          <div className="empty-state friends-empty">
            <span className="friends-empty-icon" aria-hidden="true"><FontAwesomeIcon icon={faUserGroup} /></span>
            <strong>Nothing waiting for you</strong>
            Friend requests and shows your friends add you to land here.
          </div>
        )}
      </div>
      <div className="friends-side">
        <AddFriend outgoing={friends.outgoing} emailed={friends.emailed} reload={reloadFriends} />
        <FriendList friends={friends} reload={() => Promise.all([reloadFriends(), reloadInvites()]).then(() => undefined)} />
      </div>
    </div>
  );
}

/** Friend requests to you. Answered ones stay (saying what happened) until you leave the page. */
function Requests({ requests, reload }: { requests: FriendRequest[]; reload: () => Promise<void> }) {
  const [answered, setAnswered] = useState<Record<number, 'busy' | 'accepted' | 'declined'>>({});
  const [kept, setKept] = useState<FriendRequest[]>([]);
  const shown = [...requests, ...kept.filter((k) => !requests.some((r) => r.id === k.id))].sort((a, b) => b.id - a.id);
  if (shown.length === 0) return null;

  const answer = (request: FriendRequest, action: 'accept' | 'decline') => {
    setAnswered((a) => ({ ...a, [request.id]: 'busy' }));
    setKept((k) => [...k.filter((x) => x.id !== request.id), request]);
    api
      .post('friend-request/', { action }, { params: { id: request.id } })
      .then(() => {
        setAnswered((a) => ({ ...a, [request.id]: action === 'accept' ? 'accepted' : 'declined' }));
        return reload();
      })
      .catch((error) => {
        console.error(error);
        setAnswered((a) => {
          const { [request.id]: _, ...rest } = a;
          return rest;
        });
      });
  };

  const waiting = shown.filter((r) => !answered[r.id] || answered[r.id] === 'busy').length;

  return (
    <section className="friends-section">
      <div className="section-head">
        <h2>Friend requests</h2>
        <span className="count">{waiting}</span>
      </div>
      <ul className="request-list">
        {shown.map((r) => {
          const state = answered[r.id];
          return (
            <li key={r.id} className={`request-card${state === 'declined' ? ' declined' : ''}`}>
              <Avatar person={r} size={48} />
              <div className="person-text">
                <span className="person-name">{fullName(r)}</span>
                <span className="person-sub">@{r.username} · {timeAgo(r.created_at)}</span>
              </div>
              <div className="request-actions" aria-live="polite">
                {state === 'accepted' ? (
                  <span className="request-result"><FontAwesomeIcon icon={faCheck} /> Friends</span>
                ) : state === 'declined' ? (
                  <span className="request-result declined">Declined</span>
                ) : (
                  <>
                    <button type="button" className="glass" onClick={() => answer(r, 'decline')} disabled={state === 'busy'}>Decline</button>
                    <button type="button" className="glass glass-primary" onClick={() => answer(r, 'accept')} disabled={state === 'busy'}>Accept</button>
                  </>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** Add someone by their exact username, or by email if they're not here yet; your own username to share; what you've sent. */
function AddFriend({ outgoing, emailed, reload }: { outgoing: FriendRequest[]; emailed: EmailInvite[]; reload: () => Promise<void> }) {
  const user = useUser();
  const [username, setUsername] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ text: string; ok: boolean } | null>(null);
  const [copied, setCopied] = useState(false);

  const byEmail = looksLikeEmail(username);
  const typingEmail = username.includes('@');

  const send = (event: React.FormEvent) => {
    event.preventDefault();
    if (!username.trim() || busy) return;
    setBusy(true);
    setMessage(null);
    (byEmail ? sendEmailInvite(username) : sendFriendRequest(username))
      .then((data) => {
        setMessage({ text: data.message, ok: true });
        setUsername('');
        return reload();
      })
      .catch((error) => setMessage({ text: error.response?.data?.message ?? 'Couldn’t send that. Try again.', ok: false }))
      .finally(() => setBusy(false));
  };

  const cancel = (r: FriendRequest) =>
    api.delete('friend-request/', { params: { id: r.id } }).then(reload).catch((error) => console.error(error));

  const copy = () =>
    navigator.clipboard?.writeText(user.username).then(() => {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    });

  return (
    <section className="friends-panel">
      <h2 className="friends-panel-title"><FontAwesomeIcon icon={faUserPlus} /> Add a friend</h2>
      <p className="friends-panel-hint">Type their exact username. Not on CrowdNote yet? Type their email and we’ll send them an invite.</p>
      <form className="add-friend-form" onSubmit={send}>
        <div className={`username-input${typingEmail ? ' email' : ''}`}>
          {!typingEmail && <span aria-hidden="true">@</span>}
          <input
            className="glass-input"
            value={username}
            onChange={(e) => setUsername(e.target.value.replace(/^@/, ''))}
            placeholder="username or email"
            aria-label="Their username or email"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            maxLength={100}
          />
        </div>
        <button type="submit" className="glass glass-primary" disabled={busy || !username.trim() || (typingEmail && !byEmail)}>
          {busy ? 'Sending…' : typingEmail ? 'Email invite' : 'Send request'}
        </button>
      </form>
      {message && <p className={`friend-message${message.ok ? ' ok' : ''}`} role="status">{message.text}</p>}

      <div className="my-username">
        <span>Yours is <strong>@{user.username}</strong></span>
        <button type="button" className="glass" onClick={copy}>
          <FontAwesomeIcon icon={copied ? faCheck : faCopy} /> {copied ? 'Copied' : 'Copy'}
        </button>
      </div>

      {outgoing.length > 0 && (
        <div className="sent-requests">
          <h3>Waiting for them to accept</h3>
          <ul>
            {outgoing.map((r) => (
              <li key={r.id}>
                <Avatar person={r} size={30} />
                <span className="person-text">
                  <span className="person-name">{fullName(r)}</span>
                  <span className="person-sub">@{r.username}</span>
                </span>
                <button type="button" className="text-button" onClick={() => cancel(r)}>Cancel</button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {emailed.length > 0 && (
        <div className="sent-requests">
          <h3>Invited by email</h3>
          <ul>
            {emailed.map((e) => (
              <li key={e.id}>
                <span className="email-bubble" style={{ width: 30, height: 30 }} aria-hidden="true"><FontAwesomeIcon icon={faEnvelope} size="sm" /></span>
                <span className="person-text">
                  <span className="person-name">{e.email}</span>
                  <span className="person-sub">{e.show ? `${e.show} · ` : ''}{timeAgo(e.created_at)}</span>
                </span>
                <button type="button" className="text-button" onClick={() => cancelEmailInvite(e.id).then(reload).catch((error) => console.error(error))} aria-label={`Cancel the invite to ${e.email}`}>
                  Cancel
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

/** Your friends, with remove (asks first). */
function FriendList({ friends, reload }: { friends: FriendsData; reload: () => Promise<void> }) {
  const [confirming, setConfirming] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const remove = (username: string) => {
    setBusy(true);
    api
      .delete('friends/', { params: { username } })
      .then(reload)
      .catch((error) => console.error(error))
      .finally(() => {
        setBusy(false);
        setConfirming(null);
      });
  };

  return (
    <section className="friends-panel">
      <h2 className="friends-panel-title">
        <FontAwesomeIcon icon={faUserGroup} /> Your friends
        {friends.friends.length > 0 && <span className="count">{friends.friends.length}</span>}
      </h2>
      {friends.friends.length === 0 ? (
        <p className="friends-panel-hint">No friends yet. Once someone accepts, you can add each other to the shows you went to together.</p>
      ) : (
        <ul className="friend-list">
          {friends.friends.map((f) => (
            <li key={f.username} className={confirming === f.username ? 'confirming' : ''}>
              <PersonLink person={f} className="friend-open">
                <Avatar person={f} size={38} />
                <span className="person-text">
                  <span className="person-name">{fullName(f)}</span>
                  <span className="person-sub">@{f.username}</span>
                </span>
              </PersonLink>
              {confirming === f.username ? (
                <span className="friend-confirm">
                  <button type="button" className="text-button" onClick={() => setConfirming(null)} disabled={busy}>Keep</button>
                  <button type="button" className="glass glass-danger" onClick={() => remove(f.username)} disabled={busy}>Remove</button>
                </span>
              ) : (
                <button type="button" className="text-button" onClick={() => setConfirming(f.username)} aria-label={`Remove ${fullName(f)} as a friend`}>
                  Remove
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
