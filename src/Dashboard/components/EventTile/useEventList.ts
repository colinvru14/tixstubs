import { useCallback, useEffect, useState } from 'react';
import { api } from '../../../api';
import { useUser } from '../../../auth';
import { preloadCovers } from './coverCache';
import { lists } from './listCache';

/**
 * Loads a list and every tile photo in it before showing it: `items` is null until then (show a
 * skeleton). Coming back to a list this visit shows it straight away (listCache) and refreshes it
 * quietly. `error` is set if the list couldn't be loaded.
 */
export function useEventList<T>(endpoint: string, coverOf: (item: T) => string | undefined) {
  const { username } = useUser();
  const key = `${username}|${endpoint}`;
  const [items, setItemsState] = useState<T[] | null>(() => (lists.get(key) as T[] | undefined) ?? null);
  const [error, setError] = useState(false);
  const [tries, setTries] = useState(0);

  useEffect(() => {
    let cancelled = false;
    api
      .get<T[]>(endpoint)
      .then(async ({ data }) => {
        await preloadCovers(data.map(coverOf));
        if (cancelled) return;
        lists.set(key, data);
        setItemsState(data);
        setError(false);
      })
      .catch((e) => {
        console.error(e);
        if (!cancelled && !lists.has(key)) setError(true);
      });
    return () => {
      cancelled = true;
    };
    // coverOf is a fixed accessor
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, endpoint, tries]);

  /** Try again after it failed. */
  const reload = useCallback(() => {
    setError(false);
    setTries((n) => n + 1);
  }, []);

  /** Change the list here (e.g. a new rating) and in the cache. */
  const setItems = useCallback(
    (update: (items: T[]) => T[]) =>
      setItemsState((current) => {
        const next = update(current ?? []);
        lists.set(key, next);
        return next;
      }),
    [key],
  );

  return { items, setItems, error, reload };
}
