import { useMemo, useState } from 'react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faChevronDown, faMagnifyingGlass, faXmark } from '@fortawesome/free-solid-svg-icons';
import { Concert } from '.';

/** With fewer shows than this, looking is quicker than searching. */
const WORTH_IT = 6;

/** Without accents or capitals, so "beyonce" finds Beyoncé. */
const plain = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

/** Searching a list of your shows by artist, festival or place, and picking a year. */
export function useShowFilter(shows: Concert[]) {
  const [text, setText] = useState('');
  const [year, setYear] = useState('');
  const years = useMemo(() => Array.from(new Set(shows.map((c) => c.date.slice(0, 4)))).sort().reverse(), [shows]);
  const worthIt = shows.length >= WORTH_IT;
  const chosenYear = worthIt && years.includes(year) ? year : ''; // the last show of that year may have been deleted
  const words = worthIt ? plain(text).split(/\s+/).filter(Boolean) : [];

  const found = shows.filter((c) => {
    if (chosenYear && !c.date.startsWith(chosenYear)) return false;
    const about = plain([c.artist, c.shared_with, c.festival, c.location].filter(Boolean).join(' '));
    return words.every((word) => about.includes(word));
  });
  const clear = () => {
    setText('');
    setYear('');
  };

  const bar = worthIt && (
    <div className="show-filter" role="search">
      <label className="show-filter-text">
        <FontAwesomeIcon icon={faMagnifyingGlass} />
        <input
          className="glass-input"
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => e.key === 'Escape' && setText('')}
          placeholder="Artist, venue or city"
          aria-label="Search your shows by artist, venue or city"
          autoComplete="off"
        />
        {text && <button type="button" onClick={() => setText('')} aria-label="Clear the search"><FontAwesomeIcon icon={faXmark} /></button>}
      </label>
      {years.length > 1 && (
        <span className="show-filter-year">
          <select className="glass-input" value={chosenYear} onChange={(e) => setYear(e.target.value)} aria-label="Year">
            <option value="">All years</option>
            {years.map((y) => <option key={y}>{y}</option>)}
          </select>
          <FontAwesomeIcon icon={faChevronDown} />
        </span>
      )}
    </div>
  );

  return { found, bar, clear, searching: words.length > 0, filtering: words.length > 0 || chosenYear !== '' };
}
