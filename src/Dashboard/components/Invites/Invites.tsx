import { useState } from 'react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faCheck, faLink } from '@fortawesome/free-solid-svg-icons';
import { Notice } from '../../../CrowdNote/Message';
import { api } from '../../../api';
import { NavItem } from '../../../CrowdNote';
import { CoverImage, daysFromToday, invalidateList, relativeLabel } from '../EventTile';
import { Avatar, AvatarStack, fullName, namesList, timeAgo } from '../People';
import { dateRange, longDate, splitVenue } from '../EventDetails/EventSheet';
import { useOpenEvent } from '../EventDetails/openEvent';
import { Invite } from './useInvites';
import './css/Invites.css';

interface Props {
  invites: Invite[] | null;
  /** Re-check after answering, so the count in the top bar drops. */
  reload: () => Promise<void>;
  onGoTo: (list: NavItem) => void;
}

type Answer = { state: 'busy' } | { state: 'accepted'; linked: boolean; festivalId?: number } | { state: 'declined' } | { state: 'error'; message: string };

/** For a festival: which of the artists they saw you saw too, by id. */
type Sets = 'all' | number[];

/**
 * Shows friends say you went to with them: accept to add it to your shows, or decline. Nothing at
 * all when there are none (the Friends page says so).
 */
export function ShowInvites({ invites, reload, onGoTo }: Props) {
  // answered cards stay put (with what happened) until you leave the page
  const [answers, setAnswers] = useState<Record<number, Answer>>({});
  const [kept, setKept] = useState<Invite[]>([]);

  if (invites === null) return null;

  const shown = [...invites, ...kept.filter((k) => !invites.some((i) => i.id === k.id))].sort((a, b) => b.id - a.id);

  const answer = (invite: Invite, action: 'accept' | 'decline', sets?: Sets) => {
    setAnswers((a) => ({ ...a, [invite.id]: { state: 'busy' } }));
    setKept((k) => [...k.filter((x) => x.id !== invite.id), invite]);
    api
      .post<{ linked?: boolean; festival_id?: number }>('invites/', { action, ...(sets ? { sets } : {}) }, { params: { id: invite.id } })
      .then(({ data }) => {
        if (action === 'accept') {
          invalidateList('concerts/');
          if (invite.festival) invalidateList('festivals/');
        }
        setAnswers((a) => ({ ...a, [invite.id]: action === 'accept' ? { state: 'accepted', linked: !!data.linked, festivalId: data.festival_id } : { state: 'declined' } }));
        return reload();
      })
      .catch((error) =>
        setAnswers((a) => ({ ...a, [invite.id]: { state: 'error', message: error.response?.data?.message ?? 'That didn’t work. Try again.' } })),
      );
  };

  if (shown.length === 0) return null;

  const pending = shown.filter((i) => !answers[i.id] || answers[i.id].state === 'busy' || answers[i.id].state === 'error').length;

  return (
    <section className="friends-section">
      <div className="section-head">
        <h2>Shows you were added to</h2>
        <span className="count">{pending}</span>
      </div>
      <div className="invite-list">
        {shown.map((invite) => (
          <InviteCard key={invite.id} invite={invite} answer={answers[invite.id]} onAnswer={(action, sets) => answer(invite, action, sets)} onGoTo={onGoTo} />
        ))}
      </div>
    </section>
  );
}

/** "Green Day, Rancid and 3 more" */
function namesOf(saw: { artist: string }[]): string {
  const names = saw.map((a) => a.artist);
  if (names.length > 4) return `${names.slice(0, 3).join(', ')} and ${names.length - 3} more`;
  return names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}` : names[0];
}

function InviteCard({ invite, answer, onAnswer, onGoTo }: {
  invite: Invite;
  answer?: Answer;
  onAnswer: (action: 'accept' | 'decline', sets?: Sets) => void;
  onGoTo: (list: NavItem) => void;
}) {
  const { concert, from } = invite;
  const [venue, city] = splitVenue(concert.location);
  const festival = invite.festival;
  const saw = festival?.saw ?? [];
  const upcoming = (daysFromToday(festival?.end_date ?? concert.date) ?? -1) >= 0;
  const openEvent = useOpenEvent();
  // a festival: first "I was there", then which artists
  const [step, setStep] = useState<'ask' | 'artists' | 'choose'>('ask');
  const [picks, setPicks] = useState<number[]>([]);
  const goingTo = answer?.state === 'accepted' ? answer.festivalId : undefined;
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
          {festival ? dateRange(concert.date, festival.end_date) : longDate(concert.date)}
          {venue && <> · {venue}{city && `, ${city}`}</>}
        </p>
        {others.length > 0 && (
          <p className="invite-others">
            <AvatarStack people={others} size={22} /> {namesList(others)} {others.length === 1 ? 'is' : 'are'} on it too
          </p>
        )}
        {invite.have_it && !done && (
          <p className="invite-note"><FontAwesomeIcon icon={faLink} /> You already have this {festival ? 'festival' : 'show'}. Accepting links it, no duplicate.{invite.opens_yours && ' Yours is set to “Only me”, so it’ll change to “Friends only”.'}</p>
        )}

        {step === 'choose' && !done && (
          <div className="invite-artists" role="group" aria-label="Artists you saw">
            {saw.map((a) => {
              const on = picks.includes(a.id);
              return (
                <button key={a.id} type="button" className={`invite-artist${on ? ' on' : ''}`} aria-pressed={on} disabled={busy} onClick={() => setPicks((all) => (on ? all.filter((id) => id !== a.id) : [...all, a.id]))}>
                  {on && <FontAwesomeIcon icon={faCheck} />}{a.artist}
                </button>
              );
            })}
          </div>
        )}
        {step !== 'ask' && !done && (
          <p className="invite-note">
            {step === 'artists' ? `${from.fname} saw ${namesOf(saw)}. Did you see the same artists?` : 'You can add anyone else from the line-up once it’s in your festivals.'}
          </p>
        )}

        <div className="invite-actions" aria-live="polite">
          {answer?.state === 'accepted' ? (
            <>
              <span className="invite-result"><FontAwesomeIcon icon={faCheck} /> {festival ? 'Added to your festivals' : answer.linked ? 'Linked to your show' : 'Added to your shows'}</span>
              {festival ? (
                <button type="button" className="glass" onClick={() => (goingTo && openEvent ? openEvent({ kind: 'festival', id: goingTo }) : onGoTo('festivals'))}>Open the festival</button>
              ) : (
                <button type="button" className="glass" onClick={() => onGoTo(upcoming ? 'upcoming' : 'home')}>
                  {upcoming ? 'See upcoming' : 'See your shows'}
                </button>
              )}
            </>
          ) : answer?.state === 'declined' ? (
            <span className="invite-result declined">Declined</span>
          ) : step === 'artists' ? (
            <>
              {answer?.state === 'error' && <Notice className="invite-error">{answer.message}</Notice>}
              <button type="button" className="glass" onClick={() => setStep('choose')} disabled={busy}>Choose mine</button>
              <button type="button" className="glass glass-primary" onClick={() => onAnswer('accept', 'all')} disabled={busy}>{busy ? 'One sec…' : 'All the same'}</button>
            </>
          ) : step === 'choose' ? (
            <>
              {answer?.state === 'error' && <Notice className="invite-error">{answer.message}</Notice>}
              <button type="button" className="glass" onClick={() => setStep('artists')} disabled={busy}>Back</button>
              <button type="button" className="glass glass-primary" onClick={() => onAnswer('accept', picks)} disabled={busy}>
                {busy ? 'One sec…' : picks.length ? `Add ${picks.length} artist${picks.length === 1 ? '' : 's'}` : 'None of these'}
              </button>
            </>
          ) : (
            <>
              {answer?.state === 'error' && <Notice className="invite-error">{answer.message}</Notice>}
              <button type="button" className="glass" onClick={() => onAnswer('decline')} disabled={busy}>Decline</button>
              <button type="button" className="glass glass-primary" onClick={() => (saw.length ? setStep('artists') : onAnswer('accept'))} disabled={busy}>
                {busy ? 'One sec…' : upcoming ? 'I’m going' : 'I was there'}
              </button>
            </>
          )}
        </div>
      </div>
    </article>
  );
}
