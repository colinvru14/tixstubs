import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import {
  faCamera, faChevronLeft, faChevronRight, faCircleExclamation, faDownload, faPlay, faPlus, faTrashCan, faVideo, faXmark,
} from '@fortawesome/free-solid-svg-icons';
import { SheetEmpty } from '../../../CrowdNote/Message';
import { api } from '../../../api';
import { Avatar, fullName, timeAgo } from '../People';
import { SafetyButton } from '../Safety';
import { SheetSection } from './EventSheet';
import { MediaItem, MediaLimits, Upload, addUploads, dismissUpload, mediaUrl, useUploadDone, useUploads } from './mediaUploads';
import { StubRef, isFestivalRef, stubParams } from './stubRef';
import './css/Media.css';

interface MediaData {
  items: MediaItem[];
  limits: MediaLimits;
  available: boolean;
}

const clock = (seconds: number | null) => {
  if (seconds === null) return '';
  const s = Math.round(seconds);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

/**
 * Photos and videos from the show, shared by everyone on its stub: you see everyone's and add your
 * own. Refreshed every 20 seconds while the pop-up is open, so friends' uploads turn up.
 */
export function MediaSection({ stub, onShared }: { stub: StubRef; onShared: () => void }) {
  const [data, setData] = useState<MediaData | null>(null);
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState<number | null>(null); // index into the ready items
  const input = useRef<HTMLInputElement>(null);
  const uploads = useUploads(stub);

  const reload = useCallback(
    () =>
      api
        .get<MediaData>('stub-media/', { params: stubParams(stub) })
        .then(({ data }) => {
          setData(data);
          setFailed(false);
        })
        .catch(() => setFailed(true)),
    [stub],
  );

  useEffect(() => {
    reload();
    const timer = window.setInterval(() => document.visibilityState === 'visible' && reload(), 20000);
    return () => window.clearInterval(timer);
  }, [reload]);

  useUploadDone(
    useCallback(
      (from: StubRef, item: MediaItem) => {
        if (from !== stub) return;
        setData((d) => (d ? { ...d, items: [...d.items.filter((i) => i.id !== item.id), item] } : d));
        onShared(); // the first one shares it, so the stub may be new
      },
      [stub, onShared],
    ),
  );

  const ready = data?.items.filter((i) => i.status === 'ready') ?? [];
  const failedOnes = data?.items.filter((i) => i.status === 'failed') ?? [];
  const processing = data?.items.filter((i) => i.status === 'processing') ?? [];
  const count = ready.length;

  const pick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const chosen = Array.from(e.target.files ?? []);
    e.target.value = '';
    if (chosen.length && data) addUploads(stub, chosen, data.limits);
  };

  const removeItem = (item: MediaItem) =>
    api.delete('stub-media/', { params: { media: item.id } }).then(() => {
      setData((d) => (d ? { ...d, items: d.items.filter((i) => i.id !== item.id) } : d));
    });

  return (
    <SheetSection title="Photos & videos" tab="photos" badge={count > 0 ? String(count) : undefined}>
      {failed && !data ? (
        <SheetEmpty icon={<FontAwesomeIcon icon={faCircleExclamation} />}>Photos and videos couldn’t be loaded.</SheetEmpty>
      ) : !data ? (
        <div className="media-grid" aria-label="Loading">
          {[0, 1, 2].map((i) => <div key={i} className="media-tile skeleton" />)}
        </div>
      ) : !data.available && count === 0 && processing.length === 0 ? (
        <SheetEmpty icon={<FontAwesomeIcon icon={faCamera} />}>Photos and videos aren’t available yet.</SheetEmpty>
      ) : (
        <>
          {count === 0 && processing.length === 0 && uploads.length === 0 && failedOnes.length === 0 ? (
            <button type="button" className="media-empty" onClick={() => input.current?.click()} disabled={!data.available}>
              <span className="media-empty-icon" aria-hidden="true"><FontAwesomeIcon icon={faCamera} /></span>
              <span>
                <strong>Add photos and videos from the {isFestivalRef(stub) ? 'festival' : 'show'}</strong>
                Everyone on this {isFestivalRef(stub) ? 'festival' : 'show'} sees them, and friends you add later too. Videos up to 2 minutes.
              </span>
            </button>
          ) : (
            <div className="media-grid">
              {ready.map((item, index) => (
                <MediaTile key={item.id} item={item} onOpen={() => setOpen(index)} />
              ))}
              {processing.map((item) => <ProcessingTile key={item.id} item={item} onRemove={removeItem} />)}
              {uploads.map((u) => <UploadTile key={u.key} upload={u} />)}
              {failedOnes.map((item) => (
                <div key={item.id} className="media-tile media-failed">
                  <FontAwesomeIcon icon={faCircleExclamation} />
                  <span>That {item.kind} couldn’t be used.</span>
                  <button type="button" className="glass" onClick={() => removeItem(item)}>Clear</button>
                </div>
              ))}
              {data.available && (
                <button type="button" className="media-tile media-add" onClick={() => input.current?.click()} aria-label="Add photos or videos">
                  <FontAwesomeIcon icon={faPlus} />
                  <span>Add</span>
                </button>
              )}
            </div>
          )}
          <input
            ref={input}
            type="file"
            accept="image/*,video/mp4,video/quicktime,video/webm,.mov,.mp4,.m4v,.webm"
            multiple
            hidden
            onChange={pick}
          />
        </>
      )}
      {open !== null && ready[open] && (
        <Lightbox
          items={ready}
          index={open}
          onIndex={setOpen}
          onClose={() => setOpen(null)}
          onRemove={(item) => removeItem(item).then(() => setOpen((i) => (i === null || ready.length <= 1 ? null : Math.min(i, ready.length - 2))))}
        />
      )}
    </SheetSection>
  );
}

function MediaTile({ item, onOpen }: { item: MediaItem; onOpen: () => void }) {
  const label = `${item.kind === 'video' ? 'Video' : 'Photo'} from ${fullName(item.by)}`;
  return (
    <button type="button" className="media-tile" onClick={onOpen} aria-label={label} title={label}>
      {item.thumb ? (
        <img src={mediaUrl(item.thumb)} alt="" loading="lazy" decoding="async" draggable={false} />
      ) : (
        <span className="media-no-thumb" aria-hidden="true"><FontAwesomeIcon icon={item.kind === 'video' ? faVideo : faCamera} /></span>
      )}
      {item.kind === 'video' && (
        <span className="media-play" aria-hidden="true">
          <FontAwesomeIcon icon={faPlay} />
          {item.duration !== null && <span>{clock(item.duration)}</span>}
        </span>
      )}
      <span className="media-by" aria-hidden="true"><Avatar person={item.by} size={24} /></span>
    </button>
  );
}

/** A video that's in, but which the server is still making smaller. Nobody has to wait for it. */
function ProcessingTile({ item, onRemove }: { item: MediaItem; onRemove: (item: MediaItem) => Promise<void> }) {
  const [removing, setRemoving] = useState(false);
  const percent = Math.round((item.progress ?? 0) * 100);
  const remove = () => {
    setRemoving(true);
    onRemove(item).catch(() => setRemoving(false));
  };
  return (
    <div className="media-tile media-upload processing" title={`${item.mine ? 'Your video' : `Video from ${fullName(item.by)}`} is being processed. You can close this, it carries on.`}>
      {item.thumb ? <img src={mediaUrl(item.thumb)} alt="" /> : <span className="media-no-thumb" aria-hidden="true"><FontAwesomeIcon icon={faVideo} /></span>}
      {item.mine && (
        <button type="button" className="media-cancel" onClick={remove} disabled={removing} aria-label="Remove this video" title="Remove">
          <FontAwesomeIcon icon={faXmark} />
        </button>
      )}
      <div className="media-progress" role="progressbar" aria-label="Processing video" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}>
        <span className="media-progress-label">{percent > 0 ? `Processing ${percent}%` : 'Processing…'}</span>
        <span className="media-progress-bar"><span style={{ width: `${Math.max(percent, 4)}%` }} /></span>
      </div>
    </div>
  );
}

function UploadTile({ upload }: { upload: Upload }) {
  const share = upload.total ? Math.min(1, upload.sent / upload.total) : 0;
  return (
    <div className={`media-tile media-upload ${upload.state}`} title={upload.name}>
      {upload.preview ? <img src={upload.preview} alt="" /> : <span className="media-no-thumb" aria-hidden="true"><FontAwesomeIcon icon={upload.kind === 'video' ? faVideo : faCamera} /></span>}
      {upload.state === 'failed' ? (
        <div className="media-upload-failed" role="alert">
          <span>{upload.error}</span>
          <button type="button" className="glass" onClick={() => dismissUpload(upload.key)}>OK</button>
        </div>
      ) : (
        <div className="media-progress" role="progressbar" aria-label={`Uploading ${upload.name}`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(share * 100)}>
          <span className="media-progress-label">
            {upload.state === 'waiting'
              ? 'Waiting…'
              : upload.state === 'processing'
                ? 'Finishing…'
                : `${Math.round(share * 100)}%`}
          </span>
          <span className="media-progress-bar">
            <span style={{ width: `${(upload.state === 'processing' ? 1 : share) * 100}%` }} />
          </span>
        </div>
      )}
    </div>
  );
}

interface LightboxProps {
  items: MediaItem[];
  index: number;
  onIndex: (index: number) => void;
  onClose: () => void;
  onRemove: (item: MediaItem) => Promise<void>;
}

/** One photo or video at a time, full screen: arrows, swipes and the keyboard move between them. */
function Lightbox({ items, index, onIndex, onClose, onRemove }: LightboxProps) {
  const item = items[index];
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [unplayable, setUnplayable] = useState(false);
  const swipe = useRef<{ x: number; y: number } | null>(null);
  const go = useCallback((step: number) => onIndex((index + step + items.length) % items.length), [index, items.length, onIndex]);

  useEffect(() => {
    setConfirming(false);
    setUnplayable(false);
  }, [item.id]);

  useEffect(() => {
    // in the capture phase, so Escape closes this and not the concert pop-up under it
    const onKey = (e: KeyboardEvent) => {
      if (document.querySelector('.safety')) return; // a report being written over it
      if (e.key === 'Escape') onClose();
      else if (e.key === 'ArrowRight') go(1);
      else if (e.key === 'ArrowLeft') go(-1);
      else return;
      e.stopImmediatePropagation();
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [go, onClose]);

  const remove = () => {
    setBusy(true);
    onRemove(item).finally(() => setBusy(false));
  };

  return createPortal(
    <div
      className="lightbox"
      role="dialog"
      aria-modal="true"
      aria-label={`${item.kind === 'video' ? 'Video' : 'Photo'} ${index + 1} of ${items.length}`}
      onPointerDown={(e) => {
        // not on the video (its controls scrub) or the buttons
        swipe.current = (e.target as HTMLElement).closest('video, button, a') ? null : { x: e.clientX, y: e.clientY };
      }}
      onPointerUp={(e) => {
        const s = swipe.current;
        swipe.current = null;
        if (!s) return;
        const dx = e.clientX - s.x;
        if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(e.clientY - s.y) * 1.5) go(dx < 0 ? 1 : -1);
      }}
    >
      <div className="lightbox-top">
        <div className="lightbox-who">
          <Avatar person={item.by} size={34} />
          <span>
            <strong>{item.mine ? 'You' : fullName(item.by)}</strong>
            <span>{timeAgo(item.created_at)} · {index + 1} of {items.length}</span>
          </span>
        </div>
        <div className="lightbox-actions">
          {item.mine && !confirming && (
            <button type="button" className="glass lightbox-icon" onClick={() => setConfirming(true)} aria-label="Remove" title="Remove">
              <FontAwesomeIcon icon={faTrashCan} />
            </button>
          )}
          {confirming && (
            <>
              <button type="button" className="glass" onClick={() => setConfirming(false)} disabled={busy}>Keep</button>
              <button type="button" className="glass glass-danger" onClick={remove} disabled={busy}>{busy ? 'Removing…' : 'Remove'}</button>
            </>
          )}
          {!item.mine && <SafetyButton person={item.by} target={{ kind: 'media', id: item.id, video: item.kind === 'video' }} className="glass lightbox-icon" />}
          <button type="button" className="glass lightbox-icon" onClick={onClose} aria-label="Close" title="Close">
            <FontAwesomeIcon icon={faXmark} />
          </button>
        </div>
      </div>

      <div className="lightbox-stage" onClick={(e) => e.target === e.currentTarget && onClose()}>
        {item.kind === 'photo' ? (
          <img key={item.id} src={mediaUrl(item.file)} alt={`Added by ${fullName(item.by)}`} draggable={false} />
        ) : unplayable ? (
          <div className="lightbox-unplayable">
            <FontAwesomeIcon icon={faVideo} />
            <p>This video doesn’t play in this browser. It may be in a format only some devices play (such as HEVC).</p>
            <a className="glass" href={mediaUrl(item.file)} download>
              <FontAwesomeIcon icon={faDownload} /> Download it
            </a>
          </div>
        ) : (
          <video
            key={item.id}
            src={mediaUrl(item.file)}
            poster={item.thumb ? mediaUrl(item.thumb) : undefined}
            controls
            autoPlay
            playsInline
            onError={() => setUnplayable(true)}
          />
        )}
      </div>

      {items.length > 1 && (
        <>
          <button type="button" className="glass lightbox-nav prev" onClick={() => go(-1)} aria-label="Previous">
            <FontAwesomeIcon icon={faChevronLeft} />
          </button>
          <button type="button" className="glass lightbox-nav next" onClick={() => go(1)} aria-label="Next">
            <FontAwesomeIcon icon={faChevronRight} />
          </button>
        </>
      )}
    </div>,
    document.body,
  );
}
