import { useCallback, useEffect, useState } from 'react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import {
  IconDefinition, faArrowUpRightFromSquare, faBolt, faCalendarPlus, faCloud, faCloudRain, faCloudSun, faDiamondTurnRight, faLightbulb, faLocationDot, faMusic,
  faSmog, faSnowflake, faSun, faTicket, faUmbrella, faUsers,
} from '@fortawesome/free-solid-svg-icons';
import { Notice, SheetEmpty } from '../../../CrowdNote/Message';
import { api } from '../../../api';
import { useOpenBand } from '../Band/openBand';
import { SheetSection } from '../EventDetails/EventSheet';
import { LikeButton } from '../Likes';
import { fullName } from '../People';
import { PersonLink } from '../Profile/PersonLink';
import { SafetyButton } from '../Safety';
import { Packing } from './Packing';
import { Prices } from './Prices';
import { SearchBox } from './SearchBox';
import { useOpenFestivalPage } from './openFestivalPage';
import { FestivalPost, PageData, PageFacts, PageInfo, PageKind, Weather, problem } from './types';

/** What there is to know: prices for a show, weather, line-up, tips from people going, how to get there, and what to pack. */
export function Info({ data, over }: { data: PageData; over: boolean }) {
  const { festival, mine } = data;
  const [info, setInfo] = useState<PageInfo | null | undefined>(undefined);
  const openPage = useOpenFestivalPage();
  const openBand = useOpenBand();
  const show = festival.kind === 'show';

  useEffect(() => {
    let cancelled = false;
    api
      .get<PageInfo>('festival-page/info/', { params: { id: festival.id } })
      .then(({ data }) => !cancelled && setInfo(data))
      .catch(() => !cancelled && setInfo(null));
    return () => {
      cancelled = true;
    };
  }, [festival.id, festival.start_date, festival.end_date, festival.location]);

  return (
    <div className={`band-layout${over && !data.editions.length && !show ? ' festival-one' : ''}`}>
      <div className="festival-main">
        {show && <Prices show={festival} over={over} canAdd={mine !== null || data.watching} />}
        {!over && <WeatherPanel info={info} festival={festival} />}
        <Tips pageId={festival.id} kind={festival.kind} canPost={mine !== null} over={over} />
        {!show && <Lineup festival={festival} announced={info?.tickets?.artists ?? []} />}
      </div>
      {(!over || show || data.editions.length > 0) && <aside className="band-side">
        {!over && (
          <section className="band-panel">
            <SheetSection title="Getting there">
              <div className="festival-links">
                {festival.location && (
                  <>
                    <a className="glass" href={`https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(festival.location)}`} target="_blank" rel="noopener noreferrer"><FontAwesomeIcon icon={faDiamondTurnRight} /> Directions</a>
                    <a className="glass" href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`hotels near ${festival.location}`)}`} target="_blank" rel="noopener noreferrer"><FontAwesomeIcon icon={faLocationDot} /> Places to stay</a>
                  </>
                )}
                <button type="button" className="glass" onClick={() => saveToCalendar(festival)}><FontAwesomeIcon icon={faCalendarPlus} /> Add to calendar</button>
                {info?.tickets && <a className="glass" href={info.tickets.url} target="_blank" rel="noopener noreferrer"><FontAwesomeIcon icon={faTicket} /> Tickets on Ticketmaster</a>}
              </div>
            </SheetSection>
          </section>
        )}
        {show && openBand && (
          <section className="band-panel">
            <SheetSection title="The band">
              <div className="festival-links">
                <button type="button" className="glass" onClick={() => openBand(festival.name)}><FontAwesomeIcon icon={faUsers} /> Ratings and usual setlist</button>
              </div>
            </SheetSection>
          </section>
        )}
        {!over && !show && mine !== null && <Packing pageId={festival.id} />}
        {data.editions.length > 0 && openPage && (
          <section className="band-panel">
            <SheetSection title="Other years">
              <div className="festival-links">
                {data.editions.map((e) => <button key={e.id} type="button" className="glass" onClick={() => openPage(e.id)}>{e.name}{e.name.includes(e.start_date.slice(0, 4)) ? '' : ` ${e.start_date.slice(0, 4)}`}</button>)}
              </div>
            </SheetSection>
          </section>
        )}
      </aside>}
    </div>
  );
}

const utc = (date: string, options: Intl.DateTimeFormatOptions) => new Date(`${date}T00:00:00Z`).toLocaleDateString('en-US', { ...options, timeZone: 'UTC' });

/** A calendar file with its days, made here. */
function saveToCalendar(festival: PageFacts) {
  const plain = (s: string) => s.replace(/[\\;,]/g, (c) => `\\${c}`).replace(/\r?\n/g, ' ');
  const compact = (date: string, add = 0) => new Date(Date.parse(`${date}T00:00:00Z`) + add * 86400000).toISOString().slice(0, 10).replace(/-/g, '');
  const text = [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//CrowdNote//Shows//EN', 'BEGIN:VEVENT', `UID:${festival.kind}-${festival.id}@crowdnote`,
    `DTSTAMP:${new Date().toISOString().replace(/[-:]|\.\d+/g, '')}`, `DTSTART;VALUE=DATE:${compact(festival.start_date)}`, `DTEND;VALUE=DATE:${compact(festival.end_date, 1)}`,
    `SUMMARY:${plain(festival.name)}`, `LOCATION:${plain(festival.location)}`, 'END:VEVENT', 'END:VCALENDAR', '',
  ].join('\r\n');
  const url = URL.createObjectURL(new Blob([text], { type: 'text/calendar' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = `${festival.name.replace(/[^\p{L}\p{N}]+/gu, '-') || 'show'}.ics`;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 10000);
}

/** WMO's weather codes, as Open-Meteo gives them. */
function sky(code: number): [IconDefinition, string] {
  if (code >= 95) return [faBolt, 'Thunderstorms'];
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return [faSnowflake, 'Snow'];
  if (code >= 51) return [faCloudRain, 'Rain'];
  if (code >= 45) return [faSmog, 'Fog'];
  if (code === 3) return [faCloud, 'Cloudy'];
  return code === 0 ? [faSun, 'Clear'] : [faCloudSun, 'Partly cloudy'];
}

const UNIT = 'crowdnote-temperature';

function WeatherPanel({ info, festival }: { info: PageInfo | null | undefined; festival: PageFacts }) {
  const place = festival.location;
  const [fahrenheit, setFahrenheit] = useState(() => {
    try { return localStorage.getItem(UNIT) === 'F'; } catch { return false; }
  });
  const degrees = (c: number) => `${fahrenheit ? Math.round((c * 9) / 5 + 32) : c}°`;
  const swap = () => {
    setFahrenheit(!fahrenheit);
    try { localStorage.setItem(UNIT, fahrenheit ? 'C' : 'F'); } catch { /* it's only a preference */ }
  };
  const weather: Weather | null = info?.weather ?? null;

  return (
    <section className="band-panel festival-weather" aria-busy={info === undefined}>
      <div className="festival-panel-head">
        <h2>{weather?.kind === 'usual' ? 'Weather around then' : 'Weather'}</h2>
        {weather && <button type="button" className="festival-quiet" onClick={swap} aria-label={`Show in °${fahrenheit ? 'C' : 'F'}`}>°{fahrenheit ? 'F' : 'C'} · switch to °{fahrenheit ? 'C' : 'F'}</button>}
      </div>
      {info === undefined ? <Notice tone="busy">Checking the weather…</Notice> : !weather ? (
        <p className="festival-muted">{info === null ? 'The weather isn’t available right now.' : place ? `We couldn’t find the weather for ${place}.` : `Add a city to the ${festival.kind} to see its weather.`}</p>
      ) : weather.kind === 'forecast' ? (
        <ul className="festival-days">
          {weather.days.map((d) => {
            const [icon, label] = sky(d.code);
            return (
              <li key={d.date}>
                <span>{utc(d.date, { weekday: 'short', day: 'numeric' })}</span>
                <FontAwesomeIcon icon={icon} title={label} />
                <strong>{degrees(d.high)} <small>{degrees(d.low)}</small></strong>
                <span className="festival-rain"><FontAwesomeIcon icon={faUmbrella} /> {d.rain}%</span>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="festival-usual">
          <strong>{degrees(weather.high)}</strong> by day, <strong>{degrees(weather.low)}</strong> at night, and rain on about {weather.wet} in 10 days.
          <small>From the same {festival.start_date === festival.end_date ? 'date' : 'dates'} in {weather.years === 1 ? 'the last year on record' : `the last ${weather.years} years`}. The forecast shows here about two weeks before.</small>
        </p>
      )}
      {weather && <p className="sheet-source"><a href="https://open-meteo.com/" target="_blank" rel="noopener noreferrer">Weather data by Open-Meteo.com <FontAwesomeIcon icon={faArrowUpRightFromSquare} /></a></p>}
    </section>
  );
}

/** The same ids as TIP_SECTIONS in api/lib/festival-pages.php. */
const SECTIONS: Record<PageKind, [string, string][]> = {
  festival: [
    ['travel', 'Getting there'], ['stay', 'Camping and hotels'], ['bring', 'What to bring'], ['food', 'Food and water'],
    ['site', 'On site: lockers, charging, toilets'], ['access', 'Accessibility and safety'], ['other', 'Everything else'],
  ],
  show: [
    ['travel', 'Parking and getting there'], ['entry', 'Doors, bags and lines'], ['seats', 'Seats and sound'], ['food', 'Food and drink'],
    ['merch', 'Merch'], ['access', 'Accessibility and safety'], ['other', 'Everything else'],
  ],
};
const TIPS_SHOWN = 3; // of each kind, before "Show all"
const plain = (text: string) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

function Tips({ pageId, kind, canPost, over }: { pageId: number; kind: PageKind; canPost: boolean; over: boolean }) {
  const [tips, setTips] = useState<FestivalPost[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState<Set<string>>(new Set());
  const [search, setSearch] = useState('');
  const [writing, setWriting] = useState(false);
  const [section, setSection] = useState('');
  const [body, setBody] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(() => {
    setFailed(false);
    api
      .get<{ posts: FestivalPost[] }>('festival-page/posts/', { params: { id: pageId, kind: 'tip' } })
      .then(({ data }) => setTips(data.posts))
      .catch(() => setFailed(true));
  }, [pageId]);
  useEffect(load, [load]);

  const post = () => {
    setBusy(true);
    setError('');
    api
      .post<{ post: FestivalPost }>('festival-page/posts/', { kind: 'tip', section, body }, { params: { id: pageId } })
      .then(({ data }) => {
        setTips((old) => [...(old ?? []), data.post]);
        setOpen((o) => new Set([...Array.from(o), section])); // so yours shows, wherever it lands
        setBody('');
        setSection('');
        setWriting(false);
        setSearch('');
      })
      .catch((e) => setError(problem(e, 'Couldn’t post that. Please try again.')))
      .finally(() => setBusy(false));
  };
  const remove = (id: number) => {
    setError('');
    api
      .delete('festival-page/posts/', { params: { id: pageId, post: id } })
      .then(() => setTips((old) => (old ?? []).filter((t) => t.id !== id)))
      .catch((e) => setError(problem(e, 'Couldn’t delete that. Please try again.')));
  };

  const words = plain(search).split(/\s+/).filter(Boolean);
  const found = (tips ?? []).filter((t) => {
    const text = plain(`${t.body} ${SECTIONS[kind].find(([id]) => id === t.section)?.[1] ?? ''}`);
    return words.every((w) => text.includes(w));
  });

  return (
    <section className="band-panel festival-tips">
      <div className="festival-panel-head">
        <h2>Tips from people {over && kind === 'show' ? 'who went' : 'going'}</h2>
        {canPost && !writing && <button type="button" className="glass" onClick={() => setWriting(true)}><FontAwesomeIcon icon={faLightbulb} /> Add a tip</button>}
      </div>
      {writing && (
        <form className="festival-form" onSubmit={(e) => { e.preventDefault(); if (section && body.trim() && !busy) post(); }}>
          <div className="festival-choices" role="radiogroup" aria-label="What’s it about?">
            {SECTIONS[kind].map(([id, label]) => (
              <label key={id} className={section === id ? 'active' : ''}>
                <input type="radio" name="tip-section" checked={section === id} onChange={() => setSection(id)} /> {label.split(':')[0]}
              </label>
            ))}
          </div>
          <textarea className="glass-input" rows={3} maxLength={1000} value={body} onChange={(e) => setBody(e.target.value)} placeholder="What should people know?" aria-label="Your tip" autoFocus />
          <div className="festival-form-actions">
            <button type="button" className="glass" onClick={() => setWriting(false)} disabled={busy}>Cancel</button>
            <button type="submit" className="glass glass-primary" disabled={busy || !section || !body.trim()}>{busy ? 'Posting…' : 'Post tip'}</button>
          </div>
        </form>
      )}
      {tips !== null && tips.length > 0 && <SearchBox value={search} onChange={setSearch} label="Search the tips" />}
      {error && <Notice>{error}</Notice>}
      {tips === null ? (
        failed ? <Notice>Couldn’t load the tips. <button type="button" className="festival-quiet" onClick={load}>Try again</button></Notice> : <Notice tone="busy">One moment…</Notice>
      ) : tips.length === 0 ? (
        !writing && <SheetEmpty icon={<FontAwesomeIcon icon={faLightbulb} />}>No tips yet. {canPost ? (over ? 'What would have helped you?' : kind === 'show' ? 'Know the venue? Say where to park, or where the cheap beer is.' : 'Been before? Say what you wish you’d known.') : `People who’ve added this ${kind} can share them.`}</SheetEmpty>
      ) : found.length === 0 ? (
        <SheetEmpty icon={<FontAwesomeIcon icon={faLightbulb} />} role="status">No tips mention “{search.trim()}”.</SheetEmpty>
      ) : (
        SECTIONS[kind].map(([id, label]) => {
          const all = found.filter((t) => t.section === id);
          if (!all.length) return null;
          const shown = open.has(id) || words.length > 0 ? all : all.slice(0, TIPS_SHOWN);
          return (
            <div key={id} className="festival-tip-group">
              <h3>{label}</h3>
              <ul>
                {shown.map((t) => (
                  <li key={t.id}>
                    <p>{t.body}</p>
                    <div className="festival-tip-foot">
                      <LikeButton kind="festival_post" id={t.id} likes={t.likes} liked={t.liked} liked_by={t.liked_by} mine={t.mine} small />
                      <small>{t.mine ? 'You' : <PersonLink person={t}>{fullName(t)}</PersonLink>}</small>
                      {t.mine ? <button type="button" className="festival-quiet" onClick={() => remove(t.id)}>Delete</button> : <SafetyButton person={t} target={{ kind: 'festival_post', id: t.id }} />}
                    </div>
                  </li>
                ))}
              </ul>
              {shown.length < all.length && <button type="button" className="festival-quiet" onClick={() => setOpen((o) => new Set([...Array.from(o), id]))}>Show all {all.length}</button>}
            </div>
          );
        })
      )}
      {tips !== null && tips.length > 0 && <p className="festival-muted">Tips are written by people here. Check anything important with the {kind === 'show' ? 'venue' : 'festival itself'}.</p>}
    </section>
  );
}

interface Act {
  artist: string;
  stage: string;
  url: string;
}

/** Who played on the days that have been, from setlist.fm; before that, who Ticketmaster says will. */
function Lineup({ festival, announced }: { festival: PageFacts; announced: string[] }) {
  const today = new Date().toISOString().slice(0, 10);
  const days: string[] = [];
  for (let t = Date.parse(`${festival.start_date}T00:00:00Z`); days.length < 31; t += 86400000) {
    const date = new Date(t).toISOString().slice(0, 10);
    if (date > festival.end_date || date > today) break;
    days.push(date);
  }
  const [picked, setPicked] = useState(days[0] ?? '');
  const [byDay, setByDay] = useState<Record<string, { artists: Act[]; available: boolean }>>({});
  const openBand = useOpenBand();
  const known = byDay[picked];

  useEffect(() => {
    if (!picked || known) return;
    let cancelled = false;
    api
      .get<{ artists: Act[]; available: boolean }>('festival-page/lineup/', { params: { id: festival.id, date: picked } })
      .then(({ data }) => data)
      .catch(() => ({ artists: [], available: false }))
      .then((day) => !cancelled && setByDay((d) => ({ ...d, [picked]: day })));
    return () => {
      cancelled = true;
    };
  }, [festival.id, picked, known]);

  const chip = (artist: string, stage = '') => (
    <li key={artist}><button type="button" className="glass" onClick={() => openBand?.(artist)}>{artist}{stage && <small>{stage}</small>}</button></li>
  );

  return (
    <section className="band-panel festival-lineup">
      <div className="festival-panel-head"><h2>{days.length ? 'Who played' : 'Line-up'}</h2></div>
      {days.length === 0 ? (
        announced.length > 0 ? (
          <>
            <ul className="festival-acts">{announced.map((a) => chip(a))}</ul>
            <p className="festival-muted">As listed on Ticketmaster so far. There may be more to come.</p>
          </>
        ) : <SheetEmpty icon={<FontAwesomeIcon icon={faMusic} />}>We don’t have a line-up yet. Once the festival starts, each day’s artists show here.</SheetEmpty>
      ) : (
        <>
          {days.length > 1 && (
            <div className="festival-choices" role="group" aria-label="Day">
              {days.map((d) => <button key={d} type="button" className={d === picked ? 'active' : ''} aria-pressed={d === picked} onClick={() => setPicked(d)}>{utc(d, { weekday: 'short', month: 'short', day: 'numeric' })}</button>)}
            </div>
          )}
          {!known ? <Notice tone="busy">Looking up who played…</Notice>
            : known.artists.length > 0 ? (
              <>
                <ul className="festival-acts">{known.artists.map((a) => chip(a.artist, a.stage))}</ul>
                <p className="sheet-source"><a href={known.artists[0].url || 'https://www.setlist.fm/'} target="_blank" rel="noopener noreferrer">From setlist.fm <FontAwesomeIcon icon={faArrowUpRightFromSquare} /></a></p>
              </>
            ) : <SheetEmpty icon={<FontAwesomeIcon icon={faMusic} />}>{known.available ? 'setlist.fm doesn’t list anyone at this festival that day. If that seems wrong, check the dates and place on your stub.' : 'The line-up isn’t available right now.'}</SheetEmpty>}
        </>
      )}
    </section>
  );
}
