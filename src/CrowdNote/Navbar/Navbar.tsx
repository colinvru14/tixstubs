import { useCallback, useLayoutEffect, useRef, useState } from "react";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faArrowRightFromBracket, faMagnifyingGlass, faUserGear, faUserGroup } from "@fortawesome/free-solid-svg-icons";
import "./css/Navbar.css";
import logo from './../../images/logo_transparent.png';
import { NavItem } from "..";
import { useDismiss } from "../useDismiss";
import { CurrentUser } from "../../api";
import { photoUrl } from "../../Dashboard/components/People";

interface NavbarProps {
  currentNav: NavItem;
  onNavItemClick: (navItem: NavItem) => void;
  user: CurrentUser;
  onLogout: () => void;
  onFindBand: () => void;
  /** Friend requests and invites to shows waiting for an answer; shown as a badge. */
  waitingCount: number;
}

const TABS: { id: NavItem; label: string }[] = [
  { id: "home", label: "Home" },
  { id: "festivals", label: "Festivals" },
  { id: "upcoming", label: "Upcoming" },
  { id: "feed", label: "Feed" },
  { id: "discover", label: "Discover" },
];

export function Navbar({ currentNav, onNavItemClick, user, onLogout, onFindBand, waitingCount }: NavbarProps) {
  const tabsRef = useRef<HTMLElement>(null);
  const bubbleRef = useRef<HTMLSpanElement>(null);
  useStickyBubble(tabsRef, bubbleRef, currentNav);

  return (
    <header className="topbar">
      <button className="brand" onClick={() => onNavItemClick("home")} aria-label="CrowdNote home">
        <img src={logo} alt="" />
        <span>CrowdNote</span>
      </button>

      <nav className="tabs glass-track" aria-label="Sections" ref={tabsRef}>
        <span className="tab-bubble" ref={bubbleRef} aria-hidden="true" />
        {TABS.map((tab) => (
          <button
            key={tab.id}
            className={`tab${currentNav === tab.id ? " active" : ""}`}
            aria-current={currentNav === tab.id ? "page" : undefined}
            onClick={() => onNavItemClick(tab.id)}
          >
            {tab.label}
          </button>
        ))}
      </nav>

      <div className="topbar-end">
        <button className="search-button glass" onClick={onFindBand} aria-label="Find a band" title="Find a band">
          <FontAwesomeIcon icon={faMagnifyingGlass} />
        </button>
        <button
          className={`friends-button glass${currentNav === "friends" ? " active" : ""}`}
          onClick={() => onNavItemClick("friends")}
          aria-current={currentNav === "friends" ? "page" : undefined}
          aria-label={waitingCount ? `Friends, ${waitingCount} waiting` : "Friends"}
          title="Friends"
        >
          <FontAwesomeIcon icon={faUserGroup} />
          <span className="friends-label">Friends</span>
          {waitingCount > 0 && <span className="friends-badge" key={waitingCount}>{waitingCount > 9 ? "9+" : waitingCount}</span>}
        </button>
        <AccountMenu user={user} onLogout={onLogout} onAccount={() => onNavItemClick("account")} active={currentNav === "account"} />
      </div>
    </header>
  );
}

function AccountMenu({ user, onLogout, onAccount, active }: { user: CurrentUser; onLogout: () => void; onAccount: () => void; active: boolean }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const close = useCallback(() => setOpen(false), []);
  useDismiss(ref, open, close);
  const initials = `${user.fname[0] ?? ""}${user.lname[0] ?? ""}`.toUpperCase();

  return (
    <div className="account" ref={ref}>
      <button
        className={`avatar glass${user.photo ? " has-photo" : ""}${active ? " active" : ""}`}
        onClick={() => setOpen(!open)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label="Account"
      >
        {user.photo ? <img src={photoUrl(user.photo)} alt="" draggable={false} /> : initials}
      </button>
      {open && (
        <div className="menu account-menu" role="menu">
          <div className="account-who">
            <strong>{user.fname} {user.lname}</strong>
            <span>@{user.username}</span>
          </div>
          <button className="menu-item" role="menuitem" onClick={() => { setOpen(false); onAccount(); }}>
            <FontAwesomeIcon icon={faUserGear} />
            Account
          </button>
          <button className="menu-item" role="menuitem" onClick={onLogout}>
            <FontAwesomeIcon icon={faArrowRightFromBracket} />
            Log out
          </button>
        </div>
      )}
    </div>
  );
}

/**
 * Moves the tab bubble under the active tab like a drop of liquid: the edge on the side it's moving
 * towards leaves first and the other edge catches up (see .tabs[data-dir] in Navbar.css), so the
 * bubble stretches across, then squashes a little as it lands. Resizing just puts it in place.
 */
function useStickyBubble(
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
      const tab = track.querySelector<HTMLElement>('.tab.active');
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
            { duration: 760, easing: 'ease-out' },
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
