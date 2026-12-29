import { useEffect, useRef, useState } from 'react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faCommentDots, faPaperPlane } from '@fortawesome/free-solid-svg-icons';
import { Notice, SheetEmpty } from '../../../CrowdNote/Message';
import { Avatar, Person, fullName, timeAgo } from '../People';
import { LikeButton } from '../Likes';
import { PersonLink } from '../Profile/PersonLink';
import { SafetyButton } from '../Safety';
import './css/Comments.css';

export interface ThreadComment extends Person {
  id: number;
  body: string;
  created_at: string;
  mine: boolean;
  likes: number;
  /** You like it. */
  liked: boolean;
  /** A couple of your friends who do. */
  liked_by: Person[];
  /** You can delete it: your own, or one on your rating. Defaults to `mine`. */
  can_delete?: boolean;
}

interface CommentThreadProps {
  /** Which comments these are, for reporting one. */
  kind: 'comment' | 'stub_comment' | 'festival_post';
  comments: ThreadComment[];
  /** Posts a comment; rejects with the API error to show. */
  onPost: (body: string) => Promise<unknown>;
  onDelete: (comment: ThreadComment) => Promise<unknown>;
  placeholder: string;
  /** Shown when there are no comments yet; nothing if left out. */
  emptyText?: string;
  /** Focus the box when it appears (after someone taps "Comment"). */
  autoFocus?: boolean;
  /** False: you can read it, but there's no box to add to it. */
  canPost?: boolean;
}

/** A chat-like thread with a box to add to it. Cmd/Ctrl+Enter posts. */
export function CommentThread({ kind, comments, onPost, onDelete, placeholder, emptyText, autoFocus, canPost = true }: CommentThreadProps) {
  const [draft, setDraft] = useState('');
  const [posting, setPosting] = useState(false);
  const [error, setError] = useState('');
  const list = useRef<HTMLOListElement>(null);
  const count = comments.length;
  const lastCount = useRef(count);

  // new comments: keep the newest in view
  useEffect(() => {
    if (count > lastCount.current) list.current?.lastElementChild?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    lastCount.current = count;
  }, [count]);

  const post = () => {
    const body = draft.trim();
    if (!body || posting) return;
    setPosting(true);
    setError('');
    onPost(body)
      .then(() => setDraft(''))
      .catch((e) => setError(e?.response?.data?.message ?? 'Couldn’t post that. Try again.'))
      .finally(() => setPosting(false));
  };

  const remove = (comment: ThreadComment) => {
    setError('');
    onDelete(comment).catch((e) => setError(e?.response?.data?.message ?? 'Couldn’t delete that. Try again.'));
  };

  return (
    <div className="comments">
      {count === 0 ? (
        emptyText && <div className="comments-empty"><SheetEmpty icon={<FontAwesomeIcon icon={faCommentDots} />}>{emptyText}</SheetEmpty></div>
      ) : (
        <ol className="comment-list" ref={list}>
          {comments.map((c) => (
            <li key={c.id} className={`comment${c.mine ? ' mine' : ''}`}>
              <PersonLink person={c} quiet><Avatar person={c} size={32} /></PersonLink>
              <div className="comment-bubble">
                <div className="comment-head">
                  <span className="comment-name"><PersonLink person={c}>{c.mine ? 'You' : fullName(c)}</PersonLink></span>
                  <time dateTime={c.created_at} title={new Date(c.created_at).toLocaleString()}>{timeAgo(c.created_at)}</time>
                  {(c.can_delete ?? c.mine) && (
                    <button type="button" className="comment-delete" onClick={() => remove(c)}>Delete</button>
                  )}
                  {!c.mine && <SafetyButton person={c} target={{ kind, id: c.id }} />}
                </div>
                <p className="comment-body">{c.body}</p>
                <LikeButton kind={kind} id={c.id} likes={c.likes} liked={c.liked} liked_by={c.liked_by} mine={c.mine} small />
              </div>
            </li>
          ))}
        </ol>
      )}
      {canPost && <form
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
          placeholder={placeholder}
          maxLength={2000}
          rows={2}
          aria-label="Write a comment"
          autoFocus={autoFocus}
        />
        <button type="submit" className="glass glass-primary comment-send" disabled={posting || !draft.trim()} aria-label="Post comment">
          <FontAwesomeIcon icon={faPaperPlane} />
        </button>
      </form>}
      {error && <Notice className="comment-error">{error}</Notice>}
    </div>
  );
}
