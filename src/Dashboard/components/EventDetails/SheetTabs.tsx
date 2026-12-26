import { useCallback, useEffect, useRef, useState } from 'react';
import { useStickyBubble } from '../../../CrowdNote/useStickyBubble';
import './css/SheetTabs.css';

export interface SheetTab {
  /** The `tab` of the SheetSection it goes to; 'top' is the start of the stub. */
  id: string;
  label: string;
}

/** Room left above a section when it's scrolled to. */
const GAP = 18;

const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * The bar under a stub's photo: picking a tab scrolls to that section, and scrolling lights up the one you're at.
 * It goes right before the .sheet-body it scrolls.
 */
export function SheetTabs({ tabs }: { tabs: SheetTab[] }) {
  const nav = useRef<HTMLElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const bubbleRef = useRef<HTMLSpanElement>(null);
  // The tab just picked. It stays lit until you scroll yourself: the last sections can be too short to reach the top.
  const picked = useRef<string | null>(null);
  const [active, setActive] = useState('top');

  const body = () => nav.current?.nextElementSibling as HTMLElement | null;

  /** How far down a section starts, or null if it isn't there (yet). */
  const offset = useCallback((id: string): number | null => {
    const scroller = body();
    if (!scroller || id === 'top') return 0;
    const section = scroller.querySelector(`[data-tab="${id}"]`);
    return section ? section.getBoundingClientRect().top - scroller.getBoundingClientRect().top + scroller.scrollTop - GAP : null;
  }, []);

  const scrollTo = useCallback((id: string) => {
    const top = offset(id);
    if (top !== null) body()?.scrollTo({ top, behavior: calm() ? 'auto' : 'smooth' });
  }, [offset]);

  const ids = tabs.map((t) => t.id).join(' ');
  useStickyBubble(trackRef, bubbleRef, `${active} ${ids}`);
  useEffect(() => {
    const scroller = body();
    if (!scroller) return undefined;

    const follow = () => {
      if (picked.current) return;
      const all = ids.split(' ');
      // You're at the last section to pass a line near the top. Over the last stretch that line slides down to the bottom,
      // so the sections too short to reach the top get their turn as well.
      const left = scroller.scrollHeight - scroller.clientHeight - scroller.scrollTop;
      const stretch = Math.min(scroller.clientHeight / 2, scroller.scrollHeight - scroller.clientHeight);
      const slide = stretch > 0 ? Math.max(0, 1 - left / stretch) : 0;
      const line = scroller.scrollTop + 40 + slide * (scroller.clientHeight - 40);
      const reached = all.filter((id) => {
        const top = offset(id);
        return top !== null && top <= line;
      });
      setActive(reached[reached.length - 1] ?? 'top');
    };
    const letGo = () => {
      picked.current = null;
    };
    // the setlist and photos load late and push the rest down: stay with the section that was picked
    const resized = new ResizeObserver(() => (picked.current ? scrollTo(picked.current) : follow()));
    Array.from(scroller.children).forEach((child) => resized.observe(child));

    const byHand = ['wheel', 'touchmove', 'pointerdown', 'keydown'];
    scroller.addEventListener('scroll', follow, { passive: true });
    byHand.forEach((type) => scroller.addEventListener(type, letGo, { passive: true }));
    return () => {
      resized.disconnect();
      scroller.removeEventListener('scroll', follow);
      byHand.forEach((type) => scroller.removeEventListener(type, letGo));
    };
  }, [ids, offset, scrollTo]);

  // keep the lit tab in view where they don't all fit
  useEffect(() => {
    const track = trackRef.current;
    const tab = track?.querySelector<HTMLElement>('.active');
    if (track && tab) track.scrollTo({ left: tab.offsetLeft - (track.clientWidth - tab.offsetWidth) / 2, behavior: calm() ? 'auto' : 'smooth' });
  }, [active]);

  const pick = (id: string) => {
    picked.current = id;
    setActive(id);
    scrollTo(id);
  };

  return (
    <nav className="sheet-tabs" aria-label="Sections of this stub" ref={nav}>
      <div className="sheet-tabs-track glass-track" ref={trackRef}>
        <span className="tab-bubble" ref={bubbleRef} aria-hidden="true" />
        {tabs.map((t) => (
          <button key={t.id} type="button" className={`sheet-tab${active === t.id ? ' active' : ''}`} aria-current={active === t.id ? 'true' : undefined} onClick={() => pick(t.id)}>
            {t.label}
          </button>
        ))}
      </div>
    </nav>
  );
}
