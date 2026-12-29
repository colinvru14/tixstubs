import { useCallback, useEffect, useRef, useState } from 'react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faArrowLeft, faCircleExclamation, faComments, faPen, faRotateRight } from '@fortawesome/free-solid-svg-icons';
import { EmptyState, Notice } from '../../../CrowdNote/Message';
import { api } from '../../../api';
import { CommentThread } from '../Comments';
import { LikeButton } from '../Likes';
import { Avatar, fullName, timeAgo } from '../People';
import { PersonLink } from '../Profile/PersonLink';
import { SafetyButton } from '../Safety';
import { SearchBox } from './SearchBox';
import { FestivalPost, PageKind, problem } from './types';

interface Props {
  pageId: number;
  kind: PageKind;
  /** You've added it. */
  canPost: boolean;
  topicId: number | null;
  onOpenTopic: (id: number) => void;
  onCloseTopic: () => void;
}

export function Forum(props: Props) {
  // side by side where there's room; on a phone a topic takes the list's place (see .festival-forum)
  return (
    <div className={`festival-forum${props.topicId ? ' reading' : ''}`}>
      <Topics {...props} />
      {props.topicId && <Topic key={props.topicId} {...props} topicId={props.topicId} />}
    </div>
  );
}

function Topics({ pageId, kind, canPost, topicId, onOpenTopic }: Props) {
  const [topics, setTopics] = useState<FestivalPost[] | null>(null);
  const [next, setNext] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [loading, setLoading] = useState(false);
  const [writing, setWriting] = useState(false);
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState(''); // what's been searched for, a moment after typing stops
  const asked = useRef(0);
  useEffect(() => {
    const timer = window.setTimeout(() => setQuery(search.trim()), 250);
    return () => window.clearTimeout(timer);
  }, [search]);

  const load = useCallback(
    (before?: string) => {
      const mine = ++asked.current;
      setLoading(true);
      setFailed(false);
      api
        .get<{ posts: FestivalPost[]; next: string | null }>('festival-page/posts/', { params: { id: pageId, kind: 'topic', q: query || undefined, before } })
        .then(({ data }) => {
          if (mine !== asked.current) return; // something else has been searched for since
          setTopics((old) => {
            if (!before || !old) return data.posts;
            const seen = new Set(old.map((t) => t.id));
            return [...old, ...data.posts.filter((t) => !seen.has(t.id))];
          });
          setNext(data.next);
        })
        .catch(() => mine === asked.current && setFailed(true))
        .finally(() => mine === asked.current && setLoading(false));
    },
    [pageId, query],
  );
  // again when a topic opens or closes, as it may be new, gone or have more replies
  useEffect(() => load(), [load, topicId]);

  return (
    <section className="festival-topic-list" aria-label="Forum">
      <div className="festival-section-head">
        <div>
          <h2>Forum</h2>
          <p>Questions, plans and lost property. Anyone on CrowdNote can read it, and posts show your name and photo.</p>
        </div>
        {canPost && !writing && <button type="button" className="glass glass-primary" onClick={() => setWriting(true)}><FontAwesomeIcon icon={faPen} /> New topic</button>}
      </div>
      {writing && <NewTopic pageId={pageId} onCancel={() => setWriting(false)} onDone={(t) => { setWriting(false); setSearch(''); onOpenTopic(t.id); }} />}
      {(search || (topics && topics.length > 0)) && <SearchBox value={search} onChange={setSearch} label="Search topics and replies" />}
      {topics === null ? (
        failed ? (
          <EmptyState icon={faCircleExclamation} title="Couldn’t load the forum" role="alert">
            Check your connection and try again.
            <button className="glass empty-action" onClick={() => load()}><FontAwesomeIcon icon={faRotateRight} /> Try again</button>
          </EmptyState>
        ) : <Notice tone="busy">One moment…</Notice>
      ) : topics.length === 0 && query ? (
        <EmptyState small icon={faComments} title={`Nothing about “${query}”`} role="status">Try other words{canPost ? ', or start a topic' : ''}.</EmptyState>
      ) : topics.length === 0 ? (
        !writing && <EmptyState icon={faComments} title="No topics yet">{canPost ? 'Ask the first question, or share your plans.' : `Add this ${kind} to start the first one.`}</EmptyState>
      ) : (
        <ul className="festival-topics">
          {topics.map((t) => (
            <li key={t.id}>
              <button type="button" className={t.id === topicId ? 'active' : ''} aria-current={t.id === topicId ? 'true' : undefined} onClick={() => t.id !== topicId && onOpenTopic(t.id)}>
                <Avatar person={t} size={42} />
                <span className="festival-topic-text">
                  <strong>{t.title}</strong>
                  {t.body && <span className="festival-topic-body">{t.body}</span>}
                  <small>{t.mine ? 'You' : fullName(t)} · {t.replies ? `last reply ${timeAgo(t.last_at)}` : timeAgo(t.created_at)}</small>
                </span>
                <span className="festival-topic-count"><strong>{t.replies}</strong> {t.replies === 1 ? 'reply' : 'replies'}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {topics && failed && <Notice>Couldn’t load more. Please try again.</Notice>}
      {topics && next && <div className="feed-more"><button className="glass feed-more-button" onClick={() => load(next)} disabled={loading}>{loading ? 'Loading…' : 'Show more'}</button></div>}
    </section>
  );
}

function NewTopic({ pageId, onCancel, onDone }: { pageId: number; onCancel: () => void; onDone: (topic: FestivalPost) => void }) {
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const post = () => {
    setBusy(true);
    setError('');
    api
      .post<{ post: FestivalPost }>('festival-page/posts/', { kind: 'topic', title, body }, { params: { id: pageId } })
      .then(({ data }) => onDone(data.post))
      .catch((e) => {
        setError(problem(e, 'Couldn’t post that. Please try again.'));
        setBusy(false);
      });
  };
  return (
    <form className="band-panel festival-form" onSubmit={(e) => { e.preventDefault(); if (title.trim() && !busy) post(); }}>
      <input className="glass-input" type="text" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={150} placeholder="What’s it about?" aria-label="Title" autoFocus />
      <textarea className="glass-input" rows={4} value={body} onChange={(e) => setBody(e.target.value)} maxLength={4000} placeholder="Say more (optional)" aria-label="Say more" />
      {error && <Notice>{error}</Notice>}
      <div className="festival-form-actions">
        <button type="button" className="glass" onClick={onCancel} disabled={busy}>Cancel</button>
        <button type="submit" className="glass glass-primary" disabled={busy || !title.trim()}>{busy ? 'Posting…' : 'Post topic'}</button>
      </div>
    </form>
  );
}

function Topic({ pageId, kind, canPost, topicId, onCloseTopic }: Props & { topicId: number }) {
  const [thread, setThread] = useState<{ topic: FestivalPost; replies: FestivalPost[] } | null>(null);
  const [failed, setFailed] = useState<'gone' | 'error' | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(
    () =>
      api
        .get<{ topic: FestivalPost; replies: FestivalPost[] }>('festival-page/posts/', { params: { id: pageId, topic: topicId } })
        .then(({ data }) => {
          setThread(data);
          setFailed(null);
        })
        .catch((e) => setFailed(e.response?.status === 404 ? 'gone' : 'error')),
    [pageId, topicId],
  );
  useEffect(() => {
    load();
    const timer = window.setInterval(() => document.visibilityState === 'visible' && load(), 20000);
    return () => window.clearInterval(timer);
  }, [load]);

  const remove = (id: number) => api.delete('festival-page/posts/', { params: { id: pageId, post: id } });
  const removeTopic = () => {
    setError('');
    remove(topicId).then(onCloseTopic).catch((e) => setError(problem(e, 'Couldn’t delete that. Please try again.')));
  };

  return (
    <section className="festival-topic-open" aria-label="Topic">
      <button type="button" className="glass festival-all-topics" onClick={onCloseTopic}><FontAwesomeIcon icon={faArrowLeft} /> All topics</button>
      {failed === 'gone' ? (
        <EmptyState icon={faComments} title="This topic isn’t here any more" role="alert">It may have been deleted.</EmptyState>
      ) : !thread ? (
        failed ? (
          <EmptyState icon={faCircleExclamation} title="Couldn’t load this topic" role="alert">
            Check your connection and try again.
            <button className="glass empty-action" onClick={load}><FontAwesomeIcon icon={faRotateRight} /> Try again</button>
          </EmptyState>
        ) : <Notice tone="busy">One moment…</Notice>
      ) : (
        <>
          <article className="band-panel festival-topic">
            <header>
              <PersonLink person={thread.topic} quiet><Avatar person={thread.topic} size={42} /></PersonLink>
              <p>
                <strong><PersonLink person={thread.topic}>{thread.topic.mine ? 'You' : fullName(thread.topic)}</PersonLink></strong>
                <time dateTime={thread.topic.created_at} title={new Date(thread.topic.created_at).toLocaleString()}>{timeAgo(thread.topic.created_at)}</time>
              </p>
              {thread.topic.mine ? (
                confirming ? (
                  <span className="festival-confirm">
                    Delete it and its replies?
                    <button type="button" className="glass" onClick={() => setConfirming(false)}>Cancel</button>
                    <button type="button" className="glass glass-danger" onClick={removeTopic}>Delete</button>
                  </span>
                ) : <button type="button" className="festival-quiet" onClick={() => setConfirming(true)}>Delete</button>
              ) : <SafetyButton person={thread.topic} target={{ kind: 'festival_post', id: topicId }} />}
            </header>
            <h2>{thread.topic.title}</h2>
            {thread.topic.body && <p className="festival-body">{thread.topic.body}</p>}
            {error && <Notice>{error}</Notice>}
            <LikeButton kind="festival_post" id={topicId} likes={thread.topic.likes} liked={thread.topic.liked} liked_by={thread.topic.liked_by} mine={thread.topic.mine} />
          </article>
          <CommentThread
            kind="festival_post"
            comments={thread.replies}
            canPost={canPost}
            onPost={(body) => api.post('festival-page/posts/', { kind: 'reply', topic: topicId, body }, { params: { id: pageId } }).then(load)}
            onDelete={(c) => remove(c.id).then(load)}
            placeholder="Reply…"
            emptyText={canPost ? 'No replies yet. Know the answer?' : `No replies yet. Add this ${kind} to reply.`}
          />
        </>
      )}
    </section>
  );
}
