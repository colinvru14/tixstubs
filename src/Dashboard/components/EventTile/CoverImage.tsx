import { useEffect, useState } from 'react';

/**
 * Ticketmaster photos are stored as the original upload ("..._SOURCE"), which can be 8000 pixels
 * wide and several megabytes. Ticketmaster serves the same photo in fixed sizes under a different
 * ending, so ask for one that fits: about 1100 wide for a tile, 2000 for the pop-up's photo.
 */
const TICKETMASTER = /^(https:\/\/s1\.ticketm\.net\/dam\/.+?)_(SOURCE|(?:RETINA|TABLET|RECOMENDATION|ARTIST|EVENT|CUSTOM)[A-Z_]*_\d+_\d+\.jpg)$/;

const SIZES = {
  tile: '_RETINA_LANDSCAPE_16_9.jpg', // 1136 × 639
  hero: '_TABLET_LANDSCAPE_LARGE_16_9.jpg', // 2048 × 1152
};

export type CoverSize = keyof typeof SIZES;

export function coverUrl(url: string, size: CoverSize): string {
  const match = TICKETMASTER.exec(url ?? '');
  return match ? match[1] + SIZES[size] : url;
}

interface Props {
  src: string;
  size: CoverSize;
  className: string;
  /** Load straight away instead of when it's about to scroll into view. */
  eager?: boolean;
}

/**
 * A cover photo at a sensible size. It loads when it's near the screen, decodes off the main thread,
 * and fades in. If Ticketmaster has no photo at that size, it falls back to the original.
 */
export function CoverImage({ src, size, className, eager }: Props) {
  const sized = coverUrl(src, size);
  const [current, setCurrent] = useState(sized);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    setCurrent(sized);
    setLoaded(false);
  }, [sized]);

  return (
    <img
      className={`${className}${loaded ? ' loaded' : ''}`}
      src={current}
      alt=""
      loading={eager ? 'eager' : 'lazy'}
      decoding="async"
      draggable={false}
      onLoad={() => setLoaded(true)}
      onError={() => {
        if (current !== src) setCurrent(src);
      }}
    />
  );
}
