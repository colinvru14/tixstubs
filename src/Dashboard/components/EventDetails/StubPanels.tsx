import { useCallback, useEffect, useRef, useState } from 'react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faCommentDots, faEnvelope, faHeart, faUserPlus, faXmark } from '@fortawesome/free-solid-svg-icons';
import { Notice, SheetEmpty } from '../../../CrowdNote/Message';
import { api } from '../../../api';
import { Stars, ratingWords } from '../StarRating';
import { Avatar, Person, fullName } from '../People';
import { SheetSection } from './EventSheet';
import { EmailInvite, FriendsData, cancelEmailInvite, loadFriends, looksLikeEmail, matchesPerson, sendEmailInvite, sendFriendRequest } from '../Friends';
import { CommentThread, ThreadComment } from '../Comments';
import { StubRef, isFestivalRef, stubBody, stubParams } from './stubRef';
import { PersonLink } from '../Profile/PersonLink';
import './css/StubPanels.css';

interface Member extends Person {
  me: boolean;
  rating: number | null;
  rating_note: string;
  /** They keep it to themselves, or to friends and you aren't one. */
  rating_hidden?: boolean;
  /** Of the night; empty if they didn't pick one, or keep their rating to themselves. */
  favourite_song?: string;
  /** On a festival: the artists they saw there. */
  saw?: SeenArtist[];
}

export interface SeenArtist {
  /** Their concert. */
  id: number;
  artist: string;
  date: string;
  stage: string;
  cover_img: string;
}

interface Invited extends Person {
  id: number;
  /** You sent it, so you can take it back. */
  mine: boolean;
}

export interface Stub {
  stub_id: number | null;
  members: Member[];
  invited: Invited[];
  /** Others are on it or invited to it. */
  shared: boolean;
  /** Invites you emailed that haven't been used. Only yours. */
  emailed: EmailInvite[];
  comments: ThreadComment[];
}

/**
 * A concert's or festival's stub (who went, their ratings, the comments), refreshed every 20 seconds while the
 * pop-up is open and the page is visible, so a conversation keeps up.
 */
export function useStub(ref: StubRef) {
  const [stub, setStub] = useState<Stub | null>(null);
  const [failed, setFailed] = useState(false);

  const reload = useCallback(
    () =>
      api
        .get<Stub>('stub/', { params: stubParams(ref) })
        .then(({ data }) => {
          setStub(data);
          setFailed(false);
        })
        .catch((error) => {
          console.error(error);
          setFailed(true);
        }),
    [ref],
  );

  useEffect(() => {
    reload();
    const timer = window.setInterval(() => document.visibilityState === 'visible' && reload(), 20000);
    return () => window.clearInterval(timer);
  }, [reload]);

  return { stub, setStub, reload, failed };
}

interface WentWithProps {
  /** You've set it to "Only me": no adding friends until that changes. */
  onlyMe?: boolean;
  of: StubRef;
  /** For a concert: your rating as it is now, which can be newer than the stub's. */
  mine?: { rating: number | null; rating_note: string };
  stub: Stub | null;
  failed: boolean;
  reload: () => Promise<void>;
  upcoming: boolean;
}

/** Who went: you and the friends on the stub with their ratings, people invited, and adding more. */
export function WentWith({ of, mine, stub, failed, reload, upcoming, onlyMe }: WentWithProps) {
  const [adding, setAdding] = useState(false);
  const festival = isFestivalRef(of);
  const what = festival ? 'festival' : 'show';
  const others = stub?.members.filter((m) => !m.me) ?? [];
  const rated = upcoming ? [] : (stub?.members ?? []).map((m) => (m.me && mine ? mine.rating : m.rating)).filter((r): r is number => r !== null);
  const average = rated.length > 1 ? Math.round((rated.reduce((a, b) => a + b, 0) / rated.length) * 10) / 10 : null;

  const cancel = (invite: Invited) =>
    api.delete('stub-invite/', { params: { id: invite.id } }).then(reload).catch((error) => console.error(error));

  return (
    <SheetSection title={upcoming ? 'Going with' : 'Went with'} tab="friends" badge={average !== null ? `Group ${average.toFixed(1)} ★` : undefined}>
      {stub === null ? (
        failed ? (
          <SheetEmpty icon={<FontAwesomeIcon icon={faUserPlus} />}>Couldn't load who went. Try reopening this {what}.</SheetEmpty>
        ) : (
          <div className="people-loading" aria-label="Loading who went"><span /><span /></div>
        )
      ) : (
        <div className="went-with">
          {others.length === 0 && stub.invited.length === 0 && stub.emailed.length === 0 && !adding && !onlyMe && (
            <p className="went-with-hint">
              {upcoming
                ? `Going with friends? Add them and this ${what} lands in their CrowdNote too.`
                : festival
                ? 'Went with friends? Add them to share this festival: they can say which artists they saw, and you’ll see each other’s photos and videos. Not on CrowdNote yet? Invite them by email.'
                : 'Went with friends? Add them to share this stub: you’ll see each other’s ratings and can talk about the show. Not on CrowdNote yet? Invite them by email.'}
            </p>
          )}

          {(others.length > 0 || stub.invited.length > 0 || stub.emailed.length > 0) && (
            <ul className="people-list">
              {stub.members
                .slice()
                .sort((a, b) => Number(b.me) - Number(a.me))
                .map((m) => (
                  <MemberRow
                    key={m.username}
                    member={m.me && mine ? { ...m, ...mine } : m}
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
              {stub.emailed.map((e) => (
                <li key={`email${e.id}`} className="person invited">
                  <span className="email-bubble" style={{ width: 38, height: 38 }} aria-hidden="true"><FontAwesomeIcon icon={faEnvelope} /></span>
                  <div className="person-text">
                    <span className="person-name">{e.email}</span>
                    <span className="person-sub">Invited by email, waiting for them to join</span>
                  </div>
                  <button
                    type="button"
                    className="person-cancel"
                    onClick={() => cancelEmailInvite(e.id).then(reload).catch((error) => console.error(error))}
                    aria-label={`Cancel the invite to ${e.email}`}
                    title="Cancel invite"
                  >
                    <FontAwesomeIcon icon={faXmark} />
                  </button>
                </li>
              ))}
            </ul>
          )}

          {onlyMe ? (
            <p className="went-with-hint">Only you can see this show. To add friends, change who can see it first.</p>
          ) : adding ? (
            <FriendSearch
              of={of}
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

const sawText = (n: number) => (n === 0 ? 'Hasn’t picked any artists yet' : `Saw ${n} artist${n === 1 ? '' : 's'}`);

function MemberRow({ member, upcoming }: { member: Member; upcoming: boolean }) {
  return (
    <li className={`person${member.me ? ' me' : ''}`}>
      <PersonLink person={member} quiet><Avatar person={member} size={38} /></PersonLink>
      <div className="person-text">
        <span className="person-name">
          <PersonLink person={member}>{member.me ? 'You' : fullName(member)}</PersonLink>
        </span>
        {!upcoming && member.rating !== null ? (
          <span className="person-rating">
            <Stars value={member.rating} />
            <span className="person-rating-words">{member.rating} · {ratingWords(member.rating)}</span>
          </span>
        ) : (
          <span className="person-sub">{member.me && !member.saw ? `@${member.username}` : upcoming ? `@${member.username}` : member.saw ? sawText(member.saw.length) : member.rating_hidden ? 'Keeps their rating private' : 'Hasn’t rated it yet'}</span>
        )}
        {!upcoming && member.rating !== null && member.rating_note && !member.me && (
          <q className="person-note">{member.rating_note}</q>
        )}
        {!upcoming && member.rating !== null && member.favourite_song && !member.me && (
          <span className="person-song" title="Favourite song"><FontAwesomeIcon icon={faHeart} /> {member.favourite_song}</span>
        )}
      </div>
    </li>
  );
}

/**
 * Pick a friend to add: your friends (not already on it) show straight away, and typing filters them.
 * Someone who isn't a friend yet can be sent a friend request here by their exact username, or, if they're
 * not on CrowdNote, an email with this show waiting for them.
 */
function FriendSearch({ of, exclude, onInvited, onClose }: {
  of: StubRef;
  exclude: string[];
  onInvited: () => Promise<void>;
  onClose: () => void;
}) {
  const what = isFestivalRef(of) ? 'festival' : 'show';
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
      .post('stub-invite/', { username: person.username }, { params: stubParams(of) })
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
          text: data.friends ? `${data.message} You can add them now.` : `${data.message} Once they accept, you can add them to this ${what}.`,
          ok: true,
        });
        return refresh();
      })
      .catch((error) => setMessage({ text: error.response?.data?.message ?? 'Couldn’t send that. Try again.', ok: false }))
      .finally(() => setSending(null));
  };

  const emailInvite = () => {
    setSending('@email');
    setMessage(null);
    sendEmailInvite(query, stubBody(of))
      .then((data) => onInvited().then(() => {
        setMessage({ text: `${data.message} This ${what} will be waiting for them when they join.`, ok: true });
        setQuery('');
        input.current?.focus();
      }))
      .catch((error) => setMessage({ text: error.response?.data?.message ?? 'Couldn’t send the invite. Try again.', ok: false }))
      .finally(() => setSending(null));
  };

  const byEmail = looksLikeEmail(query);
  const typingEmail = /\S@/.test(query.trim());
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
            if (e.key === 'Enter' && sending === null) {
              if (byEmail) emailInvite();
              else if (shown[0]) invite(shown[0]);
            }
            if (e.key === 'Escape') {
              e.stopPropagation(); // close the search, not the pop-up
              onClose();
            }
          }}
          placeholder={available.length ? 'Search your friends, or type an email' : 'Their username or email'}
          aria-label="Find a friend"
          autoCapitalize="none"
          maxLength={100}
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
          {typingEmail && (
            <li className="friend-request-row">
              <span className="person-sub">{byEmail ? `We’ll email them this ${what}. It’ll be waiting when they join.` : 'Keep typing their email address…'}</span>
              {byEmail && (
                <button type="button" className="glass glass-primary friend-invite" onClick={emailInvite} disabled={sending !== null}>
                  {sending === '@email' ? 'Sending…' : 'Email invite'}
                </button>
              )}
            </li>
          )}
          {shown.length === 0 && !typingEmail && (
            <li className="friend-none">
              {friends.friends.length === 0
                ? 'Only friends can be added to shows, and you haven’t added any yet. Type a friend’s exact username to send them a request, or their email if they’re not on CrowdNote.'
                : available.length === 0 && !q
                  ? `All your friends are already on this ${what}.`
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
      {message && <Notice tone={message.ok ? 'ok' : 'error'} className="friend-message">{message.text}</Notice>}
    </div>
  );
}

/** The conversation on the stub: everyone on it can read and post. */
export function Comments({ of, stub, reload }: { of: StubRef; stub: Stub | null; reload: () => Promise<void> }) {
  if (!stub) return null;
  const count = stub.comments.length;
  const what = isFestivalRef(of) ? 'festival' : 'show';

  return (
    <SheetSection title="Comments" tab="comments" badge={count > 0 ? String(count) : undefined}>
      {stub.stub_id === null ? (
        <SheetEmpty icon={<FontAwesomeIcon icon={faCommentDots} />}>
          Add the friends you went with and you can talk about the {what} here.
        </SheetEmpty>
      ) : (
        <CommentThread
          kind="stub_comment"
          comments={stub.comments}
          onPost={(body) => api.post('comments/', { body }, { params: stubParams(of) }).then(reload)}
          onDelete={(c) => api.delete('comments/', { params: { id: c.id } }).then(reload)}
          placeholder={`Say something about the ${what}…`}
          emptyText="No comments yet. Start the conversation."
        />
      )}
    </SheetSection>
  );
}
