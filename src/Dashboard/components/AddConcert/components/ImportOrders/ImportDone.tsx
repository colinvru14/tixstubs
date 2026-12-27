import { CSSProperties } from 'react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faArrowRight, faCheck, faPlus, faXmark } from '@fortawesome/free-solid-svg-icons';
import { Notice } from '../../../../../CrowdNote/Message';
import { CoverImage } from '../../../EventTile/CoverImage';

interface Props {
  concerts: number;
  festivals: number;
  /** "Artist (date)" of each that couldn't be added. */
  failed: string[];
  /** Photos of what was added. */
  photos: string[];
  /** Import from somewhere else. */
  onAgain: () => void;
}

const PHOTOS = 5;
const count = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** The end of an import: the photos of what was added fanned out like a handful of tickets, and how many there were. */
export function ImportDone({ concerts, festivals, failed, photos, onAgain }: Props) {
  const total = concerts + festivals;
  const fan = Array.from(new Set(photos)).slice(0, PHOTOS);
  const title = !total ? 'Nothing was added' : concerts && festivals ? `${total} shows added` : concerts ? `${count(concerts, 'concert')} added` : `${count(festivals, 'festival')} added`;

  return (
    <div className="import-done glass-panel">
      <div className={`import-done-top${fan.length && total ? '' : ' bare'}`} aria-hidden="true">
        {total > 0 && fan.map((url, i) => {
          const from = i - (fan.length - 1) / 2; // from the middle one
          return (
            <span
              key={url}
              className="import-done-photo"
              style={{ '--from': from, animationDelay: `${i * 70}ms` } as CSSProperties}
            >
              <CoverImage src={url} size="tile" className="import-photo" eager />
            </span>
          );
        })}
        <span className={`import-done-tick${total ? '' : ' none'}`}><FontAwesomeIcon icon={total ? faCheck : faXmark} /></span>
      </div>
      <h2 role="status">{title}</h2>
      {concerts > 0 && festivals > 0 && (
        <ul className="import-done-counts">
          <li><strong>{concerts}</strong> {concerts === 1 ? 'concert' : 'concerts'}</li>
          <li><strong>{festivals}</strong> {festivals === 1 ? 'festival' : 'festivals'}</li>
        </ul>
      )}
      {total > 0 && <p>Open any of them to give it stars, add photos, or add the friends you went with.</p>}
      {failed.length > 0 && (
        <Notice className="import-done-failed">
          <strong>{count(failed.length, 'show')} couldn’t be added.</strong> You can add {failed.length === 1 ? 'it' : 'them'} by hand.
          <ul>{failed.map((name, i) => <li key={i}>{name}</li>)}</ul>
        </Notice>
      )}
      <div className="import-done-actions">
        <button type="button" className="import-orders-primary glass glass-primary" onClick={() => { window.location.href = '/'; }}>
          See my shows <FontAwesomeIcon icon={faArrowRight} />
        </button>
        <button type="button" className="import-orders-primary glass" onClick={onAgain}><FontAwesomeIcon icon={faPlus} /> Import more</button>
      </div>
    </div>
  );
}
