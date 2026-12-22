import { useEffect, useState } from 'react';
import { api } from '../../../api';

export interface BandSetlist {
  /** share: how many of the shows had it, 0 to 1. */
  songs: { name: string; share: number; encore: boolean }[];
  shows: number;
  from: string | null;
  to: string | null;
  url: string;
}

const kept = new Map<string, Promise<BandSetlist | null>>();

/** What a band usually plays; null if that isn't available. Asked once a visit (failures are asked again). */
export function loadBandSetlist(name: string): Promise<BandSetlist | null> {
  const known = kept.get(name);
  if (known) return known;
  const request = api
    .get<{ setlist: BandSetlist | null }>('band/setlist/', { params: { name } })
    .then(({ data }) => {
      if (!data.setlist) kept.delete(name);
      return data.setlist;
    })
    .catch((error) => {
      console.error(error);
      kept.delete(name);
      return null;
    });
  kept.set(name, request);
  return request;
}

/** undefined while loading. */
export function useBandSetlist(name: string) {
  const [setlist, setSetlist] = useState<BandSetlist | null | undefined>(undefined);
  useEffect(() => {
    let cancelled = false;
    setSetlist(undefined);
    loadBandSetlist(name).then((s) => !cancelled && setSetlist(s));
    return () => {
      cancelled = true;
    };
  }, [name]);
  return setlist;
}
