/*
 * Shrinks a video in the browser before it's uploaded: at most 1080p, H.264 at about 6 Mbit/s and
 * AAC audio, in an MP4 that starts playing straight away. The server can't re-encode video, so this
 * is where it happens. Mediabunny (loaded only when a video is picked) drives the browser's own
 * WebCodecs encoder, usually the phone's hardware one.
 *
 * Returns null when it's better to send the original: the browser can't encode, the video is
 * already small enough, or the result wouldn't be smaller. Location and other tags aren't copied.
 */

const LONG_SIDE = 1920;
const SHORT_SIDE = 1080;
const VIDEO_BITRATE = 6_000_000;
const AUDIO_BITRATE = 128_000;
/** Below this many bits a second (video and audio together), a 1080p-or-smaller H.264 file is left alone. */
const SMALL_ENOUGH = 8_500_000;

export const canCompress = () =>
  typeof window !== 'undefined' && 'VideoEncoder' in window && 'VideoDecoder' in window && window.isSecureContext;

export async function compressVideo(file: File, onProgress: (share: number) => void, stop: AbortSignal): Promise<File | null> {
  if (!canCompress()) return null;
  const mb = await import('mediabunny');
  const input = new mb.Input({ source: new mb.BlobSource(file), formats: mb.ALL_FORMATS });
  try {
    const video = await input.getPrimaryVideoTrack();
    if (!video || !(await video.canDecode())) return null;
    const audio = await input.getPrimaryAudioTrack();
    const seconds = await input.computeDuration();
    const w = video.displayWidth;
    const h = video.displayHeight;
    const scale = Math.min(1, LONG_SIDE / Math.max(w, h), SHORT_SIDE / Math.min(w, h));
    const bitsPerSecond = seconds > 0 ? (file.size * 8) / seconds : Infinity;
    if (scale === 1 && video.codec === 'avc' && bitsPerSecond <= SMALL_ENOUGH) return null;

    // even sizes, which H.264 encoders want
    const width = Math.max(2, Math.round((w * scale) / 2) * 2);
    const height = Math.max(2, Math.round((h * scale) / 2) * 2);
    if (!(await mb.canEncodeVideo('avc', { width, height, quality: new mb.Quality({ bitrate: VIDEO_BITRATE }) }))) return null;
    const audioOk = !audio || audio.codec === 'aac' || (await mb.canEncodeAudio('aac', { quality: new mb.Quality({ bitrate: AUDIO_BITRATE }) }));
    if (!audioOk) return null;

    // the hardware route first; if the browser's hardware path fails part-way, once more in software
    let buffer: ArrayBuffer | null = null;
    for (const hardwareAcceleration of ['no-preference', 'prefer-software'] as const) {
      try {
        const target = new mb.BufferTarget();
        const output = new mb.Output({ format: new mb.Mp4OutputFormat({ fastStart: 'in-memory' }), target });
        const conversion = await mb.Conversion.init({
          input,
          output,
          tracks: 'primary',
          video: { codec: 'avc', width, height, fit: 'contain', quality: new mb.Quality({ bitrate: VIDEO_BITRATE, bitrateMode: 'variable' }), forceTranscode: true, hardwareAcceleration },
          // AAC from a phone is copied as it is; anything else becomes AAC
          audio: { codec: 'aac', quality: new mb.Quality({ bitrate: AUDIO_BITRATE }) },
          tags: {},
          showWarnings: false,
        });
        if (!conversion.isValid || stop.aborted) return null;
        const cancel = () => void conversion.cancel();
        stop.addEventListener('abort', cancel);
        onProgress(0);
        conversion.onProgress = (share) => onProgress(Math.min(1, share));
        try {
          await conversion.execute();
        } finally {
          stop.removeEventListener('abort', cancel);
        }
        buffer = target.buffer;
        break;
      } catch {
        if (stop.aborted) return null; // they chose to send the original
        // otherwise try the next way, or send the original
      }
    }
    if (!buffer || buffer.byteLength >= file.size * 0.9) return null;
    const name = file.name.replace(/\.[^.]+$/, '') + '.mp4';
    return new File([buffer], name, { type: 'video/mp4' });
  } catch {
    return null; // send the original
  } finally {
    input.dispose();
  }
}
