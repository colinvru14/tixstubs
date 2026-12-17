import { useState } from 'react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faCheck, faLink, faTicket } from '@fortawesome/free-solid-svg-icons';
import { api } from '../../../api';
import { NavItem } from '../../../CrowdNote';
import { CoverImage, daysFromToday, invalidateList, relativeLabel } from '../EventTile';
import { Avatar, AvatarStack, fullName, namesList, timeAgo } from '../People';
import { longDate, splitVenue } from '../EventDetails/EventSheet';
import { Invite } from './useInvites';
import './css/Invites.css';

interface Props {
  invites: Invite[] | null;
  /** Re-check after answering, so the count in the top bar drops. */
  reload: () => Promise<void>;
  onGoTo: (list: NavItem) => void;
}

type Answer = { state: 'busy' } | { state: 'accepted'; linked: boolean } | { state: 'declined' } | { state: 'error'; message: string };

/** Shows friends say you went to with them: accept to add it to your shows, or decline. */
export function Invites({ invites, reload, onGoTo }: Props) {
  // answered cards stay put (with what happened) until you leave the page
  const [answers, setAnswers] = useState<Record<number, Answer>>({});
  const [kept, setKept] = useState<Invite[]>([]);

  if (invites === null) {
    return (
      <div className="invite-list" aria-label="Loading your invites">
        {[0, 1].map((i) => <div key={i} className="invite-card skeleton" />)}
      </div>
    );
  }

  const shown = [...invites, ...kept.filter((k) => !invites.some((i) => i.id === k.id))].sort((a, b) => b.id - a.id);

  const answer = (invite: Invite, action: 'accept' | 'decline') => {
    setAnswers((a) => ({ ...a, [invite.id]: { state: 'busy' } }));
    setKept((k) => [...k.filter((x) => x.id !== invite.id), invite]);
    api
      .post<{ linked?: boolean }>('invites/', { action }, { params: { id: invite.id } })
      .then(({ data }) => {
        if (action === 'accept') invalidateList('concerts/');
        setAnswers((a) => ({ ...a, [invite.id]: action === 'accept' ? { state: 'accepted', linked: !!data.linked } : { state: 'declined' } }));
        return reload();
      })
      .catch((error) =>
        setAnswers((a) => ({ ...a, [invite.id]: { state: 'error', message: error.response?.data?.message ?? 'That didn’t work. Try again.' } })),
      );
  };

  if (shown.length === 0) {
    return (
      <div className="empty-state invites-empty">
        <span className="invites-empty-icon" aria-hidden="true"><FontAwesomeIcon icon={faTicket} /></span>
        <strong>No invites right now</strong>
        When a friend adds you to a show you went to together, it shows up here for you to accept.
      </div>
    );
  }

  const pending = shown.filter((i) => !answers[i.id] || answers[i.id].state === 'busy' || answers[i.id].state === 'error').length;

  return (
    <section>
      <div className="section-head">
        <h2>Waiting for you</h2>
        <span className="count">{pending}</span>
      </div>
      <div className="invite-list">
        {shown.map((invite) => (
          <InviteCard key={invite.id} invite={invite} answer={answers[invite.id]} onAnswer={(action) => answer(invite, action)} onGoTo={onGoTo} />
        ))}
      </div>
    </section>
  );
}

function InviteCard({ invite, answer, onAnswer, onGoTo }: {
  invite: Invite;
  answer?: Answer;
  onAnswer: (action: 'accept' | 'decline') => void;
  onGoTo: (list: NavItem) => void;
}) {
  const { concert, from } = invite;
  const [venue, city] = splitVenue(concert.location);
  const upcoming = (daysFromToday(concert.date) ?? -1) >= 0;
  const others = invite.members.filter((m) => m.username !== from.username);
  const busy = answer?.state === 'busy';
  const done = answer?.state === 'accepted' || answer?.state === 'declined';

  return (
    <article className={`invite-card${done ? ` done ${answer!.state}` : ''}`} aria-label={`${fullName(from)} added you to ${concert.artist}`}>
      <div className="invite-photo">
        <CoverImage src={concert.cover_img} size="tile" className="invite-photo-img" />
        <span className="invite-when">{relativeLabel(concert.date)}</span>
      </div>

      <div className="invite-main">
        <div className="invite-from">
          <Avatar person={from} size={28} />
          <span><strong>{fullName(from)}</strong> added you · {timeAgo(invite.created_at)}</span>
        </div>
        <h3 className="invite-title">
          {concert.artist}
          {concert.shared_with && <span className="invite-with"> with {concert.shared_with}</span>}
        </h3>
        <p className="invite-meta">
          {longDate(concert.date)}
          {venue && <> · {venue}{city && `, ${city}`}</>}
        </p>
        {others.length > 0 && (
          <p className="invite-others">
            <AvatarStack people={others} size={22} /> {namesList(others)} {others.length === 1 ? 'is' : 'are'} on it too
          </p>
        )}
        {invite.have_it && !done && (
          <p className="invite-note"><FontAwesomeIcon icon={faLink} /> You already have this show. Accepting links it, no duplicate.</p>
        )}

        <div className="invite-actions" aria-live="polite">
          {answer?.state === 'accepted' ? (
            <>
              <span className="invite-result"><FontAwesomeIcon icon={faCheck} /> {answer.linked ? 'Linked to your show' : 'Added to your shows'}</span>
              <button type="button" className="glass" onClick={() => onGoTo(upcoming ? 'upcoming' : 'home')}>
                {upcoming ? 'See upcoming' : 'See your shows'}
              </button>
            </>
          ) : answer?.state === 'declined' ? (
            <span className="invite-result declined">Declined</span>
          ) : (
            <>
              {answer?.state === 'error' && <span className="invite-error" role="alert">{answer.message}</span>}
              <button type="button" className="glass" onClick={() => onAnswer('decline')} disabled={busy}>Decline</button>
              <button type="button" className="glass glass-primary" onClick={() => onAnswer('accept')} disabled={busy}>
                {busy ? 'One sec…' : upcoming ? 'I’m going' : 'I was there'}
              </button>
            </>
          )}
        </div>
      </div>
    </article>
  );
}
