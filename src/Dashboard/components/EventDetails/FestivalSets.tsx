import { FormEvent, useEffect, useState } from 'react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faArrowUpRightFromSquare, faCheck, faChevronRight, faMusic, faPlus } from '@fortawesome/free-solid-svg-icons';
import { Notice, SheetEmpty } from '../../../CrowdNote/Message';
import { api } from '../../../api';
import { Festival } from '../Festivals';
import { CoverImage, daysFromToday, invalidateList } from '../EventTile';
import { Avatar, Person } from '../People';
import { Stars } from '../StarRating';
import { useOpenEvent } from './openEvent';
import type { SeenArtist } from './StubPanels';
import { SheetSection, dayCount } from './EventSheet';
import './css/FestivalSets.css';

/** An artist you saw at the festival: one of your concerts. */
interface FestivalSet {
  id: number;
  artist: string;
  /** YYYY-MM-DD */
  date: string;
  stage: string;
  cover_img: string;
  rating: number | null;
}

/** An artist picked but not saved yet. */
interface NewSet {
  artist: string;
  date: string;
  stage: string;
  /** Their photo, looked up as soon as they're picked. */
  cover: Promise<string>;
}

interface LineupArtist {
  artist: string;
  stage: string;
  url: string;
  /** At the festival itself, rather than somewhere else in town that day. */
  here: boolean;
}

type Day = LineupArtist[] | 'loading' | 'failed';

const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

/** ["2024-08-02", "2024-08-03", ...] */
function festivalDays(start: string, end: string): string[] {
  const first = Date.parse(`${start}T00:00:00Z`);
  if (Number.isNaN(first)) return [];
  return Array.from({ length: Math.min(31, dayCount(start, end)) }, (_, i) => new Date(first + i * 86400000).toISOString().slice(0, 10));
}

/** "Fri, Aug 2" */
const dayLabel = (date: string) =>
  new Date(`${date}T00:00:00Z`).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' });

const findPhoto = (artist: string) =>
  api
    .get<{ url: string | null }>('artist-image/', { params: { artist } })
    .then(({ data }) => data.url ?? '')
    .catch(() => '');

interface FriendSaw extends Person {
  saw?: SeenArtist[];
}

interface Props {
  festival: Festival;
  /** The friends on this festival, with the artists they saw. */
  friends: FriendSaw[];
  /** Told how many artists there are, whenever that changes. */
  onCount: (count: number) => void;
  onSaved: () => void;
}

/** The artists you saw at a festival, each a concert stub of its own, and picking them from who played (from setlist.fm). */
export function FestivalSets({ festival, friends, onCount, onSaved }: Props) {
  const [sets, setSets] = useState<FestivalSet[] | null>(null); // null while loading
  const [failed, setFailed] = useState(false);
  const [picking, setPicking] = useState(false);
  const openEvent = useOpenEvent();
  const started = (daysFromToday(festival.start_date) ?? 1) <= 0;

  useEffect(() => {
    let cancelled = false;
    api
      .get<{ sets: FestivalSet[] }>('festival/sets/', { params: { id: festival.id } })
      .then(({ data }) => !cancelled && setSets(data.sets))
      .catch((error) => {
        console.error(error);
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [festival.id]);

  const count = sets?.length ?? 0;
  useEffect(() => onCount(count), [count, onCount]);

  const saved = (now: FestivalSet[]) => {
    setSets(now);
    setPicking(false);
    onSaved();
    invalidateList('concerts/'); // the home page has stubs to add or take off
  };

  const days = Array.from(new Set((sets ?? []).map((s) => s.date)));

  return (
    <SheetSection title="Artists you saw" tab="artists" badge={count ? String(count) : undefined}>
      {failed ? (
        <SheetEmpty icon={<FontAwesomeIcon icon={faMusic} />}>Couldn't load your artists. Try reopening this festival.</SheetEmpty>
      ) : sets === null ? (
        <div className="lineup-loading" aria-label="Loading your artists"><span /><span /><span /></div>
      ) : picking ? (
        <LineupPicker festival={festival} friends={friends} sets={sets} onCancel={() => setPicking(false)} onSaved={saved} />
      ) : (
        <>
          {days.map((day) => (
            <div key={day} className="lineup-group">
              {days.length > 1 && <h4>{dayLabel(day)}</h4>}
              <ul className="lineup-stubs">
                {sets.filter((s) => s.date === day).map((s) => (
                  <li key={s.id}>
                    <button type="button" className="lineup-stub" onClick={() => openEvent?.({ kind: 'concert', id: s.id, date: s.date })}>
                      <span className="lineup-photo">{s.cover_img && <CoverImage className="lineup-cover" src={s.cover_img} size="tile" eager />}</span>
                      <span className="lineup-stub-text">
                        <strong>{s.artist}</strong>
                        {s.stage && <span>{s.stage}</span>}
                      </span>
                      {s.rating !== null ? <Stars value={s.rating} /> : (daysFromToday(s.date) ?? 0) < 0 && <span className="lineup-rate">Rate</span>}
                      <FontAwesomeIcon icon={faChevronRight} />
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ))}
          {!started && count === 0 ? (
            <SheetEmpty icon={<FontAwesomeIcon icon={faMusic} />}>Once it starts, you can pick the artists you saw here.</SheetEmpty>
          ) : (
            <>
              {count === 0 && <p className="lineup-note">Each one gets its own concert stub, so you can rate them.</p>}
              <button type="button" className={`glass lineup-open${count ? '' : ' glass-primary'}`} onClick={() => setPicking(true)}>
                <FontAwesomeIcon icon={faPlus} /> {count ? 'Add or remove artists' : 'Pick the artists you saw'}
              </button>
            </>
          )}
        </>
      )}
    </SheetSection>
  );
}

const Source = () => (
  <p className="sheet-source">
    <a href="https://www.setlist.fm/" target="_blank" rel="noopener noreferrer">Who played: setlist.fm <FontAwesomeIcon icon={faArrowUpRightFromSquare} /></a>
  </p>
);

interface PickerProps {
  festival: Festival;
  friends: FriendSaw[];
  sets: FestivalSet[];
  onCancel: () => void;
  onSaved: (sets: FestivalSet[]) => void;
}

function LineupPicker({ festival, friends, sets, onCancel, onSaved }: PickerProps) {
  const days = festivalDays(festival.start_date, festival.end_date).filter((d) => (daysFromToday(d) ?? 1) <= 0);
  const [day, setDay] = useState(days[0] ?? '');
  const [lineups, setLineups] = useState<Record<string, Day>>({});
  const [added, setAdded] = useState<NewSet[]>([]);
  const [removed, setRemoved] = useState<FestivalSet[]>([]);
  const [confirming, setConfirming] = useState(false);
  const [search, setSearch] = useState('');
  const [showElsewhere, setShowElsewhere] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const lineup = lineups[day];

  useEffect(() => {
    if (!day || lineup !== undefined) return;
    setLineups((all) => ({ ...all, [day]: 'loading' }));
    api
      .get<{ artists: LineupArtist[]; available: boolean }>('festival/lineup/', { params: { id: festival.id, date: day } })
      .then(({ data }) => setLineups((all) => ({ ...all, [day]: data.available ? data.artists : 'failed' })))
      .catch((e) => {
        console.error(e);
        setLineups((all) => ({ ...all, [day]: 'failed' }));
      });
  }, [day, lineup, festival.id]);

  // the same artist can play two days, so a pick is an artist on a day
  const picked: { artist: string; date: string }[] = [...sets.filter((x) => !removed.includes(x)), ...added];
  const isPicked = (artist: string) => picked.some((p) => p.date === day && same(p.artist, artist));
  const toggle = (artist: string, date: string, stage: string) => {
    const is = (p: { artist: string; date: string }) => p.date === date && same(p.artist, artist);
    const old = sets.find(is);
    setConfirming(false);
    if (old) setRemoved((all) => (all.includes(old) ? all.filter((x) => x !== old) : [...all, old]));
    else if (added.some(is)) setAdded((all) => all.filter((x) => !is(x)));
    else setAdded((all) => [...all, { artist, date, stage, cover: findPhoto(artist) }]);
  };

  // "the same as Sam": the artists a friend saw that you haven't picked
  const fromFriends = friends
    .map((f) => ({ friend: f, missing: (f.saw ?? []).filter((a) => days.includes(a.date) && !picked.some((p) => p.date === a.date && same(p.artist, a.artist))) }))
    .filter((f) => f.missing.length > 0);
  const addAll = (missing: SeenArtist[]) => {
    setConfirming(false);
    const old = sets.filter((x) => removed.includes(x) && missing.some((a) => a.date === x.date && same(a.artist, x.artist)));
    setRemoved((all) => all.filter((x) => !old.includes(x)));
    const fresh = missing.filter((a) => !old.some((x) => a.date === x.date && same(a.artist, x.artist)));
    setAdded((all) => [...all, ...fresh.map((a) => ({ artist: a.artist, date: a.date, stage: a.stage, cover: Promise.resolve(a.cover_img) }))]);
  };

  const typed = search.trim();
  const artists = Array.isArray(lineup) ? lineup : [];
  const matches = artists.filter((a) => a.artist.toLowerCase().includes(typed.toLowerCase()));
  const here = matches.filter((a) => a.here);
  const elsewhere = matches.filter((a) => !a.here);
  const stages = Array.from(new Set(here.map((a) => a.stage))).sort((a, b) => a.localeCompare(b));
  // picked but not in the line-up: typed in, or no longer on setlist.fm
  const others = picked.filter((p) => (p.date === day && Array.isArray(lineup) && !artists.some((a) => same(a.artist, p.artist))) || (p.date === day && lineup === 'failed') || !days.includes(p.date));
  const canAdd = typed !== '' && !artists.some((a) => same(a.artist, typed)) && !isPicked(typed);

  const add = (event: FormEvent) => {
    event.preventDefault();
    const known = artists.find((a) => same(a.artist, typed));
    if (known ? !isPicked(known.artist) : canAdd) {
      toggle(known?.artist ?? typed, day, known?.stage ?? '');
    }
    if (typed) setSearch('');
  };

  const save = async () => {
    if (removed.length > 0 && !confirming) {
      setConfirming(true);
      return;
    }
    setSaving(true);
    setError('');
    try {
      const add = await Promise.all(added.map(async ({ cover, ...set }) => ({ ...set, cover_img: await cover })));
      const { data } = await api.post<{ sets: FestivalSet[] }>('festival/sets/', { add, remove: removed.map((x) => x.id) }, { params: { id: festival.id } });
      onSaved(data.sets);
    } catch (e: any) {
      console.error(e);
      setSaving(false);
      setError(e.response?.data?.message ?? "Couldn't save. Please try again.");
    }
  };

  const chip = (a: LineupArtist) => (
    <Chip key={a.artist} label={a.artist} on={isPicked(a.artist)} onClick={() => toggle(a.artist, day, a.stage)} />
  );

  return (
    <div className="lineup-picker">
      {fromFriends.length > 0 && (
        <div className="lineup-same">
          {fromFriends.map(({ friend, missing }) => (
            <button key={friend.username} type="button" className="lineup-chip" onClick={() => addAll(missing)}>
              <Avatar person={friend} size={22} />
              {missing.length === friend.saw?.length ? `Same artists as ${friend.fname} (${missing.length})` : `Add ${missing.length} more ${friend.fname} saw`}
            </button>
          ))}
        </div>
      )}
      {days.length > 1 && (
        <div className="lineup-days" role="group" aria-label="Day">
          {days.map((d) => {
            const count = picked.filter((p) => p.date === d).length;
            return (
              <button key={d} type="button" aria-pressed={d === day} className={`lineup-day${d === day ? ' on' : ''}`} onClick={() => { setDay(d); setShowElsewhere(false); }}>
                {dayLabel(d)}{count > 0 && <span>{count}</span>}
              </button>
            );
          })}
        </div>
      )}

      <form className="lineup-search" onSubmit={add}>
        <input className="glass-input" value={search} maxLength={200} onChange={(e) => setSearch(e.target.value)} placeholder="Find or add an artist" aria-label="Find or add an artist" />
        {canAdd && <button type="submit" className="glass"><FontAwesomeIcon icon={faPlus} /> Add</button>}
      </form>

      {lineup === undefined || lineup === 'loading' ? (
        <>
          <Notice tone="busy" className="lineup-notice">Finding out who played. A big festival can take a few seconds.</Notice>
          <div className="lineup-loading" aria-hidden="true"><span /><span /><span /><span /><span /></div>
        </>
      ) : lineup === 'failed' ? (
        <SheetEmpty icon={<FontAwesomeIcon icon={faMusic} />} role="status">
          setlist.fm isn't answering right now. You can type artists in above, or{' '}
          <button type="button" onClick={() => setLineups(({ [day]: _, ...rest }) => rest)}>try again</button>.
        </SheetEmpty>
      ) : lineup.length === 0 ? (
        <SheetEmpty icon={<FontAwesomeIcon icon={faMusic} />} role="status">
          setlist.fm has no one listed in {festival.location || 'this place'} that day. Check the festival's location and dates, or type artists in above.
        </SheetEmpty>
      ) : (
        <div className="lineup-list">
          {stages.map((stage) => (
            <div key={stage} className="lineup-group">
              <h4>{stage || 'Stage not listed'}</h4>
              <div className="lineup-chips">{here.filter((a) => a.stage === stage).map(chip)}</div>
            </div>
          ))}
          {stages.length === 0 && !typed && (
            <SheetEmpty icon={<FontAwesomeIcon icon={faMusic} />} role="status">
              None of the shows setlist.fm lists that day look like they were at this festival. Check its dates and location, or type artists in above.
            </SheetEmpty>
          )}
          {elsewhere.length > 0 && (typed || showElsewhere ? (
            <div className="lineup-group">
              <h4>Elsewhere in town that day</h4>
              <div className="lineup-chips">{elsewhere.map(chip)}</div>
            </div>
          ) : (
            <button type="button" className="lineup-more" onClick={() => setShowElsewhere(true)}>
              {stages.length ? 'Missing someone? Show' : 'Show'} {elsewhere.length} {stages.length ? 'more ' : ''}who played in town that day
            </button>
          ))}
          {matches.length === 0 && <SheetEmpty icon={<FontAwesomeIcon icon={faMusic} />}>No one by that name is listed that day.</SheetEmpty>}
        </div>
      )}

      {others.length > 0 && (
        <div className="lineup-group">
          <h4>Also picked</h4>
          <div className="lineup-chips">{others.map((p) => <Chip key={p.date + p.artist} label={p.artist} on onClick={() => toggle(p.artist, p.date, '')} />)}</div>
        </div>
      )}
      {artists.length > 0 && <Source />}

      {error && <Notice className="lineup-error">{error}</Notice>}
      <div className="lineup-actions">
        {confirming && (
          <p role="alert">
            Delete your {removed.map((x) => x.artist).join(', ')} stub{removed.length === 1 ? '' : 's'}? Any ratings, photos and comments you added go too.
          </p>
        )}
        <button type="button" className="glass" onClick={confirming ? () => setConfirming(false) : onCancel} disabled={saving}>{confirming ? 'Go back' : 'Cancel'}</button>
        <button type="button" className={`glass ${confirming ? 'glass-danger' : 'glass-primary'}`} onClick={save} disabled={saving || added.length + removed.length === 0}>
          {saving ? 'Saving…' : confirming ? 'Delete and save' : removed.length === 0 && added.length > 0 ? `Add ${added.length} stub${added.length === 1 ? '' : 's'}` : 'Save'}
        </button>
      </div>
    </div>
  );
}

function Chip({ label, on, onClick }: { label: string; on: boolean; onClick: () => void }) {
  return (
    <button type="button" className={`lineup-chip${on ? ' on' : ''}`} aria-pressed={on} onClick={onClick}>
      {on && <FontAwesomeIcon icon={faCheck} />}{label}
    </button>
  );
}
