import { useCallback, useEffect, useState } from 'react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faArrowLeft, faArrowUpRightFromSquare, faCircleExclamation, faHeart, faListOl, faRotateRight, faStar, faTicket } from '@fortawesome/free-solid-svg-icons';
import { EmptyState, SheetEmpty } from '../../../CrowdNote/Message';
import { api } from '../../../api';
import { CoverImage } from '../EventTile/CoverImage';
import { SheetSection } from '../EventDetails/EventSheet';
import { PostCard } from '../Feed/Feed';
import { FeedPost } from '../Feed/useFeed';
import { Avatar, fullName } from '../People';
import { PersonLink } from '../Profile/PersonLink';
import { Stars } from '../StarRating';
import { useBandSetlist } from './bandSetlist';
import { ComingShows } from './ComingShows';
import './css/BandPage.css';

interface Band {
  name: string;
  image: string;
  average: number | null;
  count: number;
  people: number;
  /** How many ratings of up to 1, 2, 3, 4 and 5 stars. */
  spread: number[];
  favourite_songs: { name: string; count: number }[];
  yours: { id: number; date: string; location: string; rating: number | null }[];
}

interface FriendRatings {
  average: number | null;
  count: number;
  posts: FeedPost[];
  next: string | null;
}

interface BandData {
  band: Band;
  friends: FriendRatings;
  posts: FeedPost[];
  next: string | null;
}

/** Bands already looked at this visit, so coming back from a review shows the page at once. */
const kept = new Map<string, BandData>();
export const clearBands = () => kept.clear();

interface Props {
  name: string;
  onBack: () => void;
  onOpenPost: (postId: number, compose: boolean) => void;
}

const showDate = (iso: string) =>
  new Date(iso + 'T00:00:00Z').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
const monthYear = (iso: string) => new Date(iso + 'T00:00:00Z').toLocaleDateString('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' });
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** A band: what everyone made of its shows, what it usually plays, and when you saw it. */
export function BandPage({ name, onBack, onOpenPost }: Props) {
  const [data, setData] = useState<BandData | null>(kept.get(name) ?? null);
  const [failed, setFailed] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [photo, setPhoto] = useState('');
  const setlist = useBandSetlist(name);

  const load = useCallback(() => {
    setFailed(false);
    return api
      .get<BandData>('band/', { params: { name } })
      .then(({ data }) => {
        kept.set(name, data);
        setData(data);
      })
      .catch((error) => {
        console.error(error);
        setFailed(true);
      });
  }, [name]);

  useEffect(() => {
    window.scrollTo(0, 0);
    load();
  }, [load]);

  // nobody's rated show has a photo: look one up
  const image = data?.band.image;
  useEffect(() => {
    if (image !== '') return;
    let cancelled = false;
    api
      .get<{ url: string | null }>('artist-image/', { params: { artist: name } })
      .then(({ data }) => !cancelled && setPhoto(data.url ?? ''))
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [image, name]);

  const loadMore = () => {
    if (!data?.next || loadingMore) return;
    setLoadingMore(true);
    api
      .get<Pick<BandData, 'posts' | 'next'>>('band/', { params: { name, before: data.next } })
      .then(({ data: page }) =>
        setData((d) => {
          if (!d) return d;
          const seen = new Set(d.posts.map((p) => p.id));
          return { ...d, posts: [...d.posts, ...page.posts.filter((p) => !seen.has(p.id))], next: page.next };
        }),
      )
      .catch((error) => console.error(error))
      .finally(() => setLoadingMore(false));
  };

  const band = data?.band;
  const cover = band ? band.image || photo : '';
  const title = band?.name ?? name;

  return (
    <div className="band-page">
      <button className="back-link glass post-back" onClick={onBack}>
        <FontAwesomeIcon icon={faArrowLeft} /> Back
      </button>

      <header className="band-hero">
        <CoverImage src={cover} size="hero" className="band-cover" eager />
        <div className="band-hero-text">
          <h1>{title}</h1>
          {band && (
            band.average !== null ? (
              <p className="band-average">
                <span className="band-average-number">{band.average.toFixed(1)}</span>
                <Stars value={band.average} className="band-average-stars" />
                <span className="band-average-count">{plural(band.count, 'rating')}</span>
              </p>
            ) : (
              <p className="band-average"><span className="band-average-count">No ratings yet</span></p>
            )
          )}
        </div>
      </header>

      {failed && !data ? (
        <EmptyState icon={faCircleExclamation} title="Couldn’t load this band" role="alert">
          Check your connection and try again.
          <button className="glass empty-action" onClick={load}><FontAwesomeIcon icon={faRotateRight} /> Try again</button>
        </EmptyState>
      ) : (
        <div className="band-layout">
          <section className="band-reviews" aria-labelledby="band-reviews-title">
            {data && data.friends.count > 0 && <FromFriends key={name} name={name} friends={data.friends} onOpen={(id) => onOpenPost(id, false)} />}
            <h2 id="band-reviews-title">Recent reviews</h2>
            {!data ? (
              <div className="post skeleton band-review-skeleton" aria-busy="true" aria-label="Loading" />
            ) : data.posts.length === 0 ? (
              <SheetEmpty icon={<FontAwesomeIcon icon={faStar} />}>
                Nobody has rated {title} yet. Been to one of their shows? Add it and be the first.
              </SheetEmpty>
            ) : (
              <>
                <ol className="feed-list">
                  {data.posts.map((post) => (
                    <li key={post.id}><PostCard post={post} compact onOpen={(compose) => onOpenPost(post.id, compose)} /></li>
                  ))}
                </ol>
                {data.next && (
                  <div className="feed-more">
                    <button className="glass feed-more-button" onClick={loadMore} disabled={loadingMore}>{loadingMore ? 'Loading…' : 'Show more'}</button>
                  </div>
                )}
              </>
            )}
          </section>

          <aside className="band-side">
            <ComingShows artist={title} />
            {band && band.count > 1 && (
              <section className="band-panel" aria-label="How the ratings are spread">
                <ul className="band-spread">
                  {[5, 4, 3, 2, 1].map((stars) => {
                    const n = band.spread[stars - 1] ?? 0;
                    return (
                      <li key={stars} aria-label={`${plural(n, 'rating')} of ${stars === 1 ? 'up to 1' : `${stars - 0.5} or ${stars}`} stars`}>
                        <span>{stars}</span>
                        <span className="band-bar"><span style={{ width: `${(n / band.count) * 100}%` }} /></span>
                        <span>{n}</span>
                      </li>
                    );
                  })}
                </ul>
              </section>
            )}

            {band && band.favourite_songs.length > 0 && (
              <section className="band-panel">
                <SheetSection title="Crowd favourites">
                  <ol className="band-favourites">
                    {band.favourite_songs.map((song) => (
                      <li key={song.name}>
                        <FontAwesomeIcon icon={faHeart} />
                        <span>{song.name}</span>
                        <small>{plural(song.count, 'fan')}</small>
                      </li>
                    ))}
                  </ol>
                </SheetSection>
              </section>
            )}

            {band && band.yours.length > 0 && (
              <section className="band-panel">
                <SheetSection title="Your shows" badge={String(band.yours.length)}>
                  <ul className="band-yours">
                    {band.yours.map((show) => (
                      <li key={show.id}>
                        <FontAwesomeIcon icon={faTicket} />
                        <span><strong>{showDate(show.date)}</strong>{show.location && <small>{show.location}</small>}</span>
                        {show.rating !== null && <Stars value={show.rating} />}
                      </li>
                    ))}
                  </ul>
                </SheetSection>
              </section>
            )}

            <section className="band-panel">
              <SheetSection title="Average setlist" badge={setlist?.songs.length ? `${setlist.songs.length} songs` : undefined}>
                {setlist === undefined ? (
                  <div className="setlist-loading" aria-label="Loading the average setlist">
                    {[70, 52, 64, 45].map((w) => <span key={w} style={{ width: `${w}%` }} />)}
                  </div>
                ) : setlist && setlist.songs.length > 0 ? (
                  <>
                    <p className="band-setlist-from">
                      From {setlist.shows === 1 ? 'their latest show' : `their last ${setlist.shows} shows`}
                      {setlist.from && setlist.to && `, ${monthYear(setlist.from) === monthYear(setlist.to) ? monthYear(setlist.to) : `${monthYear(setlist.from)} to ${monthYear(setlist.to)}`}`}
                    </p>
                    <ol className="setlist band-setlist">
                      {setlist.songs.map((song, i) => (
                        <li key={song.name}>
                          <span className="setlist-n">{i + 1}</span>
                          <span className="setlist-song">
                            {song.name}
                            {song.encore && <span className="setlist-info">Encore</span>}
                          </span>
                          <span className="band-share" title={`Played at ${Math.round(song.share * 100)}% of those shows`}>{Math.round(song.share * 100)}%</span>
                        </li>
                      ))}
                    </ol>
                    <p className="sheet-source">
                      <a href={setlist.url} target="_blank" rel="noopener noreferrer">From setlist.fm <FontAwesomeIcon icon={faArrowUpRightFromSquare} /></a>
                    </p>
                  </>
                ) : (
                  <SheetEmpty icon={<FontAwesomeIcon icon={faListOl} />}>
                    {setlist ? `setlist.fm doesn’t have any setlists for ${title} yet.` : 'Setlists aren’t available right now.'}
                  </SheetEmpty>
                )}
              </SheetSection>
            </section>
          </aside>
        </div>
      )}
    </div>
  );
}

/** How many of your friends' ratings show before "Show all". */
const FRIENDS_SHOWN = 4;

/** What your friends gave the band, latest first: a line each, and each opens the whole rating. */
function FromFriends({ name, friends, onOpen }: { name: string; friends: FriendRatings; onOpen: (postId: number) => void }) {
  const [more, setMore] = useState<Pick<FriendRatings, 'posts' | 'next'>>({ posts: [], next: friends.next });
  const [all, setAll] = useState(false);
  const [loading, setLoading] = useState(false);
  const ids = new Set(friends.posts.map((p) => p.id));
  const posts = [...friends.posts, ...more.posts.filter((p) => !ids.has(p.id))];
  const shown = all ? posts : posts.slice(0, FRIENDS_SHOWN);

  const loadMore = () => {
    if (!more.next || loading) return;
    setLoading(true);
    api
      .get<Pick<FriendRatings, 'posts' | 'next'>>('band/', { params: { name, who: 'friends', before: more.next } })
      .then(({ data }) => setMore((m) => ({ posts: [...m.posts, ...data.posts], next: data.next })))
      .catch((error) => console.error(error))
      .finally(() => setLoading(false));
  };

  return (
    <section className="band-friends" aria-labelledby="band-friends-title">
      <h2 id="band-friends-title">
        From your friends
        {friends.average !== null && (
          <span className="band-friends-average"><Stars value={friends.average} /> {friends.average.toFixed(1)} from {plural(friends.count, 'rating')}</span>
        )}
      </h2>
      <ul className="band-panel">
        {shown.map((post) => (
          <li key={post.id}>
            <PersonLink person={post.by} quiet><Avatar person={post.by} size={40} /></PersonLink>
            <div className="band-friend-text">
              <p>
                <strong><PersonLink person={post.by}>{fullName(post.by)}</PersonLink></strong>
                <small>{showDate(post.date)}{post.location && ` · ${post.location}`}{post.you_were_there && ' · You were there too'}</small>
              </p>
              {post.rating_note && <q>{post.rating_note}</q>}
            </div>
            <button type="button" className="band-friend-open" onClick={() => onOpen(post.id)} aria-label={`${fullName(post.by)} gave it ${post.rating} out of 5. Open the rating`}>
              <Stars value={post.rating} />
              <span>{post.rating}</span>
            </button>
          </li>
        ))}
      </ul>
      {!all && posts.length > FRIENDS_SHOWN ? (
        <button className="glass band-friends-more" onClick={() => setAll(true)}>Show all {friends.count}</button>
      ) : all && more.next && (
        <button className="glass band-friends-more" onClick={loadMore} disabled={loading}>{loading ? 'Loading…' : 'Show more'}</button>
      )}
    </section>
  );
}
