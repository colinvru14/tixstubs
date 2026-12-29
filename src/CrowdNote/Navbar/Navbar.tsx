import { useCallback, useRef, useState } from "react";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faArrowRightFromBracket, faMagnifyingGlass, faCircleUser, faUserGear, faUserGroup } from "@fortawesome/free-solid-svg-icons";
import "./css/Navbar.css";
import logo from './../../images/logo_transparent.png';
import { NavItem } from "..";
import { useDismiss } from "../useDismiss";
import { useStickyBubble } from "../useStickyBubble";
import { CurrentUser } from "../../api";
import { NotificationBell, NotificationTarget } from "../../Dashboard/components/Notifications";
import { photoUrl } from "../../Dashboard/components/People";

interface NavbarProps {
  currentNav: NavItem;
  onNavItemClick: (navItem: NavItem) => void;
  user: CurrentUser;
  onLogout: () => void;
  onProfile: () => void;
  onFindBand: () => void;
  /** Friend requests and invites to shows waiting for an answer; shown as a badge. */
  waitingCount: number;
  onNotification: (target: NotificationTarget) => void;
}

const TABS: { id: NavItem; label: string }[] = [
  { id: "home", label: "Home" },
  { id: "festivals", label: "Festivals" },
  { id: "upcoming", label: "Upcoming" },
  { id: "feed", label: "Feed" },
  { id: "discover", label: "Discover" },
];

export function Navbar({ currentNav, onNavItemClick, user, onLogout, onProfile, onFindBand, waitingCount, onNotification }: NavbarProps) {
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
        <button className="search-button glass" onClick={onFindBand} aria-label="Find a friend, a band or a festival" title="Find a friend, a band or a festival">
          <FontAwesomeIcon icon={faMagnifyingGlass} />
        </button>
        <NotificationBell onOpen={onNotification} />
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
        <AccountMenu user={user} onLogout={onLogout} onProfile={onProfile} onAccount={() => onNavItemClick("account")} active={currentNav === "account"} />
      </div>
    </header>
  );
}

function AccountMenu({ user, onLogout, onProfile, onAccount, active }: { user: CurrentUser; onLogout: () => void; onProfile: () => void; onAccount: () => void; active: boolean }) {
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
          <button className="menu-item" role="menuitem" onClick={() => { setOpen(false); onProfile(); }}>
            <FontAwesomeIcon icon={faCircleUser} />
            Your profile
          </button>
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
