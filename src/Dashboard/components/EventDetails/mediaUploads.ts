import { useEffect, useState } from 'react';
import { api } from '../../../api';
import { Person } from '../People';
import { canCompress, compressVideo } from './compressVideo';

export interface MediaItem {
  id: number;
  kind: 'photo' | 'video';
  status: 'uploading' | 'ready' | 'failed';
  file: string;
  thumb: string;
  width: number;
  height: number;
  duration: number | null;
  created_at: string;
  mine: boolean;
  by: Person;
}

export interface MediaLimits {
  chunk: number;
  photo_bytes: number;
  video_bytes: number;
  video_seconds: number;
}

/** A file on its way up, shown as a tile with its progress until it's ready. */
export interface Upload {
  key: string;
  concertId: number;
  name: string;
  kind: 'photo' | 'video';
  preview: string | null; // an object URL, for photos
  sent: number;
  total: number;
  state: 'waiting' | 'compressing' | 'sending' | 'processing' | 'failed';
  shrunk: number; // how far compressing has got, 0 to 1
  secondsLeft: number | null; // a guess, once compressing has been going a little while
  error: string | null;
}

export const mediaUrl = (file: string) => `/api/media/?f=${encodeURIComponent(file)}`;

const errorText = (e: unknown, fallback: string) =>
  (e as { response?: { data?: { message?: string } } }).response?.data?.message || fallback;

/*
 * The upload queue lives outside the pop-up, so closing it doesn't stop what's being sent. Files go
 * one at a time, in pieces, retrying a piece a few times before giving up.
 */
let uploads: Upload[] = [];
const listeners = new Set<() => void>();
const doneListeners = new Set<(concertId: number, item: MediaItem) => void>();
let running = false;
const files = new Map<string, File>();
const limits = new Map<string, MediaLimits>();
const stops = new Map<string, AbortController>();

/** Stops compressing a video and sends it as it is. */
export const sendOriginal = (key: string) => stops.get(key)?.abort();

function set(key: string, change: Partial<Upload>) {
  uploads = uploads.map((u) => (u.key === key ? { ...u, ...change } : u));
  listeners.forEach((l) => l());
}

function remove(key: string) {
  const gone = uploads.find((u) => u.key === key);
  if (gone?.preview) URL.revokeObjectURL(gone.preview);
  uploads = uploads.filter((u) => u.key !== key);
  files.delete(key);
  limits.delete(key);
  listeners.forEach((l) => l());
}

/** Clears a failed upload's tile. */
export const dismissUpload = remove;

/** Is anything still being sent? (The page warns before it's closed.) */
const busy = () => uploads.some((u) => u.state !== 'failed');

window.addEventListener('beforeunload', (e) => {
  if (busy()) {
    e.preventDefault();
    e.returnValue = '';
  }
});

/** How long a video is, read in the browser (null if it can't tell). */
function videoSeconds(file: File): Promise<number | null> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const video = document.createElement('video');
    const done = (value: number | null) => {
      URL.revokeObjectURL(url);
      resolve(value);
    };
    video.preload = 'metadata';
    video.onloadedmetadata = () => done(Number.isFinite(video.duration) ? video.duration : null);
    video.onerror = () => done(null);
    window.setTimeout(() => done(null), 8000);
    video.src = url;
  });
}

/** Queues files for a concert. Ones that are too big or long get a failed tile saying so. */
export async function addUploads(concertId: number, chosen: File[], limit: MediaLimits) {
  for (const file of chosen) {
    const kind = file.type.startsWith('video/') || /\.(mov|mp4|m4v|webm)$/i.test(file.name) ? 'video' : 'photo';
    const key = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    let error: string | null = null;
    if (kind === 'photo' && !file.type.startsWith('image/') && file.type !== '') error = 'That isn’t a photo or video.';
    else if (kind === 'photo' && file.size > limit.photo_bytes) error = 'Photos can be up to 30 MB.';
    // a big video may fit once it's compressed, so that's checked after
    else if (kind === 'video' && file.size > limit.video_bytes && !canCompress()) error = 'Videos can be up to 1 GB.';
    else if (kind === 'video') {
      const seconds = await videoSeconds(file);
      if (seconds !== null && seconds > limit.video_seconds + 2) error = 'Videos can be up to 3 minutes long. Trim it and try again.';
    }
    uploads = [
      ...uploads,
      {
        key,
        concertId,
        name: file.name,
        kind,
        preview: kind === 'photo' && !error ? URL.createObjectURL(file) : null,
        sent: 0,
        total: file.size,
        shrunk: 0,
        secondsLeft: null,
        state: error ? 'failed' : 'waiting',
        error,
      },
    ];
    if (!error) {
      files.set(key, file);
      limits.set(key, limit);
    }
    listeners.forEach((l) => l());
  }
  void run();
}

async function run() {
  if (running) return;
  running = true;
  try {
    for (;;) {
      const next = uploads.find((u) => u.state === 'waiting');
      if (!next) break;
      await send(next, files.get(next.key)!, limits.get(next.key)!);
    }
  } finally {
    running = false;
  }
}

async function send(upload: Upload, original: File, limit: MediaLimits) {
  let file = original;
  try {
    if (upload.kind === 'video') {
      set(upload.key, { state: 'compressing', shrunk: 0, secondsLeft: null });
      const stop = new AbortController();
      stops.set(upload.key, stop);
      let began = 0;
      file =
        (await compressVideo(
          original,
          (shrunk) => {
            const now = performance.now();
            if (shrunk === 0 || !began) began = now; // the clock starts again if it has to retry
            const elapsed = (now - began) / 1000;
            const secondsLeft = shrunk > 0.03 && elapsed > 4 ? (elapsed / shrunk) * (1 - shrunk) : null;
            set(upload.key, { shrunk, secondsLeft });
          },
          stop.signal,
        ).finally(() => stops.delete(upload.key))) ?? original;
      if (file.size > limit.video_bytes) {
        set(upload.key, { state: 'failed', error: 'Videos can be up to 1 GB.' });
        files.delete(upload.key);
        return;
      }
      set(upload.key, { total: file.size });
    }
    set(upload.key, { state: 'sending' });
    const { data } = await api.post<{ id: number; chunk: number }>('stub-media/', { kind: upload.kind, size: file.size }, { params: { id: upload.concertId } });
    let offset = 0;
    let tries = 0;
    while (offset < file.size) {
      const start = offset;
      const piece = file.slice(start, start + data.chunk);
      try {
        const res = await api.put<{ received: number }>('stub-media/chunk/', piece, {
          params: { media: data.id, offset: start },
          headers: { 'Content-Type': 'application/octet-stream' },
          onUploadProgress: (p) => set(upload.key, { sent: start + (p.loaded ?? 0) }),
        });
        offset = res.data.received;
        tries = 0;
      } catch (e) {
        const received = (e as { response?: { status?: number; data?: { received?: number } } }).response;
        if (received?.status === 409 && typeof received.data?.received === 'number') {
          offset = received.data.received; // the server has a different amount: carry on from there
        } else if (++tries >= 4 || (received?.status && received.status < 500 && received.status !== 408)) {
          throw e;
        } else {
          const wait = 1500 * tries;
          await new Promise((r) => setTimeout(r, wait));
        }
      }
      set(upload.key, { sent: offset });
    }
    set(upload.key, { state: 'processing' });
    const { data: done } = await api.post<{ item: MediaItem }>('stub-media/finish/', {}, { params: { media: data.id } });
    doneListeners.forEach((l) => l(upload.concertId, done.item));
    remove(upload.key);
  } catch (e) {
    set(upload.key, { state: 'failed', error: errorText(e, 'The upload didn’t go through. Please try again.') });
    files.delete(upload.key);
  }
}

/** The uploads for one concert, kept up to date. */
export function useUploads(concertId: number): Upload[] {
  const [, rerender] = useState(0);
  useEffect(() => {
    const listener = () => rerender((n) => n + 1);
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }, []);
  return uploads.filter((u) => u.concertId === concertId);
}

/** Calls back when an upload for any concert finishes. */
export function useUploadDone(callback: (concertId: number, item: MediaItem) => void) {
  useEffect(() => {
    doneListeners.add(callback);
    return () => {
      doneListeners.delete(callback);
    };
  }, [callback]);
}
