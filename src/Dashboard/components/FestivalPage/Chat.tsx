import { ReactNode, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faComments, faPaperPlane } from '@fortawesome/free-solid-svg-icons';
import { EmptyState, Notice } from '../../../CrowdNote/Message';
import { api } from '../../../api';
import { Avatar, fullName } from '../People';
import { PersonLink } from '../Profile/PersonLink';
import { SafetyButton } from '../Safety';
import { FestivalPost, PageKind, problem } from './types';

const EVERY = 4000; // ms between looks for new messages, while you're looking at it
const NEAR = 80;    // px from the end that still counts as reading the latest

const day = (iso: string) => new Date(iso).toDateString();
const dayLabel = (iso: string) =>
  day(iso) === new Date().toDateString() ? 'Today' : new Date(iso).toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' });
const clock = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
const sameWriter = (a: FestivalPost, b: FestivalPost) => a.mine === b.mine && a.username === b.username && fullName(a) === fullName(b) && a.photo === b.photo;

interface Props {
  pageId: number;
  kind: PageKind;
  name: string;
  /** You've added it; the chat is only for people who have. */
  canPost: boolean;
  addButton: ReactNode;
  /** You've seen the latest messages. */
  onRead: () => void;
}

/** One chat for everyone going. It asks for new messages every few seconds. */
export function Chat({ pageId, kind, name, canPost, addButton, onRead }: Props) {
  const [messages, setMessages] = useState<FestivalPost[] | null>(null);
  const [more, setMore] = useState(false);
  const [offline, setOffline] = useState(false);
  const [error, setError] = useState('');
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [unseen, setUnseen] = useState(false);
  const list = useRef<HTMLDivElement>(null);
  const atEnd = useRef(true);
  const heightBefore = useRef<number | null>(null); // set while earlier ones are being put above
  const newest = useRef(0);
  const asked = useRef(0);

  const load = useCallback(() => {
    const mine = ++asked.current;
    return api
      .get<{ posts: FestivalPost[]; more: boolean }>('festival-page/posts/', { params: { id: pageId, kind: 'chat' } })
      .then(({ data }) => {
        if (mine !== asked.current) return;
        const first = data.posts[0]?.id ?? 0;
        setMessages((old) => {
          // earlier ones you've loaded stay, unless so much was said that there'd be a gap
          const earlier = (old ?? []).filter((m) => m.id < first);
          const joined = !data.more || (old ?? []).some((m) => m.id >= first);
          if (!joined || !earlier.length) setMore(data.more);
          return joined ? [...earlier, ...data.posts] : data.posts;
        });
        setOffline(false);
        onRead();
      })
      .catch((e) => {
        console.error(e);
        setOffline(true);
      });
  }, [pageId, onRead]);

  useEffect(() => {
    if (!canPost) return;
    load();
    const visible = () => document.visibilityState === 'visible' && load();
    const timer = window.setInterval(visible, EVERY);
    document.addEventListener('visibilitychange', visible);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', visible);
    };
  }, [canPost, load]);

  // stay at the latest unless you've scrolled up; stay where you were when earlier ones load above
  useLayoutEffect(() => {
    const box = list.current;
    if (!box || !messages) return;
    const last = messages[messages.length - 1]?.id ?? 0;
    if (heightBefore.current !== null) {
      box.scrollTop += box.scrollHeight - heightBefore.current;
      heightBefore.current = null;
    } else if (atEnd.current) {
      box.scrollTop = box.scrollHeight;
    } else if (last > newest.current) {
      setUnseen(true);
    }
    newest.current = Math.max(newest.current, last);
  }, [messages]);

  if (!canPost) {
    return (
      <EmptyState icon={faComments} title={`The chat is for people who’ve added this ${kind}`}>
        Add it to see what everyone’s saying.
        <div className="empty-actions">{addButton}</div>
      </EmptyState>
    );
  }

  const toEnd = () => {
    const box = list.current;
    if (box) box.scrollTop = box.scrollHeight;
    atEnd.current = true;
    setUnseen(false);
  };
  const loadEarlier = () => {
    if (!messages?.length) return;
    api
      .get<{ posts: FestivalPost[]; more: boolean }>('festival-page/posts/', { params: { id: pageId, kind: 'chat', before: messages[0].id } })
      .then(({ data }) => {
        heightBefore.current = list.current?.scrollHeight ?? null;
        setMessages((old) => [...data.posts.filter((p) => !old?.some((m) => m.id === p.id)), ...(old ?? [])]);
        setMore(data.more);
      })
      .catch((e) => setError(problem(e, 'Couldn’t load earlier messages.')));
  };
  const send = () => {
    const body = draft.trim();
    if (!body || sending) return;
    setSending(true);
    setError('');
    api
      .post<{ post: FestivalPost }>('festival-page/posts/', { kind: 'chat', body }, { params: { id: pageId } })
      .then(({ data }) => {
        asked.current += 1; // one asked for before this was said mustn't take it away again
        atEnd.current = true;
        setUnseen(false);
        setMessages((old) => [...(old ?? []).filter((m) => m.id !== data.post.id), data.post]);
        setDraft('');
      })
      .catch((e) => setError(problem(e, 'Couldn’t send that. Please try again.')))
      .finally(() => setSending(false));
  };
  const remove = (id: number) => {
    setError('');
    api
      .delete('festival-page/posts/', { params: { id: pageId, post: id } })
      .then(() => {
        asked.current += 1;
        setMessages((old) => (old ?? []).filter((m) => m.id !== id));
      })
      .catch((e) => setError(problem(e, 'Couldn’t delete that. Please try again.')));
  };

  return (
    <section className="band-panel festival-chat" aria-label={`Chat for ${name}`}>
      <div
        className="festival-chat-list"
        ref={list}
        tabIndex={0}
        role="log"
        aria-label="Messages"
        onScroll={(e) => {
          const box = e.currentTarget;
          atEnd.current = box.scrollHeight - box.scrollTop - box.clientHeight < NEAR;
          if (atEnd.current) setUnseen(false);
        }}
      >
        {messages === null ? (
          <Notice tone={offline ? 'error' : 'busy'}>{offline ? 'Couldn’t load the chat. Trying again…' : 'One moment…'}</Notice>
        ) : messages.length === 0 ? (
          <EmptyState small icon={faComments} title="Nobody’s said anything yet">Say hello to everyone going to {name}.</EmptyState>
        ) : (
          <>
            {more && <button type="button" className="glass festival-earlier" onClick={loadEarlier}>Earlier messages</button>}
            <ol>
              {messages.map((m, i) => {
                const before = messages[i - 1];
                const newDay = !before || day(before.created_at) !== day(m.created_at);
                const follows = !newDay && sameWriter(before, m) && Date.parse(m.created_at) - Date.parse(before.created_at) < 300000;
                return (
                  <li key={m.id} className={`${m.mine ? 'mine' : ''}${follows ? ' follows' : ''}`}>
                    {newDay && <span className="festival-chat-day">{dayLabel(m.created_at)}</span>}
                    <div className="festival-message">
                      {!m.mine && <span className="festival-chat-face">{!follows && <PersonLink person={m} quiet><Avatar person={m} size={34} /></PersonLink>}</span>}
                      <div className="festival-bubble">
                        {!m.mine && !follows && <strong><PersonLink person={m}>{fullName(m)}</PersonLink></strong>}
                        <p>{m.body}</p>
                      </div>
                      <span className="festival-chat-side">
                        <time dateTime={m.created_at}>{clock(m.created_at)}</time>
                        {m.mine ? <button type="button" className="festival-quiet" onClick={() => remove(m.id)}>Delete</button> : <SafetyButton person={m} target={{ kind: 'festival_post', id: m.id }} />}
                      </span>
                    </div>
                  </li>
                );
              })}
            </ol>
          </>
        )}
      </div>
      {unseen && <button type="button" className="glass glass-primary festival-unseen" onClick={toEnd}>New messages</button>}
      {offline && messages && <Notice tone="check">You’re offline. New messages will show when you’re back.</Notice>}
      {error && <Notice>{error}</Notice>}
      <form className="comment-compose" onSubmit={(e) => { e.preventDefault(); send(); }}>
        <textarea
          className="glass-input"
          rows={1}
          value={draft}
          maxLength={1000}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              send();
            }
          }}
          placeholder="Message everyone here"
          aria-label="Message everyone here"
        />
        <button type="submit" className="glass glass-primary comment-send" disabled={sending || !draft.trim()} aria-label="Send"><FontAwesomeIcon icon={faPaperPlane} /></button>
      </form>
      <p className="festival-chat-note">Everyone who’s added this {kind} can read this, and sees your name and photo. Keep phone numbers and addresses out of it.{kind === 'show' && ' If someone needs help, tell the venue’s staff or call emergency services: nobody watches this chat.'}</p>
    </section>
  );
}
