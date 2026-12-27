import { CoverImage } from '../../../EventTile/CoverImage';

interface Props {
  title: string;
  /** What's happening right now, under the title. */
  detail: string;
  done: number;
  /** 0 while it isn't known yet: the bar just shows it's busy. */
  total: number;
  /** Photos of what's been found so far, newest last. */
  photos: string[];
}

const PHOTOS = 6;

/** A panel with a bar that fills up, and the photos of the shows as they turn up. */
export function ImportProgress({ title, detail, done, total, photos }: Props) {
  const percent = total ? Math.round((done / total) * 100) : 0;
  const latest = photos.slice(-PHOTOS);
  const first = photos.length - latest.length; // so each photo keeps its key, and only new ones animate

  return (
    <div className="import-progress glass-panel">
      <div className="import-progress-photos" aria-hidden="true">
        {latest.map((url, i) => (
          <span key={first + i}><CoverImage src={url} size="tile" className="import-photo" eager /></span>
        ))}
        {Array.from({ length: PHOTOS - latest.length }, (_, i) => <span key={`empty${i}`} className="empty" />)}
      </div>
      <div className="import-progress-head">
        <h2 role="status">{title}</h2>
        {total > 0 && <span className="import-progress-percent" aria-hidden="true">{percent}%</span>}
      </div>
      <div
        className={`import-progress-bar${total ? '' : ' waiting'}`}
        role="progressbar"
        aria-label={title}
        aria-valuemin={0}
        aria-valuemax={total || undefined}
        aria-valuenow={total ? done : undefined}
        aria-valuetext={total ? `${done} of ${total}` : undefined}
      >
        <span style={total ? { width: `${Math.max(percent, 3)}%` } : undefined} />
      </div>
      <p className="import-progress-detail">{detail}</p>
    </div>
  );
}
