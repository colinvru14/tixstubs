import { useEffect, useRef, useState } from 'react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faPaperPlane } from '@fortawesome/free-solid-svg-icons';
import { Avatar, Person, fullName, timeAgo } from '../People';
import './css/Comments.css';

export interface ThreadComment extends Person {
  id: number;
  body: string;
  created_at: string;
  mine: boolean;
  /** You can delete it: your own, or one on your rating. Defaults to `mine`. */
  can_delete?: boolean;
}

interface CommentThreadProps {
  comments: ThreadComment[];
  /** Posts a comment; rejects with the API error to show. */
  onPost: (body: string) => Promise<unknown>;
  onDelete: (comment: ThreadComment) => Promise<unknown>;
  placeholder: string;
  /** Shown when there are no comments yet; nothing if left out. */
  emptyText?: string;
  /** Show only the newest few, with a "View all" to open the rest. */
  collapseTo?: number;
  /** Focus the box when it appears (after someone taps "Comment"). */
  autoFocus?: boolean;
}

/** A chat-like thread with a box to add to it. Cmd/Ctrl+Enter posts. */
export function CommentThread({ comments, onPost, onDelete, placeholder, emptyText, collapseTo, autoFocus }: CommentThreadProps) {
  const [draft, setDraft] = useState('');
  const [posting, setPosting] = useState(false);
  const [error, setError] = useState('');
  const [expanded, setExpanded] = useState(false);
  const list = useRef<HTMLOListElement>(null);
  const count = comments.length;
  const lastCount = useRef(count);

  // new comments: keep the newest in view
  useEffect(() => {
    if (count > lastCount.current) list.current?.lastElementChild?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    lastCount.current = count;
  }, [count]);

  const hidden = collapseTo !== undefined && !expanded ? Math.max(0, count - collapseTo) : 0;
  const shown = hidden ? comments.slice(hidden) : comments;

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
        emptyText && <p className="comments-empty">{emptyText}</p>
      ) : (
        <ol className="comment-list" ref={list}>
          {hidden > 0 && (
            <li className="comment-more-row">
              <button type="button" className="comment-more" onClick={() => setExpanded(true)}>
                View {hidden === 1 ? '1 earlier comment' : `${hidden} earlier comments`}
              </button>
            </li>
          )}
          {shown.map((c) => (
            <li key={c.id} className={`comment${c.mine ? ' mine' : ''}`}>
              <Avatar person={c} size={32} />
              <div className="comment-bubble">
                <div className="comment-head">
                  <span className="comment-name">{c.mine ? 'You' : fullName(c)}</span>
                  <time dateTime={c.created_at} title={new Date(c.created_at).toLocaleString()}>{timeAgo(c.created_at)}</time>
                  {(c.can_delete ?? c.mine) && (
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
          placeholder={placeholder}
          maxLength={2000}
          rows={2}
          aria-label="Write a comment"
          autoFocus={autoFocus}
        />
        <button type="submit" className="glass glass-primary comment-send" disabled={posting || !draft.trim()} aria-label="Post comment">
          <FontAwesomeIcon icon={faPaperPlane} />
        </button>
      </form>
      {error && <p className="comment-error" role="alert">{error}</p>}
    </div>
  );
}
