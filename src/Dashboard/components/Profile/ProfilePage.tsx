import { useCallback, useEffect, useState } from 'react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faArrowLeft, faCircleExclamation, faLock, faMagnifyingGlass, faRotateRight, faStar, faTicket, faXmark } from '@fortawesome/free-solid-svg-icons';
import { EmptyState, SheetEmpty } from '../../../CrowdNote/Message';
import { api } from '../../../api';
import { useOpenBand } from '../Band/openBand';
import { SheetSection } from '../EventDetails/EventSheet';
import { useOpenEvent } from '../EventDetails/openEvent';
import { EventTile, TileGrid, TileGridSkeleton } from '../EventTile';
import { CoverImage } from '../EventTile/CoverImage';
import { FeedPost } from '../Feed/useFeed';
import { Avatar, Person, fullName } from '../People';
import { ProfileStack, clearStacks } from './ProfileStack';
import { RatingAlerts } from './RatingAlerts';
import { SafetyButton } from '../Safety';
import { Stars } from '../StarRating';
import './css/Profile.css';

/** A show on a profile: like a post in the feed, but it may not be rated. */
export type ProfileShow = Omit<FeedPost, 'rating'> & { rating: number | null; stack?: ShowStack | null };

/** What a show stands for if there are more from the same festival. */
export interface ShowStack {
  festival_id: number;
  name: string;
  count: number;
  /** The two best rated artists. */
  names: string[];
  /** The first and last day they saw someone. */
  start: string;
  end: string;
  location: string;
  cover_img: string;
}

interface Profile {
  person: Person & { me: boolean; since: string | null; alerts: boolean };
  stats: { shows: number; rated: number; artists: number; venues: number; this_year: number; average: number | null; spread: number[] };
  top_artists: { name: string; image: string; count: number; average: number | null }[];
  /** Past shows you're both on the stub of, latest first. The ids are yours. */
  together: { id: number; artist: string; date: string; location: string; cover_img: string }[];
  together_count: number;
  posts: ProfileShow[];
  next: string | null;
}

/** Profiles looked at this visit, so coming back from a post shows the page at once. */
const kept = new Map<string, Profile>();
/** The festival opened on each. */
const opened = new Map<string, number>();
export const clearProfiles = () => {
  kept.clear();
  opened.clear();
  clearStacks();
};

/** Their shows with the artist you searched for. */
interface Found {
  q: string;
  found: { count: number; rated: number; average: number | null };
  posts: ProfileShow[];
  next: string | null;
  failed?: boolean;
}

interface Props {
  username: string;
  onBack: () => void;
  onOpenPost: (postId: number, compose: boolean) => void;
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;
const showDate = (iso: string) =>
  new Date(iso + 'T00:00:00Z').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });

/** A friend (or you): their numbers, the artists they see most, the shows you went to together, and the shows they've been to. */
export function ProfilePage({ username, onBack, onOpenPost }: Props) {
  const [data, setData] = useState<Profile | null>(kept.get(username) ?? null);
  const [failed, setFailed] = useState<'' | 'closed' | 'error'>('');
  const [loadingMore, setLoadingMore] = useState(false);
  const [search, setSearch] = useState('');
  const [found, setFound] = useState<Found | null>(null);
  const [openStack, setOpenStack] = useState(opened.get(username) ?? null);
  const query = search.trim();
  const openBand = useOpenBand();
  const openEvent = useOpenEvent();

  const load = useCallback(() => {
    setFailed('');
    return api
      .get<Profile>('profile/', { params: { username, stacks: 1 } })
      .then(({ data }) => {
        kept.set(username, data);
        setData(data);
      })
      .catch((error) => {
        if (error.response?.status === 404) {
          kept.delete(username);
          setData(null);
          setFailed('closed');
        } else {
          console.error(error);
          setFailed('error');
        }
      });
  }, [username]);

  useEffect(() => {
    window.scrollTo(0, 0);
    load();
  }, [load]);

  useEffect(() => {
    if (!query) {
      setFound(null);
      return;
    }
    const stop = new AbortController();
    const timer = window.setTimeout(() => {
      api
        .get<Omit<Found, 'q'>>('profile/', { params: { username, q: query }, signal: stop.signal })
        .then(({ data }) => setFound({ q: query, ...data }))
        .catch(() => !stop.signal.aborted && setFound({ q: query, found: { count: 0, rated: 0, average: null }, posts: [], next: null, failed: true }));
    }, 250);
    return () => {
      window.clearTimeout(timer);
      stop.abort();
    };
  }, [query, username]);

  const list = query ? found : data;
  const loadMore = () => {
    if (!list?.next || loadingMore) return;
    setLoadingMore(true);
    api
      .get<Pick<Profile, 'posts' | 'next'>>('profile/', { params: { username, before: list.next, ...(found ? { q: found.q } : { stacks: 1 }) } })
      .then(({ data: page }) => {
        const longer = <T extends Pick<Profile, 'posts' | 'next'>>(d: T): T => {
          const seen = new Set(d.posts.map((p) => p.id));
          return { ...d, posts: [...d.posts, ...page.posts.filter((p) => !seen.has(p.id))], next: page.next };
        };
        if (found) setFound((f) => (f?.q === found.q ? longer(f) : f));
        else setData((d) => (d ? longer(d) : d));
      })
      .catch((error) => console.error(error))
      .finally(() => setLoadingMore(false));
  };

  const toggleStack = (festival: number) => {
    const next = openStack === festival ? null : festival;
    if (next) opened.set(username, next);
    else opened.delete(username);
    setOpenStack(next);
  };
  const tile = (post: ProfileShow) => (
    <EventTile
      key={post.id}
      title={post.artist}
      sharedWith={post.shared_with}
      location={post.location}
      coverImg={post.cover_img}
      start={post.date}
      rating={post.rating}
      friends={post.went_with}
      onClick={post.rating !== null ? () => onOpenPost(post.id, false) : openBand ? () => openBand(post.artist) : undefined}
    />
  );

  const back = (
    <button className="back-link glass post-back" onClick={onBack}>
      <FontAwesomeIcon icon={faArrowLeft} /> Back
    </button>
  );

  if (!data) {
    return (
      <div className="profile">
        {back}
        {failed === 'closed' ? (
          <EmptyState icon={faLock} title="Profiles are between friends">
            Once you’re friends with someone, you can see their profile here.
          </EmptyState>
        ) : failed ? (
          <EmptyState icon={faCircleExclamation} title="Couldn’t load this profile" role="alert">
            Check your connection and try again.
            <button className="glass empty-action" onClick={load}><FontAwesomeIcon icon={faRotateRight} /> Try again</button>
          </EmptyState>
        ) : (
          <div aria-busy="true" aria-label="Loading">
            <div className="profile-hero skeleton" />
            <TileGridSkeleton count={3} />
          </div>
        )}
      </div>
    );
  }

  const { person, stats, top_artists: top, together, posts } = data;
  const first = person.fname || person.username;
  /** The search came up empty, or didn't work. */
  const nothing = found?.q === query && (found.failed || found.found.count === 0) ? found : null;
  const most = Math.max(...stats.spread, 1);

  return (
    <div className="profile">
      {back}

      <header className="profile-hero">
        {posts[0]?.cover_img && <CoverImage src={posts[0].cover_img} size="hero" className="profile-cover" eager />}
        <Avatar person={person} size={104} />
        <div className="profile-who">
          <h1>{fullName(person)}</h1>
          <p>
            @{person.username}
            {person.me ? ' · This is what your friends see' : person.since && ` · Friends since ${new Date(person.since).toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}`}
          </p>
        </div>
        {!person.me && <RatingAlerts username={person.username} name={person.fname || person.username} on={person.alerts} onChange={(alerts) => {
          const next = { ...data, person: { ...person, alerts } };
          kept.set(username, next);
          setData(next);
        }} />}
        {!person.me && <SafetyButton person={person} target={{ kind: 'person' }} className="glass profile-safety" />}
      </header>

      {stats.shows > 0 && (
        <dl className="profile-stats">
          <Stat label={stats.shows === 1 ? 'show' : 'shows'} value={stats.shows} />
          <Stat label={stats.artists === 1 ? 'artist' : 'artists'} value={stats.artists} />
          <Stat label={stats.venues === 1 ? 'venue' : 'venues'} value={stats.venues} />
          <Stat label="this year" value={stats.this_year} />
          {stats.average !== null && <Stat label="average rating" value={stats.average.toFixed(1)} star />}
          {!person.me && <Stat label="together" value={data.together_count} />}
        </dl>
      )}

      {stats.shows === 0 && together.length === 0 ? (
        <EmptyState icon={faStar} title={person.me ? 'Nothing here yet' : `Nothing on ${first}’s profile yet`}>
          {person.me ? 'Add a show you’ve been to, and it shows up here for your friends.' : 'When they add shows they’ve been to, you’ll see them here.'}
        </EmptyState>
      ) : (
        <div className="profile-layout">
          <section className="profile-shows" aria-labelledby="profile-shows-title">
            <div className="section-head profile-head">
              <h2 id="profile-shows-title">{query ? 'Search results' : 'Recent concerts'}</h2>
              {stats.shows > 0 && (
                <label className="profile-search">
                  <FontAwesomeIcon icon={faMagnifyingGlass} />
                  <input
                    type="search" className="glass-input" value={search} onChange={(e) => setSearch(e.target.value)}
                    placeholder={person.me ? 'Find an artist you’ve seen' : `Find an artist ${first} saw`}
                    aria-label={person.me ? 'Find an artist you’ve seen' : `Find an artist ${first} saw`}
                    maxLength={100} autoComplete="off" enterKeyHint="search"
                  />
                </label>
              )}
            </div>
            {query && (nothing ? (
              <EmptyState icon={faMagnifyingGlass} title={nothing.failed ? 'Couldn’t search just now' : `No results for “${query}” found`} role="status">
                {nothing.failed ? 'Check your connection and try again.' : person.me ? 'There’s nothing by them on your profile. Check the spelling, or try another artist.' : `There’s nothing by them on ${first}’s profile. Check the spelling, or try another artist.`}
                <button type="button" className="glass empty-action" onClick={() => setSearch('')}><FontAwesomeIcon icon={faXmark} /> Clear search</button>
              </EmptyState>
            ) : (
              <p className="profile-found" role="status">
                {found?.q !== query ? 'Searching…'
                  : <>{plural(found.found.count, 'show')}{found.found.average !== null ? <>, rated <strong>{found.found.average.toFixed(1)}</strong>{found.found.rated > 1 && ' on average'}</> : ', not rated yet'}</>}
              </p>
            ))}
            {posts.length === 0 ? (
              <SheetEmpty icon={<FontAwesomeIcon icon={faTicket} />}>No shows to see here yet.</SheetEmpty>
            ) : (
              <TileGrid className="with-stacks">
                {(list?.posts ?? []).map((post) => (post.stack ? (
                  <ProfileStack
                    key={`festival-${post.stack.festival_id}`}
                    username={username}
                    stack={post.stack}
                    open={openStack === post.stack.festival_id}
                    onToggle={() => toggleStack(post.stack!.festival_id)}
                  >
                    {tile}
                  </ProfileStack>
                ) : tile(post)))}
              </TileGrid>
            )}
            {list?.next && (
              <div className="feed-more">
                <button className="glass feed-more-button" onClick={loadMore} disabled={loadingMore}>{loadingMore ? 'Loading…' : 'Show more'}</button>
              </div>
            )}
          </section>

          <aside className="profile-side">
            {together.length > 0 && (
              <section className="profile-panel">
                <SheetSection title={`You and ${first}`} badge={plural(data.together_count, 'show')}>
                  <ul className="profile-list">
                    {together.map((show) => (
                      <li key={show.id}>
                        <button type="button" onClick={() => openEvent?.({ kind: 'concert', id: show.id, date: show.date })}>
                          <Thumb src={show.cover_img} />
                          <span><strong>{show.artist}</strong><small>{showDate(show.date)}</small></span>
                        </button>
                      </li>
                    ))}
                  </ul>
                </SheetSection>
              </section>
            )}

            {top.length > 0 && (
              <section className="profile-panel">
                <SheetSection title="Top artists">
                  <ul className="profile-list">
                    {top.map((artist) => (
                      <li key={artist.name}>
                        <button type="button" onClick={() => openBand?.(artist.name)}>
                          <Thumb src={artist.image} />
                          <span><strong>{artist.name}</strong><small>{plural(artist.count, 'show')}</small></span>
                          {artist.average !== null && <Stars value={artist.average} />}
                        </button>
                      </li>
                    ))}
                  </ul>
                </SheetSection>
              </section>
            )}

            {stats.rated > 1 && (
              <section className="profile-panel">
                <SheetSection title={person.me ? 'How you rate' : `How ${first} rates`}>
                  <ul className="profile-spread">
                    {[5, 4, 3, 2, 1].map((stars) => {
                      const n = stats.spread[stars - 1] ?? 0;
                      return (
                        <li key={stars} aria-label={`${plural(n, 'show')} rated ${stars === 1 ? 'up to 1' : `${stars - 0.5} or ${stars}`} stars`}>
                          <span>{stars}</span>
                          <span className="profile-bar"><span style={{ width: `${(n / most) * 100}%` }} /></span>
                          <span>{n}</span>
                        </li>
                      );
                    })}
                  </ul>
                </SheetSection>
              </section>
            )}
          </aside>
        </div>
      )}
    </div>
  );
}

function Stat({ label, value, star }: { label: string; value: number | string; star?: boolean }) {
  return (
    <div className={star ? 'gold' : ''}>
      <dt>{label}</dt>
      <dd>{value}{star && <FontAwesomeIcon icon={faStar} />}</dd>
    </div>
  );
}

function Thumb({ src }: { src: string }) {
  return (
    <span className="profile-thumb" aria-hidden="true">
      <FontAwesomeIcon icon={faTicket} />
      {src && <CoverImage src={src} size="tile" className="profile-thumb-img" />}
    </span>
  );
}
