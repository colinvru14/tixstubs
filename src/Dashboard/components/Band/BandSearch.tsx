import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faCircleExclamation, faMagnifyingGlass, faMusic, faStar } from '@fortawesome/free-solid-svg-icons';
import { EmptyState, Notice } from '../../../CrowdNote/Message';
import { api } from '../../../api';
import { Avatar, Person, fullName } from '../People';
import './css/BandSearch.css';

interface FoundBand {
  name: string;
  image: string;
  average: number | null;
  count: number;
}

interface Props {
  /** Yours, to find by name or username. */
  friends: Person[];
  onOpen: (name: string) => void;
  onOpenFriend: (username: string) => void;
  onClose: () => void;
}

const MAX_FRIENDS = 5;
const plain = (text: string) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/** Friends whose names or username start with each word typed ("sam n" finds Sammy New). */
function matchFriends(friends: Person[], query: string): Person[] {
  const words = plain(query).replace(/^@/, '').split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  return friends
    .filter((f) => {
      const names = [...plain(fullName(f)).split(/[\s-]+/), plain(f.username), plain(f.fname), plain(f.lname)];
      return words.every((w) => names.some((n) => n.startsWith(w)));
    })
    .slice(0, MAX_FRIENDS);
}

/** The search in the top bar: type a friend or a band, pick one, and their page opens. Over everything, like the event pop-up. */
export function BandSearch({ friends: allFriends, onOpen, onOpenFriend, onClose }: Props) {
  const [q, setQ] = useState('');
  const [found, setFound] = useState<{ q: string; bands: FoundBand[]; failed?: boolean } | null>(null);
  const [active, setActive] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const query = q.trim();

  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    input.current?.focus();
    return () => {
      document.body.style.overflow = overflow;
      opener?.focus?.({ preventScroll: true });
    };
  }, []);

  useEffect(() => {
    setActive(0);
    if (query.length < 2) {
      setFound(null);
      return;
    }
    const stop = new AbortController();
    const timer = window.setTimeout(() => {
      api
        .get<{ bands: FoundBand[] }>('bands/', { params: { q: query }, signal: stop.signal })
        .then(({ data }) => {
          setFound({ q: query, bands: data.bands });
        })
        .catch(() => !stop.signal.aborted && setFound({ q: query, bands: [], failed: true }));
    }, 280);
    return () => {
      window.clearTimeout(timer);
      stop.abort();
    };
  }, [query]);

  const friends = matchFriends(allFriends, query);
  const bands = found?.bands ?? [];
  const count = friends.length + bands.length;
  const current = Math.min(active, count - 1); // the bands under the friends can change while you're on one
  const openCurrent = () => {
    if (current < friends.length) onOpenFriend(friends[current].username);
    else if (found?.q === query) onOpen(bands[current - friends.length].name);
  };
  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') onClose();
    else if (e.key === 'ArrowDown' && count) setActive((current + 1) % count);
    else if (e.key === 'ArrowUp' && count) setActive((current + count - 1) % count);
    else if (e.key === 'Enter' && count && !(e.target instanceof HTMLButtonElement)) openCurrent();
    else return;
    e.preventDefault();
  };
  const option = (i: number) => ({
    id: `band-search-${i}`,
    role: 'option',
    'aria-selected': i === current,
    className: i === current ? 'active' : '',
    onMouseMove: () => setActive(i),
  });

  return createPortal(
    <div className="band-search" onClick={onClose} onKeyDown={onKeyDown}>
      <div className="band-search-card" role="dialog" aria-modal="true" aria-label="Find a friend or a band" onClick={(e) => e.stopPropagation()}>
        <div className="band-search-box">
          <FontAwesomeIcon icon={faMagnifyingGlass} />
          <input
            ref={input}
            type="text"
            role="combobox"
            aria-expanded={count > 0}
            aria-controls="band-search-results"
            aria-activedescendant={count ? `band-search-${current}` : undefined}
            aria-label="Find a friend or a band"
            placeholder="Find a friend or any band"
            autoComplete="off"
            enterKeyHint="search"
            maxLength={100}
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
          <button type="button" className="band-search-cancel" onClick={onClose}>Cancel</button>
        </div>
        {count > 0 && (
          <ul id="band-search-results" className="band-search-results" role="listbox" aria-label="Friends and bands">
            {friends.length > 0 && <li className="band-search-group" role="presentation">Friends</li>}
            {friends.map((friend, i) => (
              <li key={friend.username} {...option(i)} onClick={() => onOpenFriend(friend.username)}>
                <Avatar person={friend} size={46} />
                <span className="band-search-name">{fullName(friend)}<small>@{friend.username}</small></span>
              </li>
            ))}
            {friends.length > 0 && bands.length > 0 && <li className="band-search-group" role="presentation">Bands</li>}
            {bands.map((band, i) => (
              <li key={band.name} {...option(friends.length + i)} onClick={() => onOpen(band.name)}>
                <span className="band-search-photo" aria-hidden="true">
                  <FontAwesomeIcon icon={faMusic} />
                  {band.image && <img src={band.image} alt="" loading="lazy" onError={(e) => e.currentTarget.remove()} />}
                </span>
                <span className="band-search-name">{band.name}</span>
                {band.average !== null && (
                  <span className="band-search-rating">
                    <FontAwesomeIcon icon={faStar} /> {band.average.toFixed(1)} <small>({band.count})</small>
                  </span>
                )}
              </li>
            ))}
          </ul>
        )}
        {bands.length === 0 && !(friends.length > 0 && query.length < 2) && (
          query.length < 2 ? (
            <EmptyState small icon={faMagnifyingGlass} title="Find friends and bands" role="status">
              Open a friend’s profile, or a band’s reviews, average rating and usual setlist.
            </EmptyState>
          ) : found?.q !== query ? (
            <Notice tone="busy" className="band-search-busy">{friends.length > 0 ? 'Searching bands…' : 'Searching…'}</Notice>
          ) : found.failed ? (
            <EmptyState small icon={faCircleExclamation} title="Couldn’t search bands just now" role="status">Please try again in a moment.</EmptyState>
          ) : (
            <EmptyState small icon={faMagnifyingGlass} title={`No results for “${query}”`} role="status">
              No {friends.length > 0 ? 'band' : 'friend or band'} by that name turned up. Check the spelling, or try another.
            </EmptyState>
          )
        )}
      </div>
    </div>,
    document.body,
  );
}
