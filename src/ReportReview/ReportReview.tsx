import { useCallback, useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { Notice } from '../CrowdNote/Message';
import { api } from '../api';
import { AuthLayout } from '../SignIn';
import { mediaUrl } from '../Dashboard/components/EventDetails/mediaUploads';
import './ReportReview.css';

interface Review {
  kind: 'rating' | 'comment' | 'stub_comment' | 'media' | 'person' | 'festival_post';
  person: { username: string; fname: string; lname: string } | null;
  /** What it says now; null if it's gone. */
  text: string | null;
  /** What it said when it was reported. */
  reported: string;
  held: boolean;
  media: { kind: 'photo' | 'video'; file: string } | null;
  reports: { reason: string; details: string; created_at: string; status: 'open' | 'kept' | 'hidden' }[];
}

const WHAT = { rating: 'rating', comment: 'comment', stub_comment: 'comment', media: 'photo or video', person: 'person', festival_post: 'post on a festival page' };

/** /report#<secret>, from the email about a report: see it, and leave it up or hide it. The part after # is never sent to a server log. */
export function ReportReview() {
  const token = useLocation().hash.slice(1);
  const [review, setReview] = useState<Review | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(
    (action?: 'keep' | 'hide') => {
      setBusy(true);
      setError('');
      api
        .post<Review>('report/review/', { token, ...(action ? { action } : {}) })
        .then(({ data }) => setReview(data))
        .catch((e) => setError(e.response?.data?.message ?? 'That didn’t work. Please try again in a moment.'))
        .finally(() => setBusy(false));
    },
    [token],
  );
  useEffect(() => {
    setReview(null);
    load();
  }, [load]);

  if (!review) {
    return <AuthLayout page="login" title="Report" subtitle={error || 'One moment…'}><span /></AuthLayout>;
  }

  const what = WHAT[review.kind];
  const who = review.person ? `${review.person.fname} ${review.person.lname} (@${review.person.username})` : 'Someone who’s left CrowdNote';
  const decided = review.reports.every((r) => r.status !== 'open');
  const gone = review.text === null;

  return (
    <AuthLayout page="login" title={`Reported ${what}`} subtitle={<>By <strong>{who}</strong></>}>
      <div className="review">
        {review.kind !== 'person' && (
          <Notice tone={gone || review.held ? 'ok' : 'info'} className="review-state">
            {gone ? `This ${what} has been deleted.` : review.held ? 'Hidden from everyone except the person who posted it.' : `This ${what} is up.${decided ? ' You left it up.' : ''}`}
          </Notice>
        )}
        {review.media ? (
          review.media.kind === 'photo' ? <img src={mediaUrl(review.media.file)} alt="What was reported" /> : <video src={mediaUrl(review.media.file)} controls playsInline />
        ) : (
          review.kind !== 'person' && <blockquote>{review.text ?? review.reported}</blockquote>
        )}
        {!gone && review.kind !== 'media' && review.text !== review.reported && <p className="review-before">When it was reported: “{review.reported}”</p>}

        <h2>{review.reports.length === 1 ? 'The report' : `${review.reports.length} reports`}</h2>
        <ul>
          {review.reports.map((r, i) => (
            <li key={i}><strong>{r.reason}</strong>{r.details && <span>{r.details}</span>}</li>
          ))}
        </ul>

        {error && <Notice>{error}</Notice>}
        {review.kind === 'person' ? (
          <p className="review-before">There’s nothing to hide here. If they broke the rules, email them or close their account.</p>
        ) : !gone && (
          <div className="review-actions">
            <button type="button" className="glass" onClick={() => load('keep')} disabled={busy || (decided && !review.held)}>{review.held ? 'Put it back up' : 'Leave it up'}</button>
            <button type="button" className="glass glass-danger" onClick={() => load('hide')} disabled={busy || (decided && review.held)}>{review.held ? 'Keep it hidden' : 'Hide it'}</button>
          </div>
        )}
      </div>
    </AuthLayout>
  );
}
