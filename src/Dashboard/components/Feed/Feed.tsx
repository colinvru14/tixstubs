import { useEffect, useRef, useState } from 'react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faChevronRight, faComment, faRotateRight, faStar, faTicket, faUserGroup, faUserPlus } from '@fortawesome/free-solid-svg-icons';
import { NavItem } from '../../../CrowdNote';
import { Avatar, fullName, namesList, timeAgo } from '../People';
import { Stars, ratingWords } from '../StarRating';
import { CoverImage } from '../EventTile/CoverImage';
import { FeedPost, FeedWho, useFeed } from './useFeed';
import './css/Feed.css';

interface FeedProps {
  /** How many friends you have, once known: none means the feed can only be empty. */
  friendCount: number | null;
  onGoTo: (nav: NavItem) => void;
  /** Opens a post's page; compose puts the cursor in the comment box. */
  onOpenPost: (postId: number, compose: boolean) => void;
}

const SWITCH: { id: FeedWho; label: string }[] = [
  { id: 'friends', label: 'Friends' },
  { id: 'me', label: 'You' },
];

/** Ratings from your friends (or yours). Each one's conversation is on its own page (PostPage). */
export function Feed({ friendCount, onGoTo, onOpenPost }: FeedProps) {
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
      <FeedList key={who} who={who} friendCount={friendCount} onGoTo={onGoTo} onOpenPost={onOpenPost} />
    </div>
  );
}

function FeedList({ who, friendCount, onGoTo, onOpenPost }: FeedProps & { who: FeedWho }) {
  const { feed, failed, loadingMore, loadMore, refresh } = useFeed(who);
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
            <PostCard post={post} onOpen={(compose) => onOpenPost(post.id, compose)} />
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

export function commentCount(count: number) {
  return count === 0 ? 'No comments yet' : `${count} comment${count === 1 ? '' : 's'}`;
}

interface PostCardProps {
  post: FeedPost;
  /** In the feed: opens the post's own page (from the photo or the comments button). */
  onOpen?: (compose: boolean) => void;
  children?: React.ReactNode;
}

/** A rating: who, the show, the stars and the note. In the feed, a comments button leads to its page. */
export function PostCard({ post, onOpen, children }: PostCardProps) {
  const name = post.by.me ? 'You' : fullName(post.by);
  const count = post.comment_count;

  return (
    <article className="post" aria-label={`${name} rated ${post.artist} ${post.rating} out of 5`}>
      <header className="post-head">
        <Avatar person={post.by} size={40} />
        <p className="post-who">
          <strong>{name}</strong> rated a show
          {post.rated_at && (
            <time dateTime={post.rated_at} title={new Date(post.rated_at).toLocaleString()}>{timeAgo(post.rated_at)}</time>
          )}
        </p>
      </header>

      <div
        className={`post-show${post.cover_img ? '' : ' no-cover'}${onOpen ? ' opens' : ''}`}
        onClick={onOpen ? () => onOpen(false) : undefined}
      >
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

      {onOpen && (
        <div className="post-actions">
          <button type="button" className="post-comment-button" onClick={() => onOpen(count === 0)}>
            <FontAwesomeIcon icon={faComment} />
            {count === 0 ? 'Comment' : commentCount(count)}
            <FontAwesomeIcon icon={faChevronRight} className="post-comment-go" />
          </button>
        </div>
      )}
      {children}
    </article>
  );
}
