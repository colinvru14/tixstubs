import { useState } from 'react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faCheck, faFileImport, faPlus, faStar, faTicket, faUserPlus, faXmark } from '@fortawesome/free-solid-svg-icons';
import { api } from '../../../api';
import { useAuth, useSetlistFmImport, useUser } from '../../../auth';
import { Concert } from '.';
import { daysFromToday } from '../EventTile';

interface Props {
  concerts: Concert[];
  /** Friends, and people they've asked or invited. Null: not known yet. */
  people: number | null;
  onAdd: () => void;
  onImport: () => void;
  onFriends: () => void;
  /** Opens a show to rate it. */
  onRate: (id: number) => void;
}

/** What to do first, for a new account: gone once it's all done, or put away. */
export function FirstSteps({ concerts, people, onAdd, onImport, onFriends, onRate }: Props) {
  const user = useUser();
  const { refresh } = useAuth();
  const setlistFm = useSetlistFmImport();
  const [closed, setClosed] = useState(false);

  const past = concerts.filter((c) => (daysFromToday(c.date) ?? 0) < 0).sort((a, b) => b.date.localeCompare(a.date));
  const toRate = past.find((c) => c.rating === null);
  const done = [concerts.length > 0, (people ?? 0) > 0, concerts.some((c) => c.rating !== null)];
  if (closed || user.start_done !== false || people === null || done.every(Boolean)) return null;

  const close = () => {
    setClosed(true);
    api.post('account/start/').then(refresh).catch((error) => console.error(error)); // if it fails, it's back next time
  };

  const steps = [
    {
      icon: faTicket,
      title: 'Add the shows you’ve been to',
      text: `Bring them in from ${setlistFm ? 'setlist.fm, ' : ''}Ticketmaster or StubHub, or add one yourself.`,
      action: (
        <>
          <button type="button" className="glass glass-primary" onClick={onImport}><FontAwesomeIcon icon={faFileImport} /> Import shows</button>
          <button type="button" className="glass" onClick={onAdd}><FontAwesomeIcon icon={faPlus} /> Add one</button>
        </>
      ),
    },
    {
      icon: faUserPlus,
      title: 'Find your friends',
      text: 'See what they thought of their shows, and share a stub for the ones you went to together.',
      action: <button type="button" className="glass" onClick={onFriends}><FontAwesomeIcon icon={faUserPlus} /> Add friends</button>,
    },
    {
      icon: faStar,
      title: 'Rate a show',
      text: toRate ? `How was ${toRate.artist}?` : 'Once there’s a past show here, give it some stars and pick your favourite song.',
      action: toRate && <button type="button" className="glass" onClick={() => onRate(toRate.id)}><FontAwesomeIcon icon={faStar} /> Rate it</button>,
    },
  ];

  return (
    <section className="first-steps" aria-labelledby="first-steps-title">
      <header>
        <div>
          <h2 id="first-steps-title">Get started</h2>
          <p>{done.filter(Boolean).length} of {steps.length} done</p>
        </div>
        <button type="button" className="glass first-steps-close" onClick={close} aria-label="Put this away" title="Put this away"><FontAwesomeIcon icon={faXmark} /></button>
      </header>
      <ol>
        {steps.map((step, i) => (
          <li key={step.title} className={done[i] ? 'done' : undefined}>
            <span className="first-steps-icon" aria-hidden="true"><FontAwesomeIcon icon={done[i] ? faCheck : step.icon} /></span>
            <strong>{step.title}{done[i] && <span className="sr-only"> (done)</span>}</strong>
            {!done[i] && <p>{step.text}</p>}
            {!done[i] && step.action && <div className="first-steps-actions">{step.action}</div>}
          </li>
        ))}
      </ol>
    </section>
  );
}
