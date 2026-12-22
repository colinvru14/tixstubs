import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faMagnifyingGlass, faMusic, faStar } from '@fortawesome/free-solid-svg-icons';
import { api } from '../../../api';
import './css/BandSearch.css';

interface FoundBand {
  name: string;
  image: string;
  average: number | null;
  count: number;
}

interface Props {
  onOpen: (name: string) => void;
  onClose: () => void;
}

/** Type a band, pick it, and its page opens. Over everything, like the event pop-up. */
export function BandSearch({ onOpen, onClose }: Props) {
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
          setActive(0);
        })
        .catch(() => !stop.signal.aborted && setFound({ q: query, bands: [], failed: true }));
    }, 280);
    return () => {
      window.clearTimeout(timer);
      stop.abort();
    };
  }, [query]);

  const bands = found?.bands ?? [];
  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') onClose();
    else if (e.key === 'ArrowDown' && bands.length) setActive((i) => (i + 1) % bands.length);
    else if (e.key === 'ArrowUp' && bands.length) setActive((i) => (i + bands.length - 1) % bands.length);
    else if (e.key === 'Enter' && found?.q === query && bands[active]) onOpen(bands[active].name);
    else return;
    e.preventDefault();
  };

  return createPortal(
    <div className="band-search" onClick={onClose} onKeyDown={onKeyDown}>
      <div className="band-search-card" role="dialog" aria-modal="true" aria-label="Find a band" onClick={(e) => e.stopPropagation()}>
        <div className="band-search-box">
          <FontAwesomeIcon icon={faMagnifyingGlass} />
          <input
            ref={input}
            type="text"
            role="combobox"
            aria-expanded={bands.length > 0}
            aria-controls="band-search-results"
            aria-activedescendant={bands[active] ? `band-search-${active}` : undefined}
            aria-label="Find a band"
            placeholder="Find any band"
            autoComplete="off"
            enterKeyHint="search"
            maxLength={100}
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
          <button type="button" className="band-search-cancel" onClick={onClose}>Cancel</button>
        </div>
        {bands.length > 0 ? (
          <ul id="band-search-results" className="band-search-results" role="listbox" aria-label="Bands">
            {bands.map((band, i) => (
              <li
                key={band.name}
                id={`band-search-${i}`}
                role="option"
                aria-selected={i === active}
                className={i === active ? 'active' : ''}
                onMouseMove={() => setActive(i)}
                onClick={() => onOpen(band.name)}
              >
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
        ) : (
          <p className="band-search-hint" role="status">
            {query.length < 2
              ? 'See its reviews, average rating and the setlist it usually plays.'
              : found?.q !== query
                ? 'Searching…'
                : found.failed
                  ? 'Couldn’t search just now. Please try again.'
                  : `No band called “${query}” turned up.`}
          </p>
        )}
      </div>
    </div>,
    document.body,
  );
}
