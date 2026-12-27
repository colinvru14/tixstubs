import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faMagnifyingGlassMinus, faMagnifyingGlassPlus } from '@fortawesome/free-solid-svg-icons';
import { Notice } from '../../../CrowdNote/Message';

/** The circle the picture is framed in, in CSS pixels, and the size of the square that's uploaded. */
const FRAME = 280;
const OUTPUT = 512;
const MAX_ZOOM = 4;

interface Props {
  file: File;
  busy: boolean;
  error: string | null;
  onCancel: () => void;
  onSave: (square: Blob) => void;
}

/**
 * Framing a new profile photo: drag the picture inside the circle and zoom with the slider (or the
 * mouse wheel, or the arrow and +/- keys). Saving crops that square in the browser and hands it on.
 */
export function PhotoCropper({ file, busy, error, onCancel, onSave }: Props) {
  const [image, setImage] = useState<HTMLImageElement | null>(null);
  const [failed, setFailed] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 }); // the picture's centre, from the circle's centre
  const drag = useRef<{ id: number; x: number; y: number; start: { x: number; y: number } } | null>(null);

  useEffect(() => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    let current = true; // a picture from an earlier run of this effect may still report in
    img.onload = () => current && setImage(img);
    img.onerror = () => current && setFailed(true);
    img.src = url;
    return () => {
      current = false;
      URL.revokeObjectURL(url);
    };
  }, [file]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && !busy && onCancel();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [busy, onCancel]);

  // the picture always covers the circle: at zoom 1 its short side just fits
  const scale = image ? (FRAME / Math.min(image.naturalWidth, image.naturalHeight)) * zoom : 1;
  const clamp = useCallback(
    (o: { x: number; y: number }, s = scale) => {
      if (!image) return o;
      const maxX = Math.max(0, (image.naturalWidth * s - FRAME) / 2);
      const maxY = Math.max(0, (image.naturalHeight * s - FRAME) / 2);
      return { x: Math.min(maxX, Math.max(-maxX, o.x)), y: Math.min(maxY, Math.max(-maxY, o.y)) };
    },
    [image, scale],
  );

  const zoomTo = (next: number) => {
    if (!image) return;
    const z = Math.min(MAX_ZOOM, Math.max(1, next));
    const s = (FRAME / Math.min(image.naturalWidth, image.naturalHeight)) * z;
    // keep the same spot in the middle of the circle
    setOffset((o) => clamp({ x: (o.x * z) / zoom, y: (o.y * z) / zoom }, s));
    setZoom(z);
  };

  const onPointerDown = (e: React.PointerEvent) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, start: offset };
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    setOffset(clamp({ x: d.start.x + e.clientX - d.x, y: d.start.y + e.clientY - d.y }));
  };
  const onPointerUp = (e: React.PointerEvent) => {
    if (drag.current?.id === e.pointerId) drag.current = null;
  };
  const onKeyDown = (e: React.KeyboardEvent) => {
    const step = e.shiftKey ? 40 : 10;
    const moves: Record<string, [number, number]> = { ArrowLeft: [step, 0], ArrowRight: [-step, 0], ArrowUp: [0, step], ArrowDown: [0, -step] };
    if (moves[e.key]) {
      e.preventDefault();
      setOffset((o) => clamp({ x: o.x + moves[e.key][0], y: o.y + moves[e.key][1] }));
    } else if (e.key === '+' || e.key === '=') {
      zoomTo(zoom + 0.2);
    } else if (e.key === '-') {
      zoomTo(zoom - 0.2);
    }
  };

  // wheel zoom needs a non-passive listener to keep the page from scrolling
  const frameRef = useRef<HTMLDivElement>(null);
  const zoomRef = useRef(zoomTo);
  zoomRef.current = zoomTo;
  const zoomNow = useRef(zoom);
  zoomNow.current = zoom;
  useEffect(() => {
    const el = frameRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      zoomRef.current(zoomNow.current * Math.exp(-e.deltaY / 400));
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [image]);

  const save = () => {
    if (!image) return;
    const canvas = document.createElement('canvas');
    canvas.width = OUTPUT;
    canvas.height = OUTPUT;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const side = FRAME / scale;
    const sx = image.naturalWidth / 2 - (FRAME / 2 + offset.x) / scale;
    const sy = image.naturalHeight / 2 - (FRAME / 2 + offset.y) / scale;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, OUTPUT, OUTPUT);
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(image, sx, sy, side, side, 0, 0, OUTPUT, OUTPUT);
    canvas.toBlob((blob) => blob && onSave(blob), 'image/jpeg', 0.92);
  };

  // on <body>, so no card it's opened from can clip it or hold it in place
  return createPortal(
    <div className="cropper-backdrop" role="presentation" onMouseDown={(e) => e.target === e.currentTarget && !busy && onCancel()}>
      <div className="cropper" role="dialog" aria-modal="true" aria-labelledby="cropper-title">
        <h2 id="cropper-title">Frame your photo</h2>
        <p className="cropper-hint">Drag to move it, and zoom to fit.</p>
        <div
          ref={frameRef}
          className="cropper-frame"
          style={{ width: FRAME, height: FRAME }}
          tabIndex={0}
          role="application"
          aria-label="Photo framing. Arrow keys move it, plus and minus zoom."
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          onKeyDown={onKeyDown}
        >
          {image && (
            <img
              src={image.src}
              alt=""
              draggable={false}
              style={{
                width: image.naturalWidth * scale,
                height: image.naturalHeight * scale,
                transform: `translate(-50%, -50%) translate(${offset.x}px, ${offset.y}px)`,
              }}
            />
          )}
          {failed && <div className="cropper-failed"><Notice>That picture couldn’t be opened. Try a JPEG or PNG.</Notice></div>}
          <span className="cropper-ring" aria-hidden="true" />
        </div>
        <div className="cropper-zoom">
          <button type="button" className="glass" onClick={() => zoomTo(zoom - 0.25)} aria-label="Zoom out" disabled={!image || zoom <= 1}>
            <FontAwesomeIcon icon={faMagnifyingGlassMinus} />
          </button>
          <input
            type="range"
            min={1}
            max={MAX_ZOOM}
            step={0.01}
            value={zoom}
            onChange={(e) => zoomTo(Number(e.target.value))}
            aria-label="Zoom"
            disabled={!image}
          />
          <button type="button" className="glass" onClick={() => zoomTo(zoom + 0.25)} aria-label="Zoom in" disabled={!image || zoom >= MAX_ZOOM}>
            <FontAwesomeIcon icon={faMagnifyingGlassPlus} />
          </button>
        </div>
        {error && <Notice className="account-error">{error}</Notice>}
        <div className="cropper-actions">
          <button type="button" className="glass" onClick={onCancel} disabled={busy}>Cancel</button>
          <button type="button" className="glass glass-primary" onClick={save} disabled={!image || busy}>
            {busy ? 'Saving…' : 'Use this photo'}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
