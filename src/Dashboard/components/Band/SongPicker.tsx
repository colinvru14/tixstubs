import { useEffect, useId, useRef, useState } from 'react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faHeart, faXmark } from '@fortawesome/free-solid-svg-icons';
import { loadSetlist } from '../EventDetails/setlistCache';
import { loadBandSetlist } from './bandSetlist';
import './css/SongPicker.css';

interface Props {
  artist: string;
  /** YYYY-MM-DD */
  date: string;
  value: string;
  /** Called when a song is picked from the list, or typed and left (or Enter pressed), or cleared. */
  onChange: (song: string) => void;
  disabled?: boolean;
}

const MAX_SHOWN = 40;

/**
 * The favourite song of the night: pick from what they played (or what they usually play, if
 * setlist.fm doesn't have the show), or type any song.
 */
export function SongPicker({ artist, date, value, onChange, disabled }: Props) {
  const [text, setText] = useState(value);
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState(false); // only filter once they type, so opening it shows everything
  const [active, setActive] = useState(-1);
  const [songs, setSongs] = useState<{ names: string[]; from: 'show' | 'band' } | null>(null);
  const list = useRef<HTMLUListElement>(null);
  const id = useId();

  useEffect(() => setText(value), [value]);

  // looked up when it's first opened, and again if the show changes (on the add form)
  useEffect(() => setSongs(null), [artist, date]);
  useEffect(() => {
    if (!open || songs || !artist.trim()) return;
    let cancelled = false;
    const unique = (names: string[]) => Array.from(new Set(names));
    (async () => {
      const show = date ? await loadSetlist(artist.trim(), date) : null;
      if (show?.songs.length) return { names: unique(show.songs.map((s) => s.name)), from: 'show' as const };
      const usual = await loadBandSetlist(artist.trim());
      return { names: usual?.songs.map((s) => s.name) ?? [], from: 'band' as const };
    })().then((found) => !cancelled && setSongs(found));
    return () => {
      cancelled = true;
    };
  }, [open, songs, artist, date]);

  const query = typed ? text.trim().toLowerCase() : '';
  const shown = (songs?.names ?? []).filter((s) => s.toLowerCase().includes(query)).slice(0, MAX_SHOWN);
  const showing = open && !disabled && (songs === null || shown.length > 0);

  const commit = (song: string) => {
    const next = song.trim();
    setText(next);
    setOpen(false);
    setTyped(false);
    setActive(-1);
    if (next !== value) onChange(next);
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      setOpen(true);
      if (!shown.length) return;
      const next = e.key === 'ArrowDown' ? (active + 1) % shown.length : (active <= 0 ? shown.length : active) - 1;
      setActive(next);
      list.current?.children[next]?.scrollIntoView({ block: 'nearest' });
    } else if (e.key === 'Enter') {
      e.preventDefault(); // not the form it's in
      commit(active >= 0 && shown[active] ? shown[active] : text);
    } else if (e.key === 'Escape' && open) {
      e.nativeEvent.stopImmediatePropagation(); // closes the list, not the pop-up it's in
      setOpen(false);
      setText(value);
      setTyped(false);
    }
  };

  return (
    <div className={`song-picker${value ? ' picked' : ''}`}>
      <label className="song-picker-label" htmlFor={id}>
        <FontAwesomeIcon icon={faHeart} /> Favourite song
      </label>
      <div className="song-picker-box">
        <input
          id={id}
          className="glass-input"
          type="text"
          role="combobox"
          aria-expanded={showing}
          aria-controls={`${id}-list`}
          aria-autocomplete="list"
          aria-activedescendant={active >= 0 ? `${id}-${active}` : undefined}
          autoComplete="off"
          value={text}
          maxLength={200}
          disabled={disabled}
          placeholder={disabled ? 'Pick your stars first' : 'Which one was the best?'}
          onFocus={() => setOpen(true)}
          onClick={() => setOpen(true)}
          onChange={(e) => {
            setText(e.target.value);
            setTyped(true);
            setOpen(true);
            setActive(-1);
          }}
          onKeyDown={onKeyDown}
          onBlur={() => commit(text)}
        />
        {value && !disabled && (
          <button type="button" className="song-picker-clear" onMouseDown={(e) => e.preventDefault()} onClick={() => commit('')} aria-label="Clear favourite song" title="Clear">
            <FontAwesomeIcon icon={faXmark} />
          </button>
        )}
        {showing && (
          <div className="song-picker-list" onMouseDown={(e) => e.preventDefault() /* keep the focus, so a click lands before the blur */}>
            {songs === null ? (
              <p className="song-picker-note">Looking up the setlist…</p>
            ) : (
              <>
                <p className="song-picker-note">{songs.from === 'show' ? 'What they played that night' : `What ${artist} usually play`}</p>
                <ul role="listbox" id={`${id}-list`} ref={list} aria-label="Songs">
                  {shown.map((song, i) => (
                    <li
                      key={song}
                      id={`${id}-${i}`}
                      role="option"
                      aria-selected={song === value}
                      className={`${i === active ? 'active' : ''}${song === value ? ' chosen' : ''}`}
                      onClick={() => commit(song)}
                    >
                      {song}
                    </li>
                  ))}
                </ul>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
