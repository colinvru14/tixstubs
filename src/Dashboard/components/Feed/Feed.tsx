import { useEffect, useRef, useState } from 'react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faComment, faRotateRight, faStar, faTicket, faUserGroup, faUserPlus } from '@fortawesome/free-solid-svg-icons';
import { api } from '../../../api';
import { NavItem } from '../../../CrowdNote';
import { Avatar, fullName, namesList, timeAgo } from '../People';
import { Stars, ratingWords } from '../StarRating';
import { CommentThread, ThreadComment } from '../Comments';
import { CoverImage } from '../EventTile/CoverImage';
import { FeedPost, FeedWho, useFeed } from './useFeed';
import './css/Feed.css';

interface FeedProps {
  /** How many friends you have, once known: none means the feed can only be empty. */
  friendCount: number | null;
  onGoTo: (nav: NavItem) => void;
}

const SWITCH: { id: FeedWho; label: string }[] = [
  { id: 'friends', label: 'Friends' },
  { id: 'me', label: 'You' },
];

/** Ratings from your friends (or yours), each with a thread where friends can talk about it. */
export function Feed({ friendCount, onGoTo }: FeedProps) {
  const [who, setWho] = useState<FeedWho>('friends');

  return (
    <div className="feed">
      <div className="feed-switch glass-track" role="tablist" aria-label="Whose ratings">
        {SWITCH.map((s) => (
          <button
            key={s.id}
            role="tab"
            aria-selected={who === s.id}
            className={`feed-switch-button${who === s.id ? ' active' : ''}`}
            onClick={() => setWho(s.id)}
          >
            {s.label}
          </button>
        ))}
      </div>
      <FeedList key={who} who={who} friendCount={friendCount} onGoTo={onGoTo} />
    </div>
  );
}

function FeedList({ who, friendCount, onGoTo }: FeedProps & { who: FeedWho }) {
  const { feed, failed, loadingMore, loadMore, refresh, setComments } = useFeed(who);
  const more = useRef<HTMLDivElement>(null);

  // load the next page as the end of the list comes near
  useEffect(() => {
    const el = more.current;
    if (!el || !feed?.next) return;
    const watcher = new IntersectionObserver((entries) => entries[0].isIntersecting && loadMore(), { rootMargin: '600px 0px' });
    watcher.observe(el);
    return () => watcher.disconnect();
  }, [feed?.next, loadMore]);

  if (!feed) {
    return failed ? (
      <div className="empty-state feed-empty">
        <strong>Couldn’t load the feed</strong>
        Check your connection and try again.
        <button className="glass feed-empty-action" onClick={refresh}>
          <FontAwesomeIcon icon={faRotateRight} /> Try again
        </button>
      </div>
    ) : (
      <ol className="feed-list" aria-busy="true" aria-label="Loading">
        {[0, 1, 2].map((i) => <li key={i} className="post skeleton" />)}
      </ol>
    );
  }

  if (feed.posts.length === 0) {
    if (who === 'friends' && friendCount === 0) {
      return (
        <Empty icon={faUserGroup} title="Your feed is waiting for friends">
          Add friends, and every show they rate shows up here for you to talk about.
          <button className="glass glass-primary feed-empty-action" onClick={() => onGoTo('friends')}>
            <FontAwesomeIcon icon={faUserPlus} /> Find friends
          </button>
        </Empty>
      );
    }
    return who === 'friends' ? (
      <Empty icon={faStar} title="No ratings yet">
        When your friends rate a show, it shows up here.
      </Empty>
    ) : (
      <Empty icon={faStar} title="You haven’t rated a show yet">
        Open a show from Home and give it some stars. Your friends will see it here.
        <button className="glass feed-empty-action" onClick={() => onGoTo('home')}>
          <FontAwesomeIcon icon={faTicket} /> Go to your shows
        </button>
      </Empty>
    );
  }

  return (
    <>
      {who === 'me' && (
        <p className="feed-hint">Your friends see the shows you rate, with your note, and can comment on them.</p>
      )}
      <ol className="feed-list">
        {feed.posts.map((post) => (
          <li key={post.id}>
            <Post post={post} onComments={setComments} />
          </li>
        ))}
      </ol>
      {feed.next && (
        <div className="feed-more" ref={more}>
          <button className="glass feed-more-button" onClick={loadMore} disabled={loadingMore}>
            {loadingMore ? 'Loading…' : 'Show more'}
          </button>
        </div>
      )}
    </>
  );
}

function Empty({ icon, title, children }: { icon: typeof faStar; title: string; children: React.ReactNode }) {
  return (
    <div className="empty-state feed-empty">
      <span className="feed-empty-icon" aria-hidden="true"><FontAwesomeIcon icon={icon} /></span>
      <strong>{title}</strong>
      {children}
    </div>
  );
}

function showDate(iso: string) {
  return new Date(iso + 'T00:00:00Z').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
}

function Post({ post, onComments }: { post: FeedPost; onComments: (id: number, comments: ThreadComment[]) => void }) {
  const [open, setOpen] = useState(false);
  const card = useRef<HTMLElement>(null);
  const count = post.comments.length;
  const name = post.by.me ? 'You' : fullName(post.by);

  const thread = (request: Promise<{ data: { comments: ThreadComment[] } }>) =>
    request.then(({ data }) => onComments(post.id, data.comments));

  const startComment = () => {
    setOpen(true);
    // already showing: jump to the box
    card.current?.querySelector('textarea')?.focus();
  };

  return (
    <article className="post" ref={card} aria-label={`${name} rated ${post.artist} ${post.rating} out of 5`}>
      <header className="post-head">
        <Avatar person={post.by} size={40} />
        <p className="post-who">
          <strong>{name}</strong> rated a show
          {post.rated_at && (
            <time dateTime={post.rated_at} title={new Date(post.rated_at).toLocaleString()}>{timeAgo(post.rated_at)}</time>
          )}
        </p>
      </header>

      <div className={`post-show${post.cover_img ? '' : ' no-cover'}`}>
        <CoverImage src={post.cover_img} size="tile" className="post-cover" />
        <div className="post-show-text">
          {(post.you_were_there || post.went_with.length > 0) && (
            <p className="post-tags">
              {post.you_were_there && <span className="post-tag you">You were there too</span>}
              {post.went_with.length > 0 && <span className="post-tag">with {namesList(post.went_with)}</span>}
            </p>
          )}
          <h3 className="post-artist">{post.artist}</h3>
          {post.shared_with && <p className="post-bill">with {post.shared_with}</p>}
          <p className="post-meta">
            {showDate(post.date)}
            {post.location && <> · {post.location}</>}
          </p>
        </div>
      </div>

      <div className="post-rating">
        <Stars value={post.rating} className="post-stars" />
        <span className="post-score">{post.rating}</span>
        <span className="post-words">{ratingWords(post.rating)}</span>
      </div>
      {post.rating_note && <blockquote className="post-note">{post.rating_note}</blockquote>}

      <div className="post-actions">
        <button type="button" className="post-comment-button" onClick={startComment} aria-expanded={open || count > 0}>
          <FontAwesomeIcon icon={faComment} />
          {count === 0 ? 'Comment' : `${count} comment${count === 1 ? '' : 's'}`}
        </button>
      </div>

      {(open || count > 0) && (
        <div className="post-thread">
          <CommentThread
            comments={post.comments}
            collapseTo={2}
            autoFocus={open && count === 0}
            onPost={(body) => thread(api.post('rating-comments/', { body }, { params: { id: post.id } }))}
            onDelete={(c) => thread(api.delete('rating-comments/', { params: { id: c.id } }))}
            placeholder={post.by.me ? 'Reply to your friends…' : `Say something to ${post.by.fname || 'them'}…`}
          />
        </div>
      )}
    </article>
  );
}
