import { useEffect, useRef, useState } from 'react';
import { isPreloaded, usesOriginal } from './coverCache';

/**
 * Ticketmaster photos are stored as the original upload ("..._SOURCE"), which can be 8000 pixels
 * wide and several megabytes. Ticketmaster serves the same photo in fixed sizes under a different
 * ending, so ask for one that fits. A few photos only exist at full size; those use the original.
 */
const TICKETMASTER = /^(https:\/\/s1\.ticketm\.net\/dam\/.+?)_(SOURCE|(?:RETINA|TABLET|RECOMENDATION|ARTIST|EVENT|CUSTOM)[A-Z_]*_\d+_\d+\.jpg)$/;

export type CoverSize = 'tile' | 'hero';

/** How wide a tile is drawn, so the browser can pick between the tile sizes below. */
export const TILE_SIZES = '(max-width: 760px) 100vw, (max-width: 1180px) 50vw, 430px';

/** One link per size: the default for a tile (1136 wide) or the pop-up's photo (2048 wide). */
export function coverUrl(url: string, size: CoverSize): string {
  const match = TICKETMASTER.exec(url ?? '');
  if (!match) return url;
  return match[1] + (size === 'hero' ? '_TABLET_LANDSCAPE_LARGE_16_9.jpg' : '_RETINA_LANDSCAPE_16_9.jpg');
}

/** For tiles: 640 and 1136 wide, so a normal screen loads (and holds in memory) the smaller one. */
export function tileSrcSet(url: string): string | undefined {
  const match = TICKETMASTER.exec(url ?? '');
  return match ? `${match[1]}_RETINA_PORTRAIT_16_9.jpg 640w, ${match[1]}_RETINA_LANDSCAPE_16_9.jpg 1136w` : undefined;
}

interface Props {
  src: string;
  size: CoverSize;
  className: string;
  /** Load straight away instead of when it's about to scroll into view. */
  eager?: boolean;
}

/**
 * A cover photo at a sensible size. Tile photos are normally loaded and decoded ahead of time
 * (coverCache), so they're drawn at once; any other photo loads when near the screen and fades in.
 */
export function CoverImage({ src, size, className, eager }: Props) {
  const ready = size === 'tile' && isPreloaded(src);
  const [original, setOriginal] = useState(usesOriginal(src));
  const [loaded, setLoaded] = useState(ready);
  const img = useRef<HTMLImageElement>(null);

  // A new photo starts hidden until it has loaded. But a photo the browser already has can finish
  // loading before this runs (and React's dev mode runs it twice), so check rather than assume:
  // hiding a photo that's already loaded would leave it invisible, as no load event comes after.
  useEffect(() => {
    setOriginal(usesOriginal(src));
    const done = img.current?.complete && (img.current.naturalWidth ?? 0) > 0;
    setLoaded((size === 'tile' && isPreloaded(src)) || Boolean(done));
  }, [src, size]);

  if (!src) return null; // no photo: the gradient behind shows

  const srcSet = size === 'tile' && !original ? tileSrcSet(src) : undefined;

  return (
    <img
      ref={img}
      className={`${className}${loaded ? ' loaded' : ''}`}
      src={original ? src : coverUrl(src, size)}
      srcSet={srcSet}
      sizes={srcSet ? TILE_SIZES : undefined}
      alt=""
      loading={eager || ready ? 'eager' : 'lazy'}
      decoding="async"
      draggable={false}
      onLoad={() => setLoaded(true)}
      onError={() => {
        if (!original) setOriginal(true);
      }}
    />
  );
}
