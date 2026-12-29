import { ReactNode, useEffect, useRef } from 'react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faChevronUp } from '@fortawesome/free-solid-svg-icons';
import { Person } from '../People';
import { EventTile, TileGrid } from './EventTile';
import './css/EventStack.css';

/** "Slipknot, Ghost and 28 more" from the first two of them. */
export function stackNames(first: string[], count: number): string {
  const two = first.slice(0, 2);
  return count > 2 ? `${two.join(', ')} and ${count - two.length} more` : two.join(' and ');
}

interface Props {
  /** The festival. */
  name: string;
  count: number;
  /** Who played, for the tile (see stackNames). */
  names: string;
  location: string;
  coverImg: string;
  start: string;
  end: string;
  /** The same days in words. */
  dates: string;
  friends?: Person[];
  open: boolean;
  onToggle: () => void;
  /** More buttons beside Close. */
  actions?: ReactNode;
  /** The stubs in it: EventTiles. */
  children: ReactNode;
}

/** Several shows as one stack of stubs in a TileGrid (with className "with-stacks"), which opens into them underneath. */
export function EventStack({ name, count, names, location, coverImg, start, end, dates, friends, open, onToggle, actions, children }: Props) {
  const tile = useRef<HTMLDivElement>(null);
  const stubs = useRef<HTMLDivElement>(null);
  const smooth = () => (window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth');

  // opened near the bottom of the window: bring the stubs into view
  const wasOpen = useRef(open);
  useEffect(() => {
    if (open && !wasOpen.current && (stubs.current?.getBoundingClientRect().top ?? 0) > window.innerHeight * 0.6) {
      tile.current?.scrollIntoView({ behavior: smooth(), block: 'start' });
    }
    wasOpen.current = open;
  }, [open]);

  const close = () => {
    onToggle();
    tile.current?.scrollIntoView({ behavior: smooth(), block: 'nearest' });
    tile.current?.querySelector<HTMLElement>('.tile')?.focus({ preventScroll: true });
  };

  return (
    <>
      <div className="stack-place" ref={tile}>
        <EventTile title={name} location={location} coverImg={coverImg} start={start} end={end} stack={{ count, names, open }} friends={friends} selected={open} onClick={onToggle} />
      </div>
      {open && (
        <div className="stack-stubs" role="region" aria-label={`Shows at ${name}`} ref={stubs}>
          <div className="stack-head">
            <div>
              <h3>{name}</h3>
              <p>{count} shows · {dates}</p>
            </div>
            <div className="stack-actions">
              {actions}
              <button type="button" className="glass" onClick={close}>Close <FontAwesomeIcon icon={faChevronUp} /></button>
            </div>
          </div>
          <TileGrid>{children}</TileGrid>
          {count > 6 && (
            <div className="stack-end">
              <button type="button" className="glass" onClick={close}>Close {name} <FontAwesomeIcon icon={faChevronUp} /></button>
            </div>
          )}
        </div>
      )}
    </>
  );
}
