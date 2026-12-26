import { useCallback, useEffect, useState } from 'react';
import { api } from '../../../api';
import { Person } from '../People';

export interface Invite {
  id: number;
  from: Person;
  created_at: string;
  concert: { artist: string; shared_with: string; date: string; location: string; cover_img: string };
  /** For a festival (concert then has its name as the artist): its last day, and the artists the person who added you saw. */
  festival?: { end_date: string; saw: { id: number; artist: string; date: string }[] };
  /** Everyone on the stub now. */
  members: Person[];
  /** You already have this show: accepting links your copy instead of adding another. */
  have_it: boolean;
  /** Yours is set to "Only me", and accepting makes it friends only. */
  opens_yours?: boolean;
}

/**
 * Your pending invites, checked when the app opens, every minute while it's visible, and when you
 * come back to the tab, so the count in the top bar stays current.
 */
export function useInvites() {
  const [invites, setInvites] = useState<Invite[] | null>(null);

  const reload = useCallback(
    () =>
      api
        .get<Invite[]>('invites/')
        .then(({ data }) => setInvites(data))
        .catch((error) => console.error(error)),
    [],
  );

  useEffect(() => {
    reload();
    const visible = () => document.visibilityState === 'visible' && reload();
    const timer = window.setInterval(visible, 60000);
    document.addEventListener('visibilitychange', visible);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', visible);
    };
  }, [reload]);

  return { invites, setInvites, reload };
}
