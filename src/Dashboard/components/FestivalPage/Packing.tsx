import { useEffect, useRef, useState } from 'react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faPlus, faXmark } from '@fortawesome/free-solid-svg-icons';
import { Notice } from '../../../CrowdNote/Message';
import { api } from '../../../api';
import { SheetSection } from '../EventDetails/EventSheet';
import { problem } from './types';

interface Item {
  text: string;
  done: boolean;
}

const USUAL = [
  'Ticket or wristband', 'Photo ID', 'Phone, charger and power bank', 'Refillable water bottle', 'Sunscreen and a hat', 'Earplugs', 'Rain jacket',
  'Comfortable shoes', 'Cash and a card', 'Medication you need', 'Tent and sleeping bag, if you’re camping',
];
const MAX = 80; // the same as PACKING_MAX in api/festival-page/packing/

/** What you're bringing. Only you see it; each change is saved at once. */
export function Packing({ pageId }: { pageId: number }) {
  const [items, setItems] = useState<Item[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [error, setError] = useState('');
  const [text, setText] = useState('');
  // saved one after another, so an earlier one can't arrive last and undo a later one
  const queue = useRef<Promise<unknown>>(Promise.resolve());

  useEffect(() => {
    let cancelled = false;
    api
      .get<{ items: Item[] | null }>('festival-page/packing/', { params: { id: pageId } })
      .then(({ data }) => !cancelled && setItems(data.items ?? USUAL.map((t) => ({ text: t, done: false }))))
      .catch(() => !cancelled && setFailed(true));
    return () => {
      cancelled = true;
    };
  }, [pageId]);

  const save = (next: Item[]) => {
    setItems(next);
    setError('');
    queue.current = queue.current.then(() =>
      api.post('festival-page/packing/', { items: next }, { params: { id: pageId } }).catch((e) => setError(problem(e, 'That change wasn’t saved. Check your connection and try again.'))),
    );
  };
  const add = () => {
    const name = text.trim();
    if (!items || !name || items.length >= MAX) return;
    save([...items, { text: name, done: false }]);
    setText('');
  };

  const done = items?.filter((i) => i.done).length ?? 0;
  return (
    <section className="band-panel festival-packing">
      <SheetSection title="Packing list" badge={items ? `${done} of ${items.length}` : undefined}>
        {!items ? <Notice tone={failed ? 'error' : 'busy'}>{failed ? 'Couldn’t load your packing list.' : 'One moment…'}</Notice> : (
          <>
            <ul>
              {items.map((item, i) => (
                <li key={`${i}-${item.text}`} className={item.done ? 'done' : ''}>
                  <label><input type="checkbox" checked={item.done} onChange={() => save(items.map((x, n) => (n === i ? { ...x, done: !x.done } : x)))} /> <span>{item.text}</span></label>
                  <button type="button" className="festival-quiet" onClick={() => save(items.filter((_, n) => n !== i))} aria-label={`Remove ${item.text}`}><FontAwesomeIcon icon={faXmark} /></button>
                </li>
              ))}
            </ul>
            {error && <Notice>{error}</Notice>}
            <form onSubmit={(e) => { e.preventDefault(); add(); }}>
              <input className="glass-input" type="text" maxLength={80} value={text} onChange={(e) => setText(e.target.value)} placeholder="Add something" aria-label="Add something to bring" />
              <button type="submit" className="glass" disabled={!text.trim() || items.length >= MAX} aria-label="Add"><FontAwesomeIcon icon={faPlus} /></button>
            </form>
            <p className="festival-muted">Only you see this. Check the festival’s own rules on what you can bring in.</p>
          </>
        )}
      </SheetSection>
    </section>
  );
}
