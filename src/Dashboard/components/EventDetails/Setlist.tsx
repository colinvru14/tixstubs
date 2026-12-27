import { useEffect, useState } from 'react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faArrowUpRightFromSquare, faChevronDown, faHeart, faListOl } from '@fortawesome/free-solid-svg-icons';
import { SheetEmpty } from '../../../CrowdNote/Message';
import { daysFromToday } from '../EventTile';
import { SheetSection } from './EventSheet';
import { Setlist, loadSetlist } from './setlistCache';
import './css/EventDetails.css';

interface SetlistProps {
  artist: string;
  /** YYYY-MM-DD */
  date: string;
  /** Show only the first few songs, with a button for the rest. */
  preview?: number;
  /** The favourite song, marked in the list. */
  favourite?: string;
}

/** What they played, from setlist.fm. Upcoming shows just say it'll be here after. */
export function SetlistSection({ artist, date, preview, favourite = '' }: SetlistProps) {
  const upcoming = (daysFromToday(date) ?? -1) >= 0;
  const [setlist, setSetlist] = useState<Setlist['songs'] | null>(null); // null while loading
  const [url, setUrl] = useState<string | null>(null);
  const [expanded, setExpanded] = useState(false);

  useEffect(() => {
    if (upcoming) {
      setSetlist([]);
      return;
    }
    let cancelled = false;
    setSetlist(null);
    loadSetlist(artist, date).then((found) => {
      if (cancelled) return;
      setSetlist(found.songs);
      setUrl(found.url);
    });
    return () => {
      cancelled = true;
    };
  }, [artist, date, upcoming]);

  const hidden = setlist && preview !== undefined && !expanded ? Math.max(0, setlist.length - preview) : 0;
  const shown = setlist && hidden ? setlist.slice(0, preview) : setlist;

  const isFavourite = (song: string) => favourite !== '' && song.toLowerCase() === favourite.toLowerCase();

  return (
    <SheetSection title="Setlist" tab="setlist" badge={setlist && setlist.length > 0 ? `${setlist.length} songs` : undefined}>
      {setlist === null ? (
        <div className="setlist-loading" aria-label="Loading the setlist">
          {[70, 52, 64, 45].map((w) => <span key={w} style={{ width: `${w}%` }} />)}
        </div>
      ) : shown && shown.length > 0 ? (
        <ol className={`setlist${hidden ? ' clipped' : ''}`}>
          {shown.map((song, i) => (
            <li key={i} className={isFavourite(song.name) ? 'favourite' : undefined}>
              <span className="setlist-n">{i + 1}</span>
              <span className="setlist-song">
                {song.name}
                {isFavourite(song.name) && <FontAwesomeIcon icon={faHeart} title="Favourite song" />}
                {song.info && <span className="setlist-info">{song.info}</span>}
              </span>
            </li>
          ))}
          {hidden > 0 && (
            <li className="setlist-more-row">
              <button type="button" className="setlist-more" onClick={() => setExpanded(true)}>
                Show all {setlist.length} songs <FontAwesomeIcon icon={faChevronDown} />
              </button>
            </li>
          )}
        </ol>
      ) : (
        <SheetEmpty icon={<FontAwesomeIcon icon={faListOl} />}>
          {upcoming ? 'The setlist shows up here after the show.' : 'No setlist on setlist.fm for this show yet.'}
        </SheetEmpty>
      )}
      {setlist && setlist.length > 0 && (
        <p className="sheet-source">
          {url ? (
            <a href={url} target="_blank" rel="noopener noreferrer">From setlist.fm <FontAwesomeIcon icon={faArrowUpRightFromSquare} /></a>
          ) : (
            'From setlist.fm'
          )}
        </p>
      )}
    </SheetSection>
  );
}
