import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../../../api';
import { Person } from '../People';
import { ThreadComment } from '../Comments';

/** Whose ratings: your friends' or your own. */
export type FeedWho = 'friends' | 'me';

export interface FeedPost {
  /** The rated concert's id. */
  id: number;
  artist: string;
  shared_with: string;
  date: string;
  location: string;
  cover_img: string;
  rating: number;
  rating_note: string;
  /** When it was rated; null for ratings from before that was kept. */
  rated_at: string | null;
  by: Person & { me: boolean };
  /** You went too (you're on the same stub). */
  you_were_there: boolean;
  /** Your friends who went with them. */
  went_with: Person[];
  comments: ThreadComment[];
}

interface FeedPage {
  posts: FeedPost[];
  next: string | null;
}

/** The first page of each feed, kept for the visit so coming back to the tab shows it at once. */
const firstPages: Partial<Record<FeedWho, FeedPage>> = {};

/** Forgets the feeds (on logout). */
export function clearFeed() {
  delete firstPages.friends;
  delete firstPages.me;
}

/**
 * A feed, newest rating first, a page at a time. Refreshed when the page becomes visible and every
 * minute, but only while just the first page is loaded, so the list never shifts under someone reading
 * further down.
 */
export function useFeed(who: FeedWho) {
  const [feed, setFeed] = useState<FeedPage | null>(firstPages[who] ?? null);
  const [failed, setFailed] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const pages = useRef(1);

  const refresh = useCallback(
    () =>
      api
        .get<FeedPage>('feed/', { params: { who } })
        .then(({ data }) => {
          if (pages.current > 1) return;
          firstPages[who] = data;
          setFeed(data);
          setFailed(false);
        })
        .catch((error) => {
          console.error(error);
          setFailed(true);
        }),
    [who],
  );

  useEffect(() => {
    pages.current = 1;
    refresh();
    const onVisible = () => document.visibilityState === 'visible' && refresh();
    const timer = window.setInterval(onVisible, 60000);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [refresh]);

  const loadMore = useCallback(() => {
    if (!feed?.next || loadingMore) return;
    setLoadingMore(true);
    api
      .get<FeedPage>('feed/', { params: { who, before: feed.next } })
      .then(({ data }) => {
        pages.current += 1;
        setFeed((current) => {
          const seen = new Set(current?.posts.map((p) => p.id));
          return { posts: [...(current?.posts ?? []), ...data.posts.filter((p) => !seen.has(p.id))], next: data.next };
        });
      })
      .catch((error) => console.error(error))
      .finally(() => setLoadingMore(false));
  }, [feed, loadingMore, who]);

  /** Puts a post's fresh comment thread in place (after posting or deleting). */
  const setComments = useCallback(
    (postId: number, comments: ThreadComment[]) => {
      const update = (page: FeedPage): FeedPage => ({
        ...page,
        posts: page.posts.map((p) => (p.id === postId ? { ...p, comments } : p)),
      });
      setFeed((current) => (current ? update(current) : current));
      const cached = firstPages[who];
      if (cached) firstPages[who] = update(cached);
    },
    [who],
  );

  return { feed, failed, loadingMore, loadMore, refresh, setComments };
}
