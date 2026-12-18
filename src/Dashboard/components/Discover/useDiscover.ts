import { useCallback, useEffect, useState } from 'react';
import { api } from '../../../api';

export interface DiscoverShow {
  id: string;
  artist: string;
  /** Other acts on the bill, "A & B". */
  with: string;
  /** The event's own name when it says more than the artist's ("Arkells: The Rally Tour"), else ''. */
  title: string;
  /** YYYY-MM-DD, local to the venue */
  date: string;
  /** HH:MM, or '' */
  time: string;
  venue: string;
  /** "Toronto, ON" */
  city: string;
  image: string;
  /** The Ticketmaster page to buy tickets, or ''. */
  url: string;
  price: { min: number; currency: string } | null;
  status: string;
  /** Other nights of the same artist nearby. */
  more_dates: number;
  /** Why it's suggested: "You gave them 4.5★ · Top 10 on your Spotify". */
  reason: string;
}

export interface DiscoverArea {
  label: string;
  lat: number;
  lng: number;
  radius_km: number;
}

export interface SpotifyArtist {
  name: string;
  image: string;
  url: string;
  top_rank: number | null;
  follows: boolean;
}

export interface SpotifyStatus {
  /** This server has a Spotify app set up. */
  available: boolean;
  connected: boolean;
  name: string | null;
  synced_at: string | null;
  /** Spotify stopped accepting our access: connect again. */
  broken: boolean;
  artists: SpotifyArtist[];
}

export interface DiscoverPage {
  /** The server has a Ticketmaster key. */
  ready: boolean;
  area: DiscoverArea | null;
  spotify: SpotifyStatus;
  taste: {
    artists: { name: string; seen: number; rating: number | null; spotify: boolean }[];
    sounds: string[];
  };
  sections: { favorites: DiscoverShow[]; sound: DiscoverShow[] };
  built_at: string | null;
}

// the last page, so coming back to the tab shows it straight away (then checks for a newer one)
let kept: DiscoverPage | null = null;

export function clearDiscover() {
  kept = null;
}

/** The Discover page. refresh(true) asks the server to look again rather than use what it kept. */
export function useDiscover() {
  const [page, setPageState] = useState<DiscoverPage | null>(kept);
  const [failed, setFailed] = useState(false);
  const [loading, setLoading] = useState(false);

  const setPage = useCallback((update: (p: DiscoverPage) => DiscoverPage) => {
    setPageState((current) => {
      if (!current) return current;
      kept = update(current);
      return kept;
    });
  }, []);

  const load = useCallback((fresh = false) => {
    setLoading(true);
    setFailed(false);
    return api
      .get<DiscoverPage>('discover/', { params: fresh ? { refresh: 1 } : undefined })
      .then(({ data }) => {
        kept = data;
        setPageState(data);
      })
      .catch(() => setFailed(true))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  return { page, failed, loading, reload: load, setPage };
}
