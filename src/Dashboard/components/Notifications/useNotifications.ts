import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../../../api';
import { Person } from '../People';

/** What tapping one opens. */
export type NotificationTarget = { post: number } | { concert: number; date: string } | { festival: number } | { person: string } | { festival_page: number; topic: number | null } | { friends: true };

export interface Notification {
  key: string;
  kind: 'like_rating' | 'like_comment' | 'comment' | 'reply' | 'stub_comment' | 'media' | 'friends' | 'request' | 'invite' | 'joined' | 'festival_reply' | 'like_post';
  at: string;
  /** Since you last opened the bell. */
  new: boolean;
  /** One or two of who did it. Empty if none of them are your friends. */
  people: Person[];
  /** How many more did. */
  others: number;
  /** The artist or festival. */
  title: string;
  /** What a comment says. */
  text: string;
  /** How many photos and videos. */
  count: number;
  media?: 'photo' | 'video' | 'both';
  /** Whose rating a reply is on; empty if it's their own. */
  owner?: string;
  open: NotificationTarget;
}

interface Bell {
  new: number;
  items: Notification[];
}

/** What's in the bell, checked every minute while the page is visible, and on coming back to it. */
export function useNotifications() {
  const [bell, setBell] = useState<Bell | null>(null);
  const [failed, setFailed] = useState(false);
  const latest = useRef(bell);
  latest.current = bell;
  const asked = useRef(0);

  const load = useCallback(() => {
    const mine = ++asked.current;
    return api
      .get<Bell>('notifications/')
      .then(({ data }) => {
        if (mine !== asked.current) return; // asked again since, or they've been marked as seen
        setBell(data);
        setFailed(false);
      })
      .catch((error) => {
        console.error(error);
        setFailed(true);
      });
  }, []);

  useEffect(() => {
    load();
    const visible = () => document.visibilityState === 'visible' && load();
    const timer = window.setInterval(visible, 60000);
    document.addEventListener('visibilitychange', visible);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', visible);
    };
  }, [load]);

  /** They've been looked at: clears the count, here and on their other devices. */
  const markSeen = useCallback(() => {
    const now = latest.current;
    if (!now?.new) return;
    asked.current += 1;
    setBell({ new: 0, items: now.items.map((item) => ({ ...item, new: false })) });
    api.post('notifications/', { at: now.items[0].at }).catch((error) => console.error(error));
  }, []);

  return { bell, failed, load, markSeen };
}
