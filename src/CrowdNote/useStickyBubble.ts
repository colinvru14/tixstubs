import { useLayoutEffect, useRef } from 'react';
import './css/StickyBubble.css';

/**
 * Moves the tab bubble under the active tab like a drop of liquid: the edge on the side it's moving
 * towards leaves first and the other edge catches up (see css/StickyBubble.css), so the
 * bubble stretches across, then squashes a little as it lands. Resizing just puts it in place.
 * The track is a positioned .glass-track holding a .tab-bubble and the tabs, one of them .active.
 */
export function useStickyBubble(
  trackRef: React.RefObject<HTMLElement>,
  bubbleRef: React.RefObject<HTMLElement>,
  active: string,
) {
  const lastLeft = useRef<number | null>(null);

  useLayoutEffect(() => {
    const track = trackRef.current;
    const bubble = bubbleRef.current;
    if (!track || !bubble) return;

    const place = (animate: boolean) => {
      const tab = track.querySelector<HTMLElement>('.active');
      if (!tab) {
        bubble.style.opacity = '0';
        return;
      }
      const left = tab.offsetLeft;
      const right = track.clientWidth - left - tab.offsetWidth;
      const moved = lastLeft.current !== null && left !== lastLeft.current;
      if (animate && moved) {
        track.dataset.dir = left > (lastLeft.current ?? 0) ? 'right' : 'left';
        const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        if (!still && bubble.animate) {
          // thins out while stretched, then lands with a little jelly wobble
          bubble.animate(
            [
              { transform: 'scale(1, 1)' },
              { transform: 'scale(1, 0.82)', offset: 0.3 },
              { transform: 'scale(1, 0.9)', offset: 0.55 },
              { transform: 'scale(0.97, 1.08)', offset: 0.75 },
              { transform: 'scale(1.015, 0.98)', offset: 0.88 },
              { transform: 'scale(1, 1)' },
            ],
            { duration: 420, easing: 'ease-out' },
          );
        }
      } else {
        // first paint or a resize: jump into place without the stretch
        track.classList.remove('bubble-ready');
      }
      bubble.style.opacity = '1';
      track.style.setProperty('--bubble-left', `${left}px`);
      track.style.setProperty('--bubble-right', `${right}px`);
      lastLeft.current = left;
      if (!track.classList.contains('bubble-ready')) {
        requestAnimationFrame(() => requestAnimationFrame(() => track.classList.add('bubble-ready')));
      }
    };

    place(true);
    const resized = new ResizeObserver(() => place(false));
    resized.observe(track);
    return () => resized.disconnect();
  }, [trackRef, bubbleRef, active]);
}
