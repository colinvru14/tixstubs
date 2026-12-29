import { KeyboardEvent, useId, useRef, useState } from 'react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import type { IconDefinition } from '@fortawesome/fontawesome-svg-core';
import { useStickyBubble } from '../CrowdNote/useStickyBubble';
import { Browser, Shot } from './Frames';
import type { Screenshot } from './screenshots';

interface ShotTab {
  id: string;
  label: string;
  icon: IconDefinition;
  shot: Screenshot;
  title: string;
  text: string;
  /** A picture of one of the app's pop-ups rather than of a page. */
  sheet?: boolean;
}

/** The app's own tab switch, going through screenshots of one part of it. */
export function ShotTabs({ label, frame, tabs }: { label: string; frame: 'browser' | 'sheet'; tabs: ShotTab[] }) {
  const [active, setActive] = useState(tabs[0].id);
  const track = useRef<HTMLDivElement>(null);
  const bubble = useRef<HTMLSpanElement>(null);
  const id = useId();
  useStickyBubble(track, bubble, active);
  const at = tabs.findIndex((t) => t.id === active);

  const onKeyDown = (event: KeyboardEvent) => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
    if (!step) return;
    event.preventDefault();
    const next = (at + step + tabs.length) % tabs.length;
    setActive(tabs[next].id);
    track.current?.querySelectorAll<HTMLElement>('[role="tab"]')[next].focus();
  };

  return (
    <div className={`lp-tabs lp-tabs-${frame}`}>
      <div className="lp-tabs-track glass-track" role="tablist" aria-label={label} ref={track} onKeyDown={onKeyDown}>
        <span className="tab-bubble" ref={bubble} aria-hidden="true" />
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            id={`${id}-${t.id}`}
            aria-selected={t.id === active}
            aria-controls={`${id}-panel-${t.id}`}
            tabIndex={t.id === active ? 0 : -1}
            className={`lp-tab${t.id === active ? ' active' : ''}`}
            onClick={() => setActive(t.id)}
          >
            <FontAwesomeIcon icon={t.icon} /> {t.label}
          </button>
        ))}
      </div>
      {/* all of them stay on the page, one on top of the other, so switching never moves what's below */}
      <div className="lp-panels">
        {tabs.map((t) => (
          <div key={t.id} role="tabpanel" id={`${id}-panel-${t.id}`} aria-labelledby={`${id}-${t.id}`} className={`lp-panel${t.id === active ? ' active' : ''}`}>
            <div className="lp-panel-text">
              <h3>{t.title}</h3>
              <p>{t.text}</p>
            </div>
            <div className="lp-panel-shot">
              {frame === 'browser' && !t.sheet ? <Browser shot={t.shot} /> : <Shot shot={t.shot} className="lp-sheet" />}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
