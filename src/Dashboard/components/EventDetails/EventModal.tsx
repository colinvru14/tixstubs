import { ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import './css/EventModal.css';

interface Props {
  /** Read by screen readers as the dialog's name, e.g. the artist. */
  label: string;
  onClose: () => void;
  children: ReactNode;
}

/** How long the closing animation runs (matches .modal.closing in EventModal.css). */
const CLOSE_MS = 200;

/**
 * The pop-up an event opens in: a blurred backdrop and a sheet that springs up, then eases away
 * when closed. On phones it's a bottom sheet. Escape, the backdrop and the close button all close
 * it; the page behind doesn't scroll while it's open, and focus goes back to the tile afterwards.
 */
export function EventModal({ label, onClose, children }: Props) {
  const [closing, setClosing] = useState(false);
  const closeButton = useRef<HTMLButtonElement>(null);

  const close = useCallback(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      onClose();
      return;
    }
    setClosing(true);
    window.setTimeout(onClose, CLOSE_MS);
  }, [onClose]);

  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    closeButton.current?.focus({ preventScroll: true });
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = overflow;
      opener?.focus?.({ preventScroll: true });
    };
  }, [close]);

  // a link in it (a friend's profile) went to another page
  const { pathname } = useLocation();
  const openedOn = useRef(pathname);
  useEffect(() => {
    if (pathname !== openedOn.current) onClose();
  }, [pathname, onClose]);

  return (
    <div className={`modal${closing ? ' closing' : ''}`} onClick={close}>
      <div className="modal-frame" role="dialog" aria-modal="true" aria-label={label} onClick={(e) => e.stopPropagation()}>
        <div className="modal-content">
          <button type="button" className="modal-close glass" onClick={close} aria-label="Close" ref={closeButton}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
          </button>
          {children}
        </div>
      </div>
    </div>
  );
}
