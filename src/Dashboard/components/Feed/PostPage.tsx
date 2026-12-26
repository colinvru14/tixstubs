import { useCallback, useEffect, useState } from 'react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faArrowLeft, faCommentSlash } from '@fortawesome/free-solid-svg-icons';
import { api } from '../../../api';
import { CommentThread, ThreadComment } from '../Comments';
import { SetlistSection } from '../EventDetails';
import { PostCard, commentCount } from './Feed';
import { FeedPost, notePost } from './useFeed';

/** Wide enough for the setlist to sit beside the post rather than inside it. */
const SIDE_BY_SIDE = '(min-width: 1100px)';

function useWide() {
  const [wide, setWide] = useState(() => window.matchMedia(SIDE_BY_SIDE).matches);
  useEffect(() => {
    const query = window.matchMedia(SIDE_BY_SIDE);
    const change = () => setWide(query.matches);
    query.addEventListener('change', change);
    return () => query.removeEventListener('change', change);
  }, []);
  return wide;
}

interface PostData {
  post: FeedPost;
  comments: ThreadComment[];
}

interface PostPageProps {
  postId: number;
  /** Put the cursor in the comment box straight away. */
  compose: boolean;
  onBack: () => void;
  /** What Back goes back to. */
  backLabel: string;
}

/**
 * One rating and, if it's yours or a friend's, the whole conversation about it. Refreshed every 20 seconds while the page is
 * visible, so a back-and-forth keeps up.
 */
export function PostPage({ postId, compose, onBack, backLabel }: PostPageProps) {
  const [data, setData] = useState<PostData | null>(null);
  const [missing, setMissing] = useState(false);
  const wide = useWide();

  const load = useCallback(
    () =>
      api
        .get<PostData>('feed/', { params: { id: postId } })
        .then(({ data }) => {
          setData(data);
          notePost(postId, { comment_count: data.comments.length, likes: data.post.likes, liked: data.post.liked, liked_by: data.post.liked_by });
        })
        .catch((error) => {
          if (error.response?.status === 404) setMissing(true);
          else console.error(error);
        }),
    [postId],
  );

  useEffect(() => {
    window.scrollTo(0, 0);
    load();
    const onVisible = () => document.visibilityState === 'visible' && load();
    const timer = window.setInterval(onVisible, 20000);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [load]);

  const setComments = (comments: ThreadComment[]) => {
    setData((current) => (current ? { post: { ...current.post, comment_count: comments.length }, comments } : current));
    notePost(postId, { comment_count: comments.length });
  };
  const thread = (request: Promise<{ data: { comments: ThreadComment[] } }>) =>
    request.then(({ data }) => setComments(data.comments));

  return (
    <div className={`post-page${wide ? ' wide' : ''}`}>
      <button className="back-link glass post-back" onClick={onBack}>
        <FontAwesomeIcon icon={faArrowLeft} /> {backLabel}
      </button>

      {missing ? (
        <div className="empty-state feed-empty">
          <span className="feed-empty-icon" aria-hidden="true"><FontAwesomeIcon icon={faCommentSlash} /></span>
          <strong>This post isn’t here any more</strong>
          The rating may have been cleared, or the show deleted.
        </div>
      ) : !data ? (
        <div className="post-layout">
          <div className="post skeleton" aria-busy="true" aria-label="Loading" />
          {wide && <div className="post-side post skeleton" />}
        </div>
      ) : (
        <div className="post-layout">
          <PostCard post={data.post}>
            {!wide && (
              <div className="post-setlist">
                <SetlistSection artist={data.post.artist} date={data.post.date} favourite={data.post.favourite_song} preview={8} />
              </div>
            )}
            {data.post.can_comment ? (
            <section className="post-conversation" aria-labelledby="post-comments-title">
              <h2 id="post-comments-title">{commentCount(data.comments.length)}</h2>
              <CommentThread
                kind="comment"
                comments={data.comments}
                autoFocus={compose}
                onPost={(body) => thread(api.post('rating-comments/', { body }, { params: { id: postId } }))}
                onDelete={(c) => thread(api.delete('rating-comments/', { params: { id: c.id } }))}
                placeholder={data.post.by.me ? 'Reply to your friends…' : `Say something to ${data.post.by.fname || 'them'}…`}
                emptyText={data.post.by.me ? 'When friends comment on your rating, it shows up here.' : 'Start the conversation.'}
              />
            </section>
            ) : (
              <div className="post-conversation">
                <p className="post-friends-only">Comments are between friends, so you can’t see or add any here.</p>
              </div>
            )}
          </PostCard>
          {wide && (
            <aside className="post-side" aria-label="Setlist">
              <SetlistSection artist={data.post.artist} date={data.post.date} favourite={data.post.favourite_song} />
            </aside>
          )}
        </div>
      )}
    </div>
  );
}
