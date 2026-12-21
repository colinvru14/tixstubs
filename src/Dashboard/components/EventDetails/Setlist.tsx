import { useEffect, useState } from 'react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faChevronDown, faListOl } from '@fortawesome/free-solid-svg-icons';
import { api } from '../../../api';
import { daysFromToday } from '../EventTile';
import { SheetEmpty, SheetSection } from './EventSheet';
import './css/EventDetails.css';

interface Song {
  name: string;
  info: string;
}

interface SetlistProps {
  artist: string;
  /** YYYY-MM-DD */
  date: string;
  /** Show only the first few songs, with a button for the rest. */
  preview?: number;
}

/** What they played, from setlist.fm. Upcoming shows just say it'll be here after. */
export function SetlistSection({ artist, date, preview }: SetlistProps) {
  const upcoming = (daysFromToday(date) ?? -1) >= 0;
  const [setlist, setSetlist] = useState<Song[] | null>(null); // null while loading
  const [expanded, setExpanded] = useState(false);

  useEffect(() => {
    if (upcoming) {
      setSetlist([]);
      return;
    }
    let cancelled = false;
    setSetlist(null);
    api
      .get<{ songs: Song[] }>('setlist/', { params: { artist, date } })
      .then((response) => !cancelled && setSetlist(response.data.songs ?? []))
      .catch((error) => {
        console.error(error);
        if (!cancelled) setSetlist([]);
      });
    return () => {
      cancelled = true;
    };
  }, [artist, date, upcoming]);

  const hidden = setlist && preview !== undefined && !expanded ? Math.max(0, setlist.length - preview) : 0;
  const shown = setlist && hidden ? setlist.slice(0, preview) : setlist;

  return (
    <SheetSection title="Setlist" badge={setlist && setlist.length > 0 ? `${setlist.length} songs` : undefined}>
      {setlist === null ? (
        <div className="setlist-loading" aria-label="Loading the setlist">
          {[70, 52, 64, 45].map((w) => <span key={w} style={{ width: `${w}%` }} />)}
        </div>
      ) : shown && shown.length > 0 ? (
        <ol className={`setlist${hidden ? ' clipped' : ''}`}>
          {shown.map((song, i) => (
            <li key={i}>
              <span className="setlist-n">{i + 1}</span>
              <span className="setlist-song">
                {song.name}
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
      {setlist && setlist.length > 0 && <p className="sheet-source">From setlist.fm</p>}
    </SheetSection>
  );
}
