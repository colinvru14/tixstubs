import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faBan, faCheck, faEllipsis, faFlag, faXmark } from '@fortawesome/free-solid-svg-icons';
import { Notice } from '../../../CrowdNote/Message';
import { api } from '../../../api';
import { Person, fullName } from '../People';
import './css/Safety.css';

/** What a report is about. */
export type SafetyTarget =
  | { kind: 'rating' | 'comment' | 'stub_comment' | 'festival_post'; id: number }
  | { kind: 'media'; id: number; video: boolean }
  | { kind: 'person' };

// the same ids as REPORT_REASONS in api/lib/safety.php
const REASONS = [
  ['spam', 'Spam'],
  ['harassment', 'Harassment or bullying'],
  ['hate', 'Hate or threats'],
  ['sexual', 'Sexual or graphic'],
  ['private', 'Someone’s private information'],
  ['other', 'Something else'],
] as const;

const nameOf = (target: SafetyTarget) =>
  target.kind === 'rating' ? 'rating' : target.kind === 'media' ? (target.video ? 'video' : 'photo') : target.kind === 'person' ? 'person' : target.kind === 'festival_post' ? 'post' : 'comment';

interface Props {
  person: Person;
  target: SafetyTarget;
  className?: string;
}

/** The "…" on something someone else posted: report it, or block them. */
export function SafetyButton({ person, target, className = '' }: Props) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className={`safety-button ${className}`} onClick={() => setOpen(true)} aria-label={`Report or block ${fullName(person)}`} title="Report or block">
        <FontAwesomeIcon icon={faEllipsis} />
      </button>
      {open && <SafetyDialog person={person} target={target} onClose={() => setOpen(false)} />}
    </>
  );
}

function SafetyDialog({ person, target, onClose }: Props & { onClose: () => void }) {
  const [step, setStep] = useState<'choose' | 'report' | 'block' | 'reported' | 'blocked'>('choose');
  const [reason, setReason] = useState('');
  const [details, setDetails] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const card = useRef<HTMLDivElement>(null);
  const first = person.fname || person.username;
  const thing = nameOf(target);
  // a stranger's username isn't known: from the feed they go by their rating, and on a festival's page by their post
  const canBlock = person.username !== '' || target.kind === 'rating' || target.kind === 'festival_post';

  const close = () => {
    // everything loaded so far may have them in it
    if (step === 'blocked') window.location.assign('/');
    else onClose();
  };
  const closeRef = useRef(close);
  closeRef.current = close;

  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    card.current?.focus();
    // in the capture phase, so Escape closes this and not the pop-up under it
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopImmediatePropagation();
      closeRef.current();
    };
    window.addEventListener('keydown', onKey, true);
    return () => {
      window.removeEventListener('keydown', onKey, true);
      opener?.focus?.({ preventScroll: true });
    };
  }, []);

  const send = (request: Promise<unknown>, done: 'reported' | 'blocked') => {
    setBusy(true);
    setError('');
    request
      .then(() => setStep(done))
      .catch((e) => setError(e.response?.data?.message ?? 'That didn’t work. Please try again.'))
      .finally(() => setBusy(false));
  };
  const report = () =>
    send(api.post('report/', { kind: target.kind, reason, details: details.trim(), ...(target.kind === 'person' ? { username: person.username } : { id: target.id }) }), 'reported');
  const block = () => send(api.post('blocks/', person.username ? { username: person.username } : target.kind === 'festival_post' ? { festival_post: target.id } : { post_id: target.kind === 'rating' ? target.id : 0 }), 'blocked');

  const stop = (e: React.SyntheticEvent) => e.stopPropagation(); // it can be over the photo viewer, which swipes
  const title = {
    choose: fullName(person), report: `Report this ${thing}`, block: `Block ${first}?`, reported: 'Thanks for telling us', blocked: `${first} is blocked`,
  }[step];

  return createPortal(
    <div className="safety" onClick={(e) => { stop(e); close(); }} onPointerDown={stop} onPointerUp={stop}>
      <div className="safety-card" role="dialog" aria-modal="true" aria-label={title} tabIndex={-1} ref={card} onClick={stop}>
        <div className="safety-head">
          <h2>{title}</h2>
          <button type="button" className="glass safety-close" onClick={close} aria-label="Close"><FontAwesomeIcon icon={faXmark} /></button>
        </div>

        {step === 'choose' && (
          <div className="safety-choices">
            <button type="button" className="glass" onClick={() => setStep('report')}>
              <FontAwesomeIcon icon={faFlag} />
              <span><strong>Report this {thing}</strong><small>Tell us it breaks the rules. {first} isn’t told.</small></span>
            </button>
            {canBlock && (
              <button type="button" className="glass" onClick={() => setStep('block')}>
                <FontAwesomeIcon icon={faBan} />
                <span><strong>Block {first}</strong><small>You won’t see each other’s ratings or comments.</small></span>
              </button>
            )}
          </div>
        )}

        {step === 'report' && (
          <form onSubmit={(e) => { e.preventDefault(); report(); }}>
            <fieldset className="safety-reasons">
              <legend>What’s wrong with it?</legend>
              {REASONS.map(([id, label]) => (
                <label key={id} className={reason === id ? 'active' : ''}>
                  <input type="radio" name="reason" value={id} checked={reason === id} onChange={() => setReason(id)} /> {label}
                </label>
              ))}
            </fieldset>
            <textarea className="glass-input" rows={3} maxLength={1000} value={details} onChange={(e) => setDetails(e.target.value)} placeholder="Anything else we should know? (optional)" aria-label="Anything else we should know?" />
            {error && <Notice className="safety-error">{error}</Notice>}
            <div className="safety-actions">
              <button type="button" className="glass" onClick={() => setStep('choose')} disabled={busy}>Back</button>
              <button type="submit" className="glass glass-primary" disabled={busy || !reason}>{busy ? 'Sending…' : 'Send report'}</button>
            </div>
          </form>
        )}

        {step === 'block' && (
          <>
            <ul className="safety-points">
              <li>You won’t see each other’s ratings, comments, photos, videos or posts on festival pages.</li>
              <li>If you’re friends, that ends, and neither of you can add the other.</li>
              <li>Shows you already share stay on both your lists, and you’ll each still see that the other is on them.</li>
              <li>{first} isn’t told. You can unblock them on your Account page.</li>
            </ul>
            {error && <Notice className="safety-error">{error}</Notice>}
            <div className="safety-actions">
              <button type="button" className="glass" onClick={() => setStep('choose')} disabled={busy}>Back</button>
              <button type="button" className="glass glass-danger" onClick={block} disabled={busy}>{busy ? 'Blocking…' : `Block ${first}`}</button>
            </div>
          </>
        )}

        {step === 'reported' && (
          <>
            <div className="safety-done"><span aria-hidden="true"><FontAwesomeIcon icon={faCheck} /></span><p role="status">We’ll take a look. {first} isn’t told that you reported it.</p></div>
            <div className="safety-actions">
              {canBlock && <button type="button" className="glass" onClick={() => setStep('block')}>Block {first} too</button>}
              <button type="button" className="glass glass-primary" onClick={close}>Done</button>
            </div>
          </>
        )}

        {step === 'blocked' && (
          <>
            <div className="safety-done"><span aria-hidden="true"><FontAwesomeIcon icon={faCheck} /></span><p role="status">You won’t see each other any more. You can undo this on your Account page.</p></div>
            <div className="safety-actions"><button type="button" className="glass glass-primary" onClick={close}>Done</button></div>
          </>
        )}
      </div>
    </div>,
    document.body,
  );
}
