import { useCallback, useEffect, useState } from 'react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faArrowTrendDown, faArrowTrendUp, faArrowUpRightFromSquare, faChevronDown, faEyeSlash, faPlus, faTags } from '@fortawesome/free-solid-svg-icons';
import { Notice, SheetEmpty } from '../../../CrowdNote/Message';
import { api } from '../../../api';
import { PriceChart } from './PriceChart';
import { money } from './money';
import { PageFacts, problem } from './types';

interface Source {
  id: string;
  /** Who sells them. */
  name: string;
  /** Who told us. */
  by: string;
  price: number;
  with_fees: number | null;
  currency: string;
  listings: number | null;
  url: string;
  checked_at: string;
  history: { day: string; price: number }[];
}
interface Added {
  id: number;
  kind: 'paid' | 'seen';
  amount: number;
  currency: string;
  seller: string;
  day: string;
  mine: boolean;
}
interface PriceData {
  status: 'ok' | 'none' | 'down' | 'over';
  sources: Source[];
  added: Added[];
}

/** The same ids as PRICE_SELLERS in api/lib/show-pages.php. */
const SELLERS: [string, string][] = [
  ['ticketmaster', 'Ticketmaster'], ['stubhub', 'StubHub'], ['seatgeek', 'SeatGeek'], ['vividseats', 'Vivid Seats'], ['tickpick', 'TickPick'],
  ['gametime', 'Gametime'], ['venue', 'The venue'], ['friend', 'A friend or fan'], ['other', 'Somewhere else'],
];
/** Others to look at ourselves can't: their search for the artist. */
const SEARCHES: [string, string][] = [
  ['Ticketmaster', 'https://www.ticketmaster.com/search?q='], ['SeatGeek', 'https://seatgeek.com/search?search='], ['Vivid Seats', 'https://www.vividseats.com/search?searchTerm='],
  ['TickPick', 'https://www.tickpick.com/search/?q='], ['Gametime', 'https://gametime.co/search?q='],
];
const CURRENCIES = ['USD', 'CAD', 'GBP', 'EUR', 'AUD', 'NZD', 'MXN', 'JPY', 'BRL', 'SEK', 'NOK', 'DKK', 'CHF', 'PLN'];
const CURRENCY = 'crowdnote-currency';
/** What people in a country pay with, for a first guess. */
const CURRENCY_OF: Record<string, string> = { CA: 'CAD', GB: 'GBP', AU: 'AUD', NZ: 'NZD', MX: 'MXN', JP: 'JPY', BR: 'BRL', SE: 'SEK', NO: 'NOK', DK: 'DKK', CH: 'CHF', PL: 'PLN', IE: 'EUR', FR: 'EUR', DE: 'EUR', ES: 'EUR', IT: 'EUR', NL: 'EUR', BE: 'EUR', AT: 'EUR', PT: 'EUR', FI: 'EUR' };
const ADDED_SHOWN = 4;

const dayLabel = (day: string) => new Date(`${day}T00:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
/** YYYY-MM-DD where you are. */
const today = (ago = 0) => {
  const now = new Date(Date.now() - ago * 86400000);
  return new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
};
/** "just now", "27 minutes ago"; it's at most about a day old. */
const checkedAgo = (iso: string) => {
  const minutes = Math.round((Date.now() - Date.parse(iso)) / 60000);
  if (minutes < 2) return 'just now';
  if (minutes < 60) return `${minutes} minutes ago`;
  const hours = Math.round(minutes / 60);
  return `${hours} ${hours === 1 ? 'hour' : 'hours'} ago`;
};
const sellerName = (id: string) => SELLERS.find(([s]) => s === id)?.[1] ?? 'Somewhere else';
const said = (a: Added) => `${a.kind === 'paid' ? 'paid' : 'seen'}${a.seller === 'other' ? '' : `, ${sellerName(a.seller)}`}`;

/** What tickets to a show cost: the cheapest we found, how it's changed, and what people here paid. */
export function Prices({ show, over, canAdd }: { show: PageFacts; over: boolean; canAdd: boolean }) {
  const [data, setData] = useState<PriceData | null>(null);
  const [failed, setFailed] = useState(false);
  const [adding, setAdding] = useState(false);
  const [all, setAll] = useState(false);
  const [table, setTable] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(() => {
    setFailed(false);
    api.get<PriceData>('festival-page/prices/', { params: { id: show.id } }).then(({ data }) => setData(data)).catch(() => setFailed(true));
  }, [show.id]);
  useEffect(load, [load, show.location, show.start_date]);

  const saved = (added: Added[]) => setData((d) => d && { ...d, added });
  const remove = (id: number) => {
    setError('');
    api
      .delete<{ added: Added[] }>('festival-page/prices/', { params: { id: show.id, price: id } })
      .then(({ data }) => saved(data.added))
      .catch((e) => setError(problem(e, 'Couldn’t delete that. Please try again.')));
  };

  const added = data?.added ?? [];
  if (over && data && added.length === 0 && !canAdd) return null;

  const best = data?.sources[0];
  // one currency on the graph: the sellers', or the one people used most
  const counts = added.reduce<Record<string, number>>((n, a) => ({ ...n, [a.currency]: (n[a.currency] ?? 0) + 1 }), {});
  const currency = best?.currency ?? Object.keys(counts).sort((a, b) => counts[b] - counts[a])[0];
  const lines = (data?.sources ?? []).filter((s) => s.currency === currency && s.history.length > 0).map((s) => ({ id: s.id, label: `${s.name}, before fees`, points: s.history }));
  const dots = added.filter((a) => a.currency === currency).map((a) => ({ id: a.id, day: a.day, price: a.amount, label: said(a) }));
  const days = new Set([...lines.flatMap((l) => l.points.map((p) => p.day)), ...dots.map((d) => d.day)]);
  const shown = all ? added : added.slice(0, ADDED_SHOWN);

  return (
    <section className="band-panel festival-prices" aria-busy={!data && !failed}>
      <div className="festival-panel-head">
        <h2>{over ? 'What people paid' : 'Ticket prices'}</h2>
        {canAdd && data && !adding && <button type="button" className="glass" onClick={() => setAdding(true)}><FontAwesomeIcon icon={faPlus} /> Add a price</button>}
      </div>
      {!data ? (
        failed ? <Notice>Couldn’t load the prices. <button type="button" className="festival-quiet" onClick={load}>Try again</button></Notice> : <Notice tone="busy">Looking up prices…</Notice>
      ) : (
        <>
          {best && <Cheapest source={best} />}
          {!over && !best && !adding && (
            <SheetEmpty icon={<FontAwesomeIcon icon={faTags} />}>
              {data.status === 'down' ? 'We couldn’t check prices just now. Try again in a few minutes.' : 'We couldn’t find resale prices for this show.'}
              {canAdd ? ' If you’ve seen or paid one, add it.' : ''}
            </SheetEmpty>
          )}
          {adding && <AddPrice show={show} over={over} onClose={() => setAdding(false)} onSaved={(a) => { saved(a); setAdding(false); }} />}
          {error && <Notice>{error}</Notice>}

          {days.size > 1 && (
            <>
              <div className="price-legend">
                {lines.map((l) => <span key={l.id}><i /> {l.label}</span>)}
                {dots.length > 0 && <span><i className="dot" /> Added by people here, with fees</span>}
                <button type="button" className="festival-quiet" onClick={() => setTable(!table)} aria-pressed={table}>{table ? 'Show the graph' : 'Show as a table'}</button>
              </div>
              {table ? (
                <div className="price-table">
                  <table>
                    <thead><tr><th scope="col">Day</th><th scope="col">Price</th><th scope="col">From</th></tr></thead>
                    <tbody>
                      {[...lines.flatMap((l) => l.points.map((p) => ({ key: l.id + p.day, day: p.day, price: p.price, label: l.label }))), ...dots.map((d) => ({ ...d, key: String(d.id) }))]
                        .sort((a, b) => b.day.localeCompare(a.day))
                        .map((r) => <tr key={r.key}><td>{dayLabel(r.day)}</td><td>{money(r.price, currency)}</td><td>{r.label}</td></tr>)}
                    </tbody>
                  </table>
                </div>
              ) : <PriceChart lines={lines} dots={dots} currency={currency} />}
            </>
          )}

          {added.length > 0 && (
            <div className="price-added">
              {!over && <h3>Added by people here</h3>}
              <ul>
                {shown.map((a) => (
                  <li key={a.id}>
                    <strong>{money(a.amount, a.currency)}</strong>
                    <span>{a.kind === 'paid' ? 'Paid' : 'Seen'}{a.seller === 'other' ? '' : ` · ${sellerName(a.seller)}`} · {dayLabel(a.day)}</span>
                    {a.mine && <button type="button" className="festival-quiet" onClick={() => remove(a.id)}>Delete</button>}
                  </li>
                ))}
              </ul>
              {added.length > ADDED_SHOWN && !all && <button type="button" className="festival-quiet" onClick={() => setAll(true)}>Show all {added.length}</button>}
            </div>
          )}
          {over && added.length === 0 && !adding && <SheetEmpty icon={<FontAwesomeIcon icon={faTags} />}>Nobody has said yet. What did you pay?</SheetEmpty>}

          {!over && (
            <div className="price-elsewhere">
              <p className="festival-muted">{best ? `We only check ${best.name} for now, so it’s worth looking at the others too:` : 'Look for tickets on:'}</p>
              <div>
                {SEARCHES.map(([name, url]) => <a key={name} className="glass" href={url + encodeURIComponent(show.name)} target="_blank" rel="noopener noreferrer">{name} <FontAwesomeIcon icon={faArrowUpRightFromSquare} /></a>)}
              </div>
            </div>
          )}
        </>
      )}
    </section>
  );
}

/** The lowest price now, against a week ago. */
function Cheapest({ source }: { source: Source }) {
  const { history, currency } = source;
  const now = history[history.length - 1];
  const weekAgo = now && history.find((h) => h.day === new Date(Date.parse(`${now.day}T00:00:00Z`) - 7 * 86400000).toISOString().slice(0, 10));
  const change = now && weekAgo ? now.price - weekAgo.price : null;
  const lows = history.map((h) => h.price);
  const flat = change !== null && Math.abs(change) < Math.max(1, (weekAgo?.price ?? 0) * 0.01);

  return (
    <div className="price-best">
      <p className="price-now">
        <strong>{money(source.with_fees ?? source.price, currency)}</strong>
        <span>cheapest on {source.name}, {source.with_fees !== null ? `with fees (${money(source.price, currency)} before)` : 'before fees'}</span>
      </p>
      <p className="price-facts">
        {change !== null && (flat ? <span>About the same as a week ago</span> : (
          <span className={change < 0 ? 'down' : 'up'}><FontAwesomeIcon icon={change < 0 ? faArrowTrendDown : faArrowTrendUp} /> {change < 0 ? 'Down' : 'Up'} {money(Number(Math.abs(change).toFixed(2)), currency)} in a week</span>
        ))}
        {lows.length > 1 && <span>{money(Math.min(...lows), currency)} to {money(Math.max(...lows), currency)} in the last {lows.length} days, before fees</span>}
        {source.listings !== null && <span>{source.listings.toLocaleString('en-US')} {source.listings === 1 ? 'listing' : 'listings'}</span>}
      </p>
      <div className="price-buy">
        <a className="glass glass-primary" href={source.url} target="_blank" rel="noopener noreferrer">See tickets <FontAwesomeIcon icon={faArrowUpRightFromSquare} /></a>
        <small>Resale prices from <a href={source.url} target="_blank" rel="noopener noreferrer">{source.by}</a>, checked {checkedAgo(source.checked_at)}</small>
      </div>
    </div>
  );
}

function AddPrice({ show, over, onClose, onSaved }: { show: PageFacts; over: boolean; onClose: () => void; onSaved: (added: Added[]) => void }) {
  const [kind, setKind] = useState<Added['kind']>('paid');
  const [amount, setAmount] = useState('');
  const [currency, setCurrency] = useState(() => {
    const guess = CURRENCY_OF[navigator.language.split('-')[1]?.toUpperCase()] ?? 'USD';
    try { return localStorage.getItem(CURRENCY) || guess; } catch { return guess; }
  });
  const [seller, setSeller] = useState('');
  const [day, setDay] = useState(over ? '' : today());
  const [otherDay, setOtherDay] = useState(over);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const price = Number(amount.replace(',', '.'));
  const ready = amount.trim() !== '' && Number.isFinite(price) && price >= 0 && day !== '' && seller !== '';

  const save = () => {
    setBusy(true);
    setError('');
    try { localStorage.setItem(CURRENCY, currency); } catch { /* it's only a preference */ }
    api
      .post<{ added: Added[] }>('festival-page/prices/', { kind, amount: price, currency, seller, day }, { params: { id: show.id } })
      .then(({ data }) => onSaved(data.added))
      .catch((e) => {
        setBusy(false);
        setError(problem(e, 'Couldn’t save that. Please try again.'));
      });
  };

  return (
    <form className="price-form" aria-label="Add a price" onSubmit={(e) => { e.preventDefault(); if (ready && !busy) save(); }}>
      <div className="price-form-head">
        <h3>{over ? 'What did you pay?' : 'Add a price'}</h3>
        {!over && (
          <div className="price-kind" role="radiogroup" aria-label="Did you pay it or see it?">
            {([['paid', 'I paid it'], ['seen', 'I saw it']] as const).map(([id, label]) => (
              <label key={id} className={kind === id ? 'active' : ''}><input type="radio" name="price-kind" checked={kind === id} onChange={() => setKind(id)} />{label}</label>
            ))}
          </div>
        )}
      </div>

      <div className="price-amount">
        <input inputMode="decimal" value={amount} maxLength={10} onChange={(e) => setAmount(e.target.value)} placeholder="0.00" aria-label="Price of one ticket, with fees" autoFocus />
        <span className="price-currency">
          <select value={currency} onChange={(e) => setCurrency(e.target.value)} aria-label="Currency">{CURRENCIES.map((c) => <option key={c}>{c}</option>)}</select>
          <FontAwesomeIcon icon={faChevronDown} />
        </span>
      </div>
      <p className="price-hint">For one ticket, with fees</p>

      <fieldset>
        <legend>Where?</legend>
        <div className="festival-choices">
          {SELLERS.map(([id, name]) => (
            <label key={id} className={seller === id ? 'active' : ''}><input type="radio" name="price-seller" checked={seller === id} onChange={() => setSeller(id)} /> {name}</label>
          ))}
        </div>
      </fieldset>

      <fieldset>
        <legend>When?</legend>
        <div className="festival-choices">
          {!over && [today(), today(1)].map((d, i) => (
            <label key={d} className={!otherDay && day === d ? 'active' : ''}><input type="radio" name="price-day" checked={!otherDay && day === d} onChange={() => { setOtherDay(false); setDay(d); }} /> {i === 0 ? 'Today' : 'Yesterday'}</label>
          ))}
          {!over && <label className={otherDay ? 'active' : ''}><input type="radio" name="price-day" checked={otherDay} onChange={() => setOtherDay(true)} /> Another day</label>}
          {otherDay && <input className="glass-input price-date" type="date" value={day} max={today()} onChange={(e) => setDay(e.target.value)} aria-label="Day" />}
        </div>
      </fieldset>

      {error && <Notice>{error}</Notice>}
      <div className="price-form-foot">
        <p><FontAwesomeIcon icon={faEyeSlash} /> Your name isn’t shown with it.</p>
        <button type="button" className="glass" onClick={onClose} disabled={busy}>Cancel</button>
        <button type="submit" className="glass glass-primary" disabled={!ready || busy}>{busy ? 'Saving…' : 'Add price'}</button>
      </div>
    </form>
  );
}
