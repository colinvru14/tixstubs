import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faArrowUpFromBracket, faDownload } from '@fortawesome/free-solid-svg-icons';
import { Notice } from '../../../CrowdNote/Message';
import { Concert } from '../Home';
import { HEIGHT, WIDTH, drawCard, loadPhoto } from './drawCard';
import './css/ShareCard.css';

interface Props {
  concert: Concert;
  upcoming: boolean;
  onClose: () => void;
}

/** A picture of the stub to post somewhere, with what it says up to you. It's drawn in the browser and goes nowhere by itself. */
export function ShareCard({ concert, upcoming, onClose }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const [photo, setPhoto] = useState<ImageBitmap | null | undefined>(); // undefined: loading
  const [rating, setRating] = useState(true);
  const [note, setNote] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [failed, setFailed] = useState('');

  useEffect(() => {
    let current = true;
    loadPhoto(concert.cover_img).then((loaded) => current && setPhoto(loaded));
    return () => {
      current = false;
    };
  }, [concert.cover_img]);

  // made ahead of time: a browser only opens its share menu straight after a tap
  useEffect(() => {
    if (photo === undefined || !canvas.current) return;
    let current = true;
    setFile(null);
    drawCard(canvas.current, concert, photo, upcoming, { rating, note });
    const name = `${concert.artist.replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '') || 'show'}-${concert.date}.jpg`;
    canvas.current.toBlob((blob) => {
      if (!current) return;
      if (blob) setFile(new File([blob], name, { type: 'image/jpeg' }));
      else setFailed('The picture couldn’t be made in this browser.');
    }, 'image/jpeg', 0.92);
    return () => {
      current = false;
    };
  }, [concert, photo, upcoming, rating, note]);

  // over the show's pop-up, which mustn't close along with it
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    closeButton.current?.focus({ preventScroll: true });
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.stopImmediatePropagation();
      onClose();
    };
    window.addEventListener('keydown', onKey, true);
    return () => {
      window.removeEventListener('keydown', onKey, true);
      opener?.focus?.({ preventScroll: true });
    };
  }, [onClose]);

  const canShare = file !== null && typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] });

  const share = () => {
    if (!file) return;
    setFailed('');
    navigator.share({ files: [file] }).catch((error) => {
      if (error?.name !== 'AbortError') setFailed('That couldn’t be shared from here. Save the picture and post it yourself.');
    });
  };

  const save = () => {
    if (!file) return;
    const link = document.createElement('a');
    link.href = URL.createObjectURL(file);
    link.download = file.name;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(link.href), 60000);
  };

  return createPortal(
    <div className="share-card" onClick={onClose}>
      <div className="share-card-panel" role="dialog" aria-modal="true" aria-label={`Share ${concert.artist}`} onClick={(e) => e.stopPropagation()}>
        <div className="share-card-picture">
          <canvas ref={canvas} width={WIDTH} height={HEIGHT} role="img" aria-label={`Your stub for ${concert.artist} as a picture`} />
          {photo === undefined && <span className="skeleton share-card-loading" />}
        </div>
        <div className="share-card-side">
          <h2>Share your stub</h2>
          <p>Sized for Instagram Stories. It only goes where you post it, so choose what it says.</p>
          {concert.rating !== null && (
            <label className="account-switch">
              <span><strong>Your rating</strong>{concert.favourite_song && <small>And your favourite song</small>}</span>
              <input type="checkbox" role="switch" checked={rating} onChange={() => setRating(!rating)} />
            </label>
          )}
          {concert.rating_note && (
            <label className="account-switch">
              <span><strong>Your note</strong></span>
              <input type="checkbox" role="switch" checked={note} onChange={() => setNote(!note)} />
            </label>
          )}
          {failed && <Notice>{failed}</Notice>}
          <div className="share-card-actions">
            {canShare && <button type="button" className="glass glass-primary" onClick={share}><FontAwesomeIcon icon={faArrowUpFromBracket} /> Share</button>}
            <button type="button" className={`glass${canShare ? '' : ' glass-primary'}`} onClick={save} disabled={!file}><FontAwesomeIcon icon={faDownload} /> Save picture</button>
            <button type="button" className="glass" onClick={onClose} ref={closeButton}>Close</button>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
