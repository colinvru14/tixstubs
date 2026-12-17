import { TILE_SIZES, coverUrl, tileSrcSet } from './CoverImage';

/**
 * Tile photos, loaded and decoded before a list is shown and then kept for the rest of the visit,
 * so scrolling never waits on a download or a decode (which is what made long lists stutter).
 */
const loading = new Map<string, Promise<void>>();
const done = new Set<string>();
const original = new Set<string>(); // no smaller size exists: the tile uses the original
const kept: HTMLImageElement[] = []; // holding the decoded images keeps them ready to draw

function load(setUp: (img: HTMLImageElement) => void): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    setUp(img);
  });
}

/** Loads and decodes one tile photo, the same size the tile will pick. */
export function preloadCover(url: string): Promise<void> {
  if (!url) return Promise.resolve();
  let job = loading.get(url);
  if (!job) {
    job = (async () => {
      let img = await load((i) => {
        const srcSet = tileSrcSet(url);
        if (srcSet) {
          i.sizes = TILE_SIZES;
          i.srcset = srcSet;
        }
        i.src = coverUrl(url, 'tile');
      });
      if (!img && coverUrl(url, 'tile') !== url) {
        original.add(url);
        img = await load((i) => { i.src = url; });
      }
      if (img) {
        await img.decode().catch(() => undefined);
        kept.push(img);
        done.add(url);
      }
    })();
    loading.set(url, job);
  }
  return job;
}

/** Preloads a list's photos, giving up waiting after `timeoutMs` (the rest keep loading). */
export function preloadCovers(urls: (string | undefined)[], timeoutMs = 10000): Promise<void> {
  const all = Promise.all(urls.filter((u): u is string => !!u).map(preloadCover)).then(() => undefined);
  return Promise.race([all, new Promise<void>((resolve) => setTimeout(resolve, timeoutMs))]);
}

export const isPreloaded = (url: string) => done.has(url);
export const usesOriginal = (url: string) => original.has(url);

/** Drops everything (on logout). */
export function clearCovers() {
  loading.clear();
  done.clear();
  original.clear();
  kept.length = 0;
}
