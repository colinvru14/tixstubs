import { useEffect, useState } from 'react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faBan, faUserShield } from '@fortawesome/free-solid-svg-icons';
import { Notice, SheetEmpty } from '../../../CrowdNote/Message';
import { api } from '../../../api';
import { Avatar, Person, fullName } from '../People';
import './css/Safety.css';

type Blocked = Person & { id: number };

/** On the Account page: who you've blocked, to take it back. */
export function BlockedPeople() {
  const [people, setPeople] = useState<Blocked[] | null>(null);
  const [busy, setBusy] = useState(0);
  const [error, setError] = useState('');

  useEffect(() => {
    api
      .get<{ blocked: Omit<Blocked, 'username'>[] }>('blocks/')
      .then(({ data }) => setPeople(data.blocked.map((p) => ({ ...p, username: '' }))))
      .catch(() => setError('The people you’ve blocked couldn’t be loaded.'));
  }, []);

  const unblock = (person: Blocked) => {
    setBusy(person.id);
    setError('');
    api
      .delete('blocks/', { params: { id: person.id } })
      .then(() => setPeople((all) => all?.filter((p) => p.id !== person.id) ?? null))
      .catch(() => setError('That didn’t work. Please try again.'))
      .finally(() => setBusy(0));
  };

  return (
    <section className="account-panel">
      <h2 className="account-panel-title"><FontAwesomeIcon icon={faBan} /> Blocked people</h2>
      {!people && !error && <p className="account-panel-sub">One moment…</p>}
      {people && people.length > 0 && (
        <p className="account-panel-sub">You don’t see each other’s ratings, comments, photos or videos. Unblocking doesn’t make you friends again.</p>
      )}
      {people?.length === 0 && <SheetEmpty icon={<FontAwesomeIcon icon={faUserShield} />}>You haven’t blocked anyone.</SheetEmpty>}
      {people && people.length > 0 && (
        <ul className="blocked-people">
          {people.map((p) => (
            <li key={p.id}>
              <Avatar person={p} size={36} />
              <span>{fullName(p)}</span>
              <button type="button" className="glass" onClick={() => unblock(p)} disabled={busy === p.id}>Unblock</button>
            </li>
          ))}
        </ul>
      )}
      {error && <Notice className="account-error">{error}</Notice>}
    </section>
  );
}
