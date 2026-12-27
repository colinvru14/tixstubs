import { useState } from "react";
import { faFootball } from "@fortawesome/free-solid-svg-icons";
import { EmptyState, Notice } from '../../../../../CrowdNote/Message';
import { api } from "../../../../../api";
import { useSetlistFmImport } from '../../../../../auth';
import { ImportDone } from "./ImportDone";
import { ImportProgress } from "./ImportProgress";
import { OrderRow, mergeOrders, parseOrders } from "./parseOrders";
import { CoverImage } from '../../../EventTile/CoverImage';
import './css/ImportOrders.css';

type Kind = 'concert' | 'festival' | 'sport' | 'other';

interface FoundEvent {
  kind: Kind;
  name: string;
  date: string;
  end_date: string;
  location: string;
  cover_img: string;
  shared_with: string[]; // the other headliners of a co-headlined show, each added as its own concert
  duplicate: boolean;
  /** Its page on setlist.fm, for shows from there. */
  url?: string;
}

/** A page of what someone marked as attended on setlist.fm. */
interface AttendedPage {
  username: string;
  url: string;
  pages: number;
  total: number;
  events: FoundEvent[];
}

interface Row extends FoundEvent {
  checked: boolean;
}

type Step = 'start' | 'reading' | 'review' | 'saving' | 'done';

const BATCH = 10; // must match IMPORT_BATCH in api/import-orders/index.php

const BADGES: Record<Kind, string> = { concert: '', festival: 'Festival', sport: '', other: 'Not music?' };

function formatDate(iso: string) {
  return new Date(iso + 'T00:00:00Z').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
}

/** ["A"] → "A", ["A", "B"] → "A & B", ["A", "B", "C"] → "A, B & C" */
function listNames(names: string[]) {
  return names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} & ${names[names.length - 1]}`;
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** The sports that were left out, by name, in case a show was taken for one. */
function LeftOut({ sports }: { sports: Row[] }) {
  if (!sports.length) return null;
  return (
    <details className="import-orders-left-out">
      <summary>{plural(sports.length, 'sports event')} left out</summary>
      <ul>
        {sports.map((s, i) => <li key={i}>{s.name} <span>{formatDate(s.date)}</span></li>)}
      </ul>
      <p>Is one of these a concert? You can add it by hand.</p>
    </details>
  );
}

/**
 * One-time backfill from order-history pages saved as PDFs (or their text pasted): Ticketmaster's
 * "My Tickets → Past Events" and StubHub's "Orders", several files at once if need be. The browser
 * reads the files; only each event's title, date, venue and city go to our API, which finds the
 * artist, photo and city. Then the person ticks what to add; anything already added is left unticked,
 * and sports can't be added at all.
 *
 * Or from setlist.fm: the shows someone marked as attended there, by their username. Same list to tick.
 */
export function ImportOrders() {
  const [step, setStep] = useState<Step>('start');
  const [rows, setRows] = useState<Row[]>([]);
  const [sports, setSports] = useState<Row[]>([]); // left out: CrowdNote is for music
  const [photos, setPhotos] = useState<string[]>([]);
  const [progress, setProgress] = useState({ done: 0, total: 0 });
  const [error, setError] = useState('');
  const [setlistError, setSetlistError] = useState('');
  const [partial, setPartial] = useState(false);
  const [pasteOpen, setPasteOpen] = useState(false);
  const [pasted, setPasted] = useState('');
  const [result, setResult] = useState({ concerts: 0, festivals: 0, failed: [] as string[] });

  const setlistFm = useSetlistFmImport();
  const [username, setUsername] = useState('');
  const [source, setSource] = useState<{ username: string; url: string } | null>(null); // set when they're from setlist.fm

  const fromSetlistFm = async (event: React.FormEvent) => {
    event.preventDefault();
    setSetlistError('');
    setError('');
    setStep('reading');
    setProgress({ done: 0, total: 0 });
    setPhotos([]);
    const found: Row[] = [];
    try {
      for (let page = 1, pages = 1; page <= pages; page++) {
        const { data } = await api.post<AttendedPage>('import-setlistfm/', { username, page });
        if (page === 1) {
          pages = data.pages;
          setSource({ username: data.username, url: data.url });
        }
        for (const e of data.events) {
          const same = found.some((f) => f.date === e.date && f.name.toLowerCase() === e.name.toLowerCase());
          if (!same) found.push({ ...e, checked: !e.duplicate });
        }
        setPhotos(Array.from(new Set(found.map((f) => f.cover_img).filter(Boolean))));
        setProgress({ done: Math.min(page * 20, data.total), total: data.total });
      }
    } catch (err: any) {
      if (!found.length) {
        setStep('start');
        setSetlistError(err.response?.data?.message ?? 'Couldn’t reach setlist.fm. Please try again.');
        return;
      }
      setPartial(true); // what was found before it stopped is still worth adding
    }
    if (!found.length) {
      setStep('start');
      setSetlistError('No shows are marked as attended on that page yet. On setlist.fm, press “I was there” on the shows you’ve been to.');
      return;
    }
    setRows(found);
    setSports([]);
    setStep('review');
  };

  const lookUp = async (orders: OrderRow[]) => {
    if (!orders.length) {
      setStep('start');
      setError("We couldn't find any events in that. Make sure it's the Past Events page on Ticketmaster or the Orders page on StubHub.");
      return;
    }
    setProgress({ done: 0, total: orders.length });
    setPhotos([]);
    const found: Row[] = [];
    try {
      for (let i = 0; i < orders.length; i += BATCH) {
        const { data } = await api.post<{ events: FoundEvent[] }>('import-orders/', { events: orders.slice(i, i + BATCH) });
        for (const e of data.events) {
          // The same show from two sites (or two pages) is listed once.
          const same = found.some((f) => f.kind === e.kind && f.date === e.date && f.name.toLowerCase() === e.name.toLowerCase());
          if (!same) found.push({ ...e, checked: (e.kind === 'concert' || e.kind === 'festival') && !e.duplicate });
        }
        setPhotos(Array.from(new Set(found.map((f) => f.cover_img).filter(Boolean))));
        setProgress({ done: Math.min(i + BATCH, orders.length), total: orders.length });
      }
    } catch (err: any) {
      setStep('start');
      setError(err.response?.data?.message ?? "Couldn't look up your events. Please try again.");
      return;
    }
    setRows(found.filter((r) => r.kind !== 'sport'));
    setSports(found.filter((r) => r.kind === 'sport'));
    setStep('review');
  };

  const handleFiles = async (files: FileList | null) => {
    if (!files?.length) return;
    setError('');
    setSource(null);
    setUsername('');
    setStep('reading');
    setProgress({ done: 0, total: 0 });
    const lists: OrderRow[][] = [];
    try {
      const { pdfText } = await import('./pdfText');
      for (const file of Array.from(files)) {
        lists.push(parseOrders(await pdfText(file)));
      }
    } catch (err) {
      console.error(err);
      setStep('start');
      setError("Couldn't read that file. Upload the PDF you saved from your order history page.");
      return;
    }
    await lookUp(mergeOrders(lists));
  };

  const handlePaste = async () => {
    setError('');
    setSource(null);
    setUsername('');
    setStep('reading');
    await lookUp(parseOrders(pasted));
  };

  const select = (which: 'music' | 'all' | 'none') => {
    setRows((rs) => rs.map((r) => ({
      ...r,
      checked: which === 'all' ? !r.duplicate : which === 'music' ? (r.kind === 'concert' || r.kind === 'festival') && !r.duplicate : false,
    })));
  };

  const toggle = (index: number) => {
    setRows((rs) => rs.map((r, i) => (i === index ? { ...r, checked: !r.checked } : r)));
  };

  const save = async () => {
    const chosen = rows.filter((r) => r.checked);
    setStep('saving');
    setProgress({ done: 0, total: chosen.length });
    setPhotos([]);
    const done = { concerts: 0, festivals: 0, failed: [] as string[] };
    for (let i = 0; i < chosen.length; i++) {
      const r = chosen[i];
      try {
        if (r.kind === 'festival') {
          await api.post('festivals/', { festival: r.name, start_date: r.date, end_date: r.end_date, location: r.location, cover_img: r.cover_img });
          done.festivals++;
        } else {
          await api.post('concerts/', { artist: r.name, shared_with: listNames(r.shared_with), date: r.date, location: r.location, cover_img: r.cover_img });
          done.concerts++;
        }
        if (r.cover_img) setPhotos((p) => [...p, r.cover_img]);
      } catch (err) {
        console.error(err);
        done.failed.push(`${r.name} (${formatDate(r.date)})`);
      }
      setProgress({ done: i + 1, total: chosen.length });
    }
    setResult(done);
    setStep('done');
  };

  /** Back to the start, for another file or site. */
  const again = () => {
    setStep('start');
    setRows([]);
    setSports([]);
    setPhotos([]);
    setProgress({ done: 0, total: 0 });
    setError('');
    setSetlistError('');
    setPartial(false);
    setPasted('');
    setPasteOpen(false);
    window.scrollTo(0, 0);
  };

  const checkedCount = rows.filter((r) => r.checked).length;
  const counts = rows.reduce((c, r) => ({ ...c, [r.kind]: (c[r.kind] ?? 0) + 1 }), {} as Partial<Record<Kind, number>>);

  return (
    <div className="import-orders">

      {step === 'start' && (
        <>
        {setlistFm && (
        <form className="import-orders-start import-setlistfm glass-panel" onSubmit={fromSetlistFm}>
          <h2>From setlist.fm <span className="import-beta">Beta</span></h2>
          <p>Every show you’ve marked as attended. We only need your username: that list is public, so there’s nothing to log in to.</p>
          <div className="import-setlistfm-row">
            <input
              className="glass-input" value={username} onChange={(e) => setUsername(e.target.value)} placeholder="Your setlist.fm username"
              aria-label="Your setlist.fm username, or the link to your page" autoCapitalize="none" autoCorrect="off" spellCheck={false} maxLength={200}
            />
            <button type="submit" className="import-orders-primary glass glass-primary" disabled={!username.trim()}>Find my shows</button>
          </div>
          {setlistError && <Notice className="import-orders-error">{setlistError}</Notice>}
        </form>
        )}
        <div className="import-orders-start glass-panel">
          {setlistFm && <h2>From Ticketmaster or StubHub</h2>}
          <ol>
            <li>
              Sign in and open your order history:
              <ul>
                <li><strong>Ticketmaster:</strong> My Account → My Tickets → Past Events. Scroll to the bottom so every order has loaded.</li>
                <li><strong>StubHub:</strong> My Tickets → Orders → Past. If your orders run to more than one page, save each page.</li>
              </ul>
            </li>
            <li>Print the page (<kbd>⌘P</kbd> or <kbd>Ctrl+P</kbd>) and choose <strong>Save as PDF</strong>.</li>
            <li>
              Upload the PDFs here, from both sites at once if you like. Shows you've already added are skipped.
              The files are read on your device: only each event's name, date and venue are looked up.
            </li>
          </ol>
          <label className="import-orders-file">
            <input type="file" accept="application/pdf,.pdf" multiple onChange={(e) => handleFiles(e.target.files)} />
            <span className="glass glass-primary">Choose PDFs</span>
          </label>
          {error && <Notice className="import-orders-error">{error}</Notice>}
          <button type="button" className="import-orders-link" onClick={() => setPasteOpen(!pasteOpen)}>
            {pasteOpen ? 'Hide' : 'No PDF? Paste the page text instead'}
          </button>
          {pasteOpen && (
            <div className="import-orders-paste">
              <textarea
                className="glass-input"
                rows={8}
                placeholder="On your order history page, select everything (⌘A or Ctrl+A), copy, and paste it here."
                value={pasted}
                onChange={(e) => setPasted(e.target.value)}
              />
              <button type="button" className="import-orders-primary glass glass-primary" onClick={handlePaste} disabled={!pasted.trim()}>Find my events</button>
            </div>
          )}
          <p className="import-orders-fineprint">
            Ticketmaster only shows orders from about the last five years. For older ones, request a copy of your
            data from Ticketmaster's privacy page.
          </p>
        </div>
        </>
      )}

      {step === 'reading' && (
        <ImportProgress
          title={progress.total ? 'Finding your shows' : source || username ? 'Asking setlist.fm' : 'Reading your orders'}
          detail={progress.total ? `Looked up ${progress.done} of ${plural(progress.total, 'event')}` : 'This only takes a moment'}
          {...progress}
          photos={photos}
        />
      )}

      {step === 'review' && rows.length === 0 && (
        <>
          <EmptyState icon={faFootball} title="Only sports in there" role="status">
            CrowdNote is for concerts and festivals.
            <button type="button" className="glass glass-primary empty-action" onClick={again}>Try another file</button>
          </EmptyState>
          <LeftOut sports={sports} />
        </>
      )}

      {step === 'review' && rows.length > 0 && (
        <>
          <h2 className="import-orders-found">Found {plural(rows.length, 'event')}</h2>
          {[counts.concert, counts.festival, counts.other].filter(Boolean).length > 1 && (
            <ul className="import-orders-counts">
              {counts.concert ? <li>{plural(counts.concert, 'concert')}</li> : null}
              {counts.festival ? <li>{plural(counts.festival, 'festival')}</li> : null}
              {counts.other ? <li>{counts.other} other</li> : null}
            </ul>
          )}
          <p className="import-orders-summary">
            {counts.other ? 'Concerts and festivals are ticked. Tick anything else you want to keep.' : 'Untick anything you don’t want to add.'}
          </p>
          {partial && <Notice tone="check" className="import-orders-error">setlist.fm stopped answering partway, so this isn’t all of them. Add these, then import again later for the rest.</Notice>}
          {source && (
            <p className="import-orders-source">
              Source: <a href={source.url} target="_blank" rel="noopener noreferrer">{source.username}’s shows on setlist.fm</a>. Artists you saw at a festival are listed one by one.
            </p>
          )}
          <div className="import-orders-select">
            Select: {counts.other ? <button type="button" className="glass" onClick={() => select('music')}>Music only</button> : null}
            <button type="button" className="glass" onClick={() => select('all')}>All</button>
            <button type="button" className="glass" onClick={() => select('none')}>None</button>
          </div>
          <ul className="import-orders-list">
            {rows.map((r, i) => (
              <li key={`${r.name}|${r.date}|${i}`} className={r.checked ? 'checked' : ''}>
                <label>
                  <input type="checkbox" className="glass-check" checked={r.checked} onChange={() => toggle(i)} />
                  <span className="import-orders-thumb"><CoverImage src={r.cover_img} size="tile" className="import-photo" /></span>
                  <span className="import-orders-text">
                    <span className="import-orders-name">{r.name}</span>
                    <span className="import-orders-meta">
                      {formatDate(r.date)}{r.end_date !== r.date ? ` – ${formatDate(r.end_date)}` : ''}
                      {r.location ? ` · ${r.location}` : ''}
                      {r.url && <> · <a href={r.url} target="_blank" rel="noopener noreferrer">setlist.fm</a></>}
                    </span>
                    {r.shared_with.length > 0 && (
                      <span className="import-orders-meta">Shared bill with {listNames(r.shared_with)}</span>
                    )}
                    {r.duplicate && <span className="import-orders-badge dup">Already added</span>}
                    {!r.duplicate && BADGES[r.kind] && <span className={`import-orders-badge ${r.kind}`}>{BADGES[r.kind]}</span>}
                  </span>
                </label>
              </li>
            ))}
          </ul>
          <LeftOut sports={sports} />
          <div className="import-orders-actions">
            <button type="button" className="import-orders-primary glass glass-primary" onClick={save} disabled={!checkedCount}>
              Add {plural(checkedCount, 'event')}
            </button>
          </div>
        </>
      )}

      {step === 'saving' && (
        <ImportProgress
          title="Adding your shows"
          detail={`Added ${progress.done} of ${progress.total}`}
          {...progress}
          photos={photos}
        />
      )}

      {step === 'done' && (
        <ImportDone concerts={result.concerts} festivals={result.festivals} failed={result.failed} photos={photos} onAgain={again} />
      )}
    </div>
  );
}
