import { useEffect, useRef, useState } from 'react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faChevronRight, faComment, faHeart, faMagnifyingGlass, faRotateRight, faStar, faTicket, faUserGroup, faUserPlus } from '@fortawesome/free-solid-svg-icons';
import { NavItem } from '../../../CrowdNote';
import { useStickyBubble } from '../../../CrowdNote/useStickyBubble';
import { Avatar, fullName, namesList, timeAgo } from '../People';
import { LikeButton } from '../Likes';
import { PersonLink } from '../Profile/PersonLink';
import { Stars, ratingWords } from '../StarRating';
import { SafetyButton } from '../Safety';
import { VisibilityMark } from '../Visibility';
import { CoverImage } from '../EventTile/CoverImage';
import { useOpenBand } from '../Band/openBand';
import { FeedPost, FeedWho, notePost, useFeed } from './useFeed';
import './css/Feed.css';

interface FeedProps {
  /** How many friends you have, once known: none means the feed can only be empty. */
  friendCount: number | null;
  onGoTo: (nav: NavItem) => void;
  /** Opens a post's page; compose puts the cursor in the comment box. */
  onOpenPost: (postId: number, compose: boolean) => void;
  onFindBand: () => void;
}

const SWITCH: { id: FeedWho; label: string }[] = [
  { id: 'friends', label: 'Friends' },
  { id: 'everyone', label: 'Everyone' },
  { id: 'me', label: 'You' },
];

/** Ratings from your friends, from everyone (of bands you've seen), or yours. Each one's conversation is on its own page (PostPage). */
export function Feed(props: FeedProps) {
  const [who, setWho] = useState<FeedWho>('friends');
  const trackRef = useRef<HTMLDivElement>(null);
  const bubbleRef = useRef<HTMLSpanElement>(null);
  useStickyBubble(trackRef, bubbleRef, who);

  return (
    <div className="feed">
      <div className="feed-switch glass-track" role="tablist" aria-label="Whose ratings" ref={trackRef}>
        <span className="tab-bubble" ref={bubbleRef} aria-hidden="true" />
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
      <FeedList key={who} who={who} {...props} />
    </div>
  );
}

function FeedList({ who, friendCount, onGoTo, onOpenPost, onFindBand }: FeedProps & { who: FeedWho }) {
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
    if (who === 'everyone') {
      return (
        <Empty icon={faStar} title="Nothing here yet">
          When anyone on CrowdNote rates a band you’ve seen, it shows up here. Meanwhile, look up any band.
          <button className="glass feed-empty-action" onClick={onFindBand}>
            <FontAwesomeIcon icon={faMagnifyingGlass} /> Find a band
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
        Open a show from Home and give it some stars. They show up here and on the band’s page.
        <button className="glass feed-empty-action" onClick={() => onGoTo('home')}>
          <FontAwesomeIcon icon={faTicket} /> Go to your shows
        </button>
      </Empty>
    );
  }

  return (
    <>
      {who === 'me' && (
        <p className="feed-hint">Everyone on CrowdNote can see the shows you rate, with your note, unless you’ve marked them for friends or only you. Only your friends can comment.</p>
      )}
      {who === 'everyone' && <p className="feed-hint">What people thought of the bands you’ve seen.</p>}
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
  /** On a band's own page: without the photo and the band's name. */
  compact?: boolean;
  children?: React.ReactNode;
}

/** A rating: who, the show, the stars and the note. In the feed, a comments button leads to its page. */
export function PostCard({ post, onOpen, compact, children }: PostCardProps) {
  const name = post.by.me ? 'You' : fullName(post.by);
  const count = post.comment_count;
  const openBand = useOpenBand();

  return (
    <article className={`post${compact ? ' compact' : ''}`} aria-label={`${name} rated ${post.artist} ${post.rating} out of 5`}>
      <header className="post-head">
        <PersonLink person={post.by} quiet><Avatar person={post.by} size={40} /></PersonLink>
        <p className="post-who">
          <strong><PersonLink person={post.by}>{name}</PersonLink></strong> rated a show
          {post.rated_at && (
            <time dateTime={post.rated_at} title={new Date(post.rated_at).toLocaleString()}>{timeAgo(post.rated_at)}</time>
          )}
          <VisibilityMark value={post.visibility} words />
        </p>
        {!post.by.me && <SafetyButton person={post.by} target={{ kind: 'rating', id: post.id }} />}
      </header>
      {post.held && <p className="post-held">People reported this, so only you can see it while we take a look.</p>}

      {compact ? (
        <p className="post-show-line">
          {showDate(post.date)}
          {post.location && <> · {post.location}</>}
          {post.you_were_there && <> · You were there too</>}
        </p>
      ) : (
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
          <h3 className="post-artist">
            {openBand ? (
              <button
                type="button"
                className="post-artist-link"
                title={`${post.artist}: reviews and average setlist`}
                onClick={(e) => {
                  e.stopPropagation(); // the photo around it opens the post
                  openBand(post.artist);
                }}
              >
                {post.artist}
              </button>
            ) : (
              post.artist
            )}
          </h3>
          {post.shared_with && <p className="post-bill">with {post.shared_with}</p>}
          <p className="post-meta">
            {showDate(post.date)}
            {post.location && <> · {post.location}</>}
          </p>
        </div>
      </div>
      )}

      <div className="post-rating">
        <Stars value={post.rating} className="post-stars" />
        <span className="post-score">{post.rating}</span>
        <span className="post-words">{ratingWords(post.rating)}</span>
      </div>
      {post.rating_note && <blockquote className="post-note">{post.rating_note}</blockquote>}
      {post.favourite_song && (
        <p className="post-song" title="Favourite song"><FontAwesomeIcon icon={faHeart} /> {post.favourite_song}</p>
      )}

      {(!post.by.me || post.likes > 0 || onOpen) && (
        <div className="post-actions">
          <LikeButton kind="rating" id={post.id} likes={post.likes} liked={post.liked} liked_by={post.liked_by} mine={post.by.me} onChange={(now) => notePost(post.id, now)} />
          {onOpen && post.can_comment && (
            <button type="button" className="post-comment-button" onClick={() => onOpen(count === 0)}>
              <FontAwesomeIcon icon={faComment} />
              {count === 0 ? 'Comment' : commentCount(count)}
              <FontAwesomeIcon icon={faChevronRight} className="post-comment-go" />
            </button>
          )}
        </div>
      )}
      {children}
    </article>
  );
}
