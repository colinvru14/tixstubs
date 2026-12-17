import { useCallback, useEffect, useRef, useState } from 'react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faCommentDots, faPaperPlane, faUserPlus, faXmark } from '@fortawesome/free-solid-svg-icons';
import { api } from '../../../api';
import { Concert } from '../Home';
import { Stars, ratingWords } from '../StarRating';
import { Avatar, Person, fullName, timeAgo } from '../People';
import { SheetEmpty, SheetSection } from './EventSheet';
import { FriendsData, loadFriends, matchesPerson, sendFriendRequest } from '../Friends';
import './css/StubPanels.css';

interface Member extends Person {
  me: boolean;
  rating: number | null;
  rating_note: string;
}

interface Invited extends Person {
  id: number;
  /** You sent it, so you can take it back. */
  mine: boolean;
}

interface Comment extends Person {
  id: number;
  body: string;
  created_at: string;
  mine: boolean;
}

export interface Stub {
  stub_id: number | null;
  members: Member[];
  invited: Invited[];
  comments: Comment[];
}

/**
 * The concert's stub (who went, their ratings, the comments), refreshed every 20 seconds while the
 * pop-up is open and the page is visible, so a conversation keeps up.
 */
export function useStub(concertId: number) {
  const [stub, setStub] = useState<Stub | null>(null);
  const [failed, setFailed] = useState(false);

  const reload = useCallback(
    () =>
      api
        .get<Stub>('stub/', { params: { id: concertId } })
        .then(({ data }) => {
          setStub(data);
          setFailed(false);
        })
        .catch((error) => {
          console.error(error);
          setFailed(true);
        }),
    [concertId],
  );

  useEffect(() => {
    reload();
    const timer = window.setInterval(() => document.visibilityState === 'visible' && reload(), 20000);
    return () => window.clearInterval(timer);
  }, [reload]);

  return { stub, setStub, reload, failed };
}

interface WentWithProps {
  concert: Concert;
  stub: Stub | null;
  failed: boolean;
  reload: () => Promise<void>;
  upcoming: boolean;
}

/** Who went: you and the friends on the stub with their ratings, people invited, and adding more. */
export function WentWith({ concert, stub, failed, reload, upcoming }: WentWithProps) {
  const [adding, setAdding] = useState(false);
  const others = stub?.members.filter((m) => !m.me) ?? [];
  const rated = upcoming ? [] : (stub?.members ?? []).map((m) => (m.me ? concert.rating : m.rating)).filter((r): r is number => r !== null);
  const average = rated.length > 1 ? Math.round((rated.reduce((a, b) => a + b, 0) / rated.length) * 10) / 10 : null;

  const cancel = (invite: Invited) =>
    api.delete('stub-invite/', { params: { id: invite.id } }).then(reload).catch((error) => console.error(error));

  return (
    <SheetSection title={upcoming ? 'Going with' : 'Went with'} badge={average !== null ? `Group ${average.toFixed(1)} ★` : undefined}>
      {stub === null ? (
        failed ? (
          <SheetEmpty icon={<FontAwesomeIcon icon={faUserPlus} />}>Couldn't load who went. Try reopening this show.</SheetEmpty>
        ) : (
          <div className="people-loading" aria-label="Loading who went"><span /><span /></div>
        )
      ) : (
        <div className="went-with">
          {others.length === 0 && stub.invited.length === 0 && !adding && (
            <p className="went-with-hint">
              {upcoming
                ? 'Going with friends? Add them and this show lands in their CrowdNote too.'
                : 'Went with friends? Add them to share this stub: you’ll see each other’s ratings and can talk about the show. Only your CrowdNote friends can be added.'}
            </p>
          )}

          {(others.length > 0 || stub.invited.length > 0) && (
            <ul className="people-list">
              {stub.members
                .slice()
                .sort((a, b) => Number(b.me) - Number(a.me))
                .map((m) => (
                  <MemberRow
                    key={m.username}
                    member={m.me ? { ...m, rating: concert.rating, rating_note: concert.rating_note } : m}
                    upcoming={upcoming}
                  />
                ))}
              {stub.invited.map((invite) => (
                <li key={invite.id} className="person invited">
                  <Avatar person={invite} size={38} />
                  <div className="person-text">
                    <span className="person-name">{fullName(invite)}</span>
                    <span className="person-sub">@{invite.username} · invited, waiting to accept</span>
                  </div>
                  {invite.mine && (
                    <button type="button" className="person-cancel" onClick={() => cancel(invite)} aria-label={`Cancel the invite to ${fullName(invite)}`} title="Cancel invite">
                      <FontAwesomeIcon icon={faXmark} />
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}

          {adding ? (
            <FriendSearch
              concertId={concert.id}
              exclude={[...stub.members, ...stub.invited].map((p) => p.username)}
              onInvited={reload}
              onClose={() => setAdding(false)}
            />
          ) : (
            <button type="button" className="glass add-friend" onClick={() => setAdding(true)}>
              <FontAwesomeIcon icon={faUserPlus} /> Add a friend
            </button>
          )}
        </div>
      )}
    </SheetSection>
  );
}

function MemberRow({ member, upcoming }: { member: Member; upcoming: boolean }) {
  return (
    <li className={`person${member.me ? ' me' : ''}`}>
      <Avatar person={member} size={38} />
      <div className="person-text">
        <span className="person-name">
          {member.me ? 'You' : fullName(member)}
        </span>
        {!upcoming && member.rating !== null ? (
          <span className="person-rating">
            <Stars value={member.rating} />
            <span className="person-rating-words">{member.rating} · {ratingWords(member.rating)}</span>
          </span>
        ) : (
          <span className="person-sub">{member.me ? `@${member.username}` : upcoming ? `@${member.username}` : 'Hasn’t rated it yet'}</span>
        )}
        {!upcoming && member.rating !== null && member.rating_note && !member.me && (
          <q className="person-note">{member.rating_note}</q>
        )}
      </div>
    </li>
  );
}

/**
 * Pick a friend to add: your friends (not already on it) show straight away, and typing filters them.
 * Someone who isn't a friend yet can be sent a friend request here by their exact username.
 */
function FriendSearch({ concertId, exclude, onInvited, onClose }: {
  concertId: number;
  exclude: string[];
  onInvited: () => Promise<void>;
  onClose: () => void;
}) {
  const [query, setQuery] = useState('');
  const [friends, setFriends] = useState<FriendsData | null>(null);
  const [sending, setSending] = useState<string | null>(null);
  const [message, setMessage] = useState<{ text: string; ok: boolean } | null>(null);
  const input = useRef<HTMLInputElement>(null);

  const refresh = useCallback(() => loadFriends().then(setFriends).catch((error) => console.error(error)), []);

  useEffect(() => {
    input.current?.focus();
    refresh();
  }, [refresh]);

  const invite = (person: Person) => {
    setSending(person.username);
    setMessage(null);
    api
      .post('stub-invite/', { username: person.username }, { params: { id: concertId } })
      .then(() => onInvited())
      .then(() => {
        setMessage({ text: `Invite sent to ${person.fname || person.username}. It’ll show up on their Friends page.`, ok: true });
        setQuery('');
        input.current?.focus();
      })
      .catch((error) => setMessage({ text: error.response?.data?.message ?? 'Couldn’t send the invite. Try again.', ok: false }))
      .finally(() => setSending(null));
  };

  const request = (username: string) => {
    setSending('@request');
    setMessage(null);
    sendFriendRequest(username)
      .then((data) => {
        setMessage({
          text: data.friends ? `${data.message} You can add them now.` : `${data.message} Once they accept, you can add them to this show.`,
          ok: true,
        });
        return refresh();
      })
      .catch((error) => setMessage({ text: error.response?.data?.message ?? 'Couldn’t send that. Try again.', ok: false }))
      .finally(() => setSending(null));
  };

  const q = query.trim().replace(/^@/, '');
  const available = (friends?.friends ?? []).filter((f) => !exclude.includes(f.username));
  const shown = available.filter((f) => matchesPerson(f, q)).slice(0, q ? 8 : 6);
  const pending = friends?.outgoing.find((r) => r.username.toLowerCase() === q.toLowerCase());
  const usernameLike = /^[A-Za-z0-9_.-]{2,32}$/.test(q);

  return (
    <div className="friend-search">
      <div className="friend-search-bar">
        <input
          ref={input}
          className="glass-input"
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && shown[0]) invite(shown[0]);
            if (e.key === 'Escape') {
              e.stopPropagation(); // close the search, not the pop-up
              onClose();
            }
          }}
          placeholder={available.length ? 'Search your friends' : 'Their username'}
          aria-label="Find a friend"
          autoCapitalize="none"
          maxLength={64}
        />
        <button type="button" className="glass friend-search-done" onClick={onClose}>Done</button>
      </div>
      {friends !== null && (
        <ul className="friend-results" aria-label="Your friends">
          {shown.map((p) => (
            <li key={p.username}>
              <Avatar person={p} size={34} />
              <div className="person-text">
                <span className="person-name">{fullName(p)}</span>
                <span className="person-sub">@{p.username}</span>
              </div>
              <button type="button" className="glass glass-primary friend-invite" onClick={() => invite(p)} disabled={sending !== null}>
                {sending === p.username ? 'Sending…' : 'Add'}
              </button>
            </li>
          ))}
          {shown.length === 0 && (
            <li className="friend-none">
              {friends.friends.length === 0
                ? 'Only friends can be added to shows, and you haven’t added any yet. Type a friend’s exact username to send them a request.'
                : available.length === 0 && !q
                  ? 'All your friends are already on this show.'
                  : q
                    ? `None of your friends match “${q}”.`
                    : 'Type a name to find a friend.'}
            </li>
          )}
          {q && shown.length === 0 && usernameLike && (
            <li className="friend-request-row">
              {pending ? (
                <span className="person-sub">You’ve asked @{pending.username} to be friends. Once they accept, you can add them here.</span>
              ) : (
                <>
                  <span className="person-sub">Not friends yet?</span>
                  <button type="button" className="glass friend-invite" onClick={() => request(q)} disabled={sending !== null}>
                    {sending === '@request' ? 'Sending…' : `Send @${q} a friend request`}
                  </button>
                </>
              )}
            </li>
          )}
        </ul>
      )}
      {message && <p className={`friend-message${message.ok ? ' ok' : ''}`} role="status">{message.text}</p>}
    </div>
  );
}

/** The conversation on the stub: everyone on it can read and post. */
export function Comments({ concertId, stub, reload }: { concertId: number; stub: Stub | null; reload: () => Promise<void> }) {
  const [draft, setDraft] = useState('');
  const [posting, setPosting] = useState(false);
  const [error, setError] = useState('');
  const list = useRef<HTMLOListElement>(null);
  const count = stub?.comments.length ?? 0;
  const lastCount = useRef(count);

  // new comments: keep the newest in view
  useEffect(() => {
    if (count > lastCount.current) list.current?.lastElementChild?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    lastCount.current = count;
  }, [count]);

  if (!stub) return null;

  const shared = stub.stub_id !== null;

  const post = () => {
    const body = draft.trim();
    if (!body || posting) return;
    setPosting(true);
    setError('');
    api
      .post('comments/', { body }, { params: { id: concertId } })
      .then(() => reload())
      .then(() => setDraft(''))
      .catch((e) => setError(e.response?.data?.message ?? 'Couldn’t post that. Try again.'))
      .finally(() => setPosting(false));
  };

  const remove = (comment: Comment) =>
    api.delete('comments/', { params: { id: comment.id } }).then(reload).catch((e) => console.error(e));

  return (
    <SheetSection title="Comments" badge={count > 0 ? String(count) : undefined}>
      {!shared ? (
        <SheetEmpty icon={<FontAwesomeIcon icon={faCommentDots} />}>
          Add the friends you went with and you can talk about the show here.
        </SheetEmpty>
      ) : (
        <div className="comments">
          {count === 0 ? (
            <p className="comments-empty">No comments yet. Start the conversation.</p>
          ) : (
            <ol className="comment-list" ref={list}>
              {stub.comments.map((c) => (
                <li key={c.id} className={`comment${c.mine ? ' mine' : ''}`}>
                  <Avatar person={c} size={32} />
                  <div className="comment-bubble">
                    <div className="comment-head">
                      <span className="comment-name">{c.mine ? 'You' : fullName(c)}</span>
                      <time dateTime={c.created_at} title={new Date(c.created_at).toLocaleString()}>{timeAgo(c.created_at)}</time>
                      {c.mine && (
                        <button type="button" className="comment-delete" onClick={() => remove(c)}>Delete</button>
                      )}
                    </div>
                    <p className="comment-body">{c.body}</p>
                  </div>
                </li>
              ))}
            </ol>
          )}
          <form
            className="comment-compose"
            onSubmit={(e) => {
              e.preventDefault();
              post();
            }}
          >
            <textarea
              className="glass-input"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) post();
              }}
              placeholder="Say something about the show…"
              maxLength={2000}
              rows={2}
              aria-label="Write a comment"
            />
            <button type="submit" className="glass glass-primary comment-send" disabled={posting || !draft.trim()} aria-label="Post comment">
              <FontAwesomeIcon icon={faPaperPlane} />
            </button>
          </form>
          {error && <p className="friend-message" role="alert">{error}</p>}
        </div>
      )}
    </SheetSection>
  );
}
