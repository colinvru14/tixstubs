import { api } from '../../../api';

export interface Song {
  name: string;
  info: string;
}

export interface Setlist {
  songs: Song[];
  /** Its page on setlist.fm. */
  url: string | null;
}

const kept = new Map<string, Promise<Setlist>>();

/** One show's setlist from setlist.fm, empty if there isn't one. Kept for the visit once there's something in it. */
export function loadSetlist(artist: string, date: string): Promise<Setlist> {
  const key = `${date} ${artist}`;
  const known = kept.get(key);
  if (known) return known;
  const request = api
    .get<Setlist>('setlist/', { params: { artist, date } })
    .then(({ data }) => {
      if (!data.songs?.length) kept.delete(key);
      return { songs: data.songs ?? [], url: data.url ?? null };
    })
    .catch((error) => {
      console.error(error);
      kept.delete(key);
      return { songs: [], url: null };
    });
  kept.set(key, request);
  return request;
}
