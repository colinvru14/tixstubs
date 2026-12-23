import { useState } from "react";
import { api } from "../../../../../api";
import { ImportProgress } from "./ImportProgress";
import { OrderRow, mergeOrders, parseOrders } from "./parseOrders";
import './css/ImportOrders.css';

type Kind = 'concert' | 'festival' | 'sport' | 'other';

interface FoundEvent {
  kind: Kind;
  name: string;
  date: string;
  end_date: string;
  location: string;
  cover_img: string;
  thumb: string;
  shared_with: string[]; // the other headliners of a co-headlined show, each added as its own concert
  duplicate: boolean;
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
 */
export function ImportOrders() {
  const [step, setStep] = useState<Step>('start');
  const [rows, setRows] = useState<Row[]>([]);
  const [sports, setSports] = useState<Row[]>([]); // left out: CrowdNote is for music
  const [photos, setPhotos] = useState<string[]>([]);
  const [progress, setProgress] = useState({ done: 0, total: 0 });
  const [error, setError] = useState('');
  const [pasteOpen, setPasteOpen] = useState(false);
  const [pasted, setPasted] = useState('');
  const [result, setResult] = useState({ concerts: 0, festivals: 0, failed: [] as string[] });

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
        setPhotos(Array.from(new Set(found.map((f) => f.thumb).filter(Boolean))));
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
      } catch (err) {
        console.error(err);
        done.failed.push(`${r.name} (${formatDate(r.date)})`);
      }
      if (r.thumb) setPhotos((p) => [...p, r.thumb]);
      setProgress({ done: i + 1, total: chosen.length });
    }
    setResult(done);
    setStep('done');
  };

  const checkedCount = rows.filter((r) => r.checked).length;
  const counts = rows.reduce((c, r) => ({ ...c, [r.kind]: (c[r.kind] ?? 0) + 1 }), {} as Partial<Record<Kind, number>>);

  return (
    <div className="import-orders">

      {step === 'start' && (
        <div className="import-orders-start glass-panel">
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
          {error && <p className="import-orders-error" role="alert">{error}</p>}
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
      )}

      {step === 'reading' && (
        <ImportProgress
          title={progress.total ? 'Finding your shows' : 'Reading your orders'}
          detail={progress.total ? `Looked up ${progress.done} of ${plural(progress.total, 'event')}` : 'This only takes a moment'}
          {...progress}
          photos={photos}
        />
      )}

      {step === 'review' && rows.length === 0 && (
        <div className="import-orders-start glass-panel">
          <p className="import-orders-summary">There are only sports events in there, and CrowdNote is for concerts and festivals.</p>
          <button type="button" className="import-orders-primary glass glass-primary" onClick={() => setStep('start')}>Try another file</button>
          <LeftOut sports={sports} />
        </div>
      )}

      {step === 'review' && rows.length > 0 && (
        <>
          <p className="import-orders-summary">
            Found {plural(rows.length, 'event')}: {plural(counts.concert ?? 0, 'concert')}, {plural(counts.festival ?? 0, 'festival')}
            {counts.other ? `, ${counts.other} other` : ''}.
            {counts.other ? ' Concerts and festivals are ticked; tick anything else you want to keep.' : ' Untick anything you don’t want to add.'}
          </p>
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
                  <span className="import-orders-thumb" style={r.thumb ? { backgroundImage: `url(${r.thumb})` } : undefined} />
                  <span className="import-orders-text">
                    <span className="import-orders-name">{r.name}</span>
                    <span className="import-orders-meta">
                      {formatDate(r.date)}{r.end_date !== r.date ? ` – ${formatDate(r.end_date)}` : ''}
                      {r.location ? ` · ${r.location}` : ''}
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
        <div className="import-orders-done">
          <p>
            Added {plural(result.concerts, 'concert')}{result.festivals ? ` and ${plural(result.festivals, 'festival')}` : ''}.
          </p>
          {result.failed.length > 0 && (
            <p className="import-orders-error">Couldn't add: {result.failed.join(', ')}. You can add these by hand.</p>
          )}
          <button type="button" className="import-orders-primary glass glass-primary" onClick={() => { window.location.href = '/'; }}>See my concerts</button>
        </div>
      )}
    </div>
  );
}
