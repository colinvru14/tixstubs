import { useCallback, useRef, useState } from "react";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faArrowRightFromBracket } from "@fortawesome/free-solid-svg-icons";
import "./css/Navbar.css";
import logo from './../../images/logo_transparent.png';
import { NavItem } from "..";
import { useDismiss } from "../useDismiss";
import { CurrentUser } from "../../api";

interface NavbarProps {
  currentNav: NavItem;
  onNavItemClick: (navItem: NavItem) => void;
  user: CurrentUser;
  onLogout: () => void;
}

const TABS: { id: NavItem; label: string }[] = [
  { id: "home", label: "Home" },
  { id: "festivals", label: "Festivals" },
  { id: "upcoming", label: "Upcoming" },
];

export function Navbar({ currentNav, onNavItemClick, user, onLogout }: NavbarProps) {
  return (
    <header className="topbar">
      <button className="brand" onClick={() => onNavItemClick("home")} aria-label="CrowdNote home">
        <img src={logo} alt="" />
        <span>CrowdNote</span>
      </button>

      <nav className="tabs" aria-label="Sections">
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

      <AccountMenu user={user} onLogout={onLogout} />
    </header>
  );
}

function AccountMenu({ user, onLogout }: { user: CurrentUser; onLogout: () => void }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const close = useCallback(() => setOpen(false), []);
  useDismiss(ref, open, close);
  const initials = `${user.fname[0] ?? ""}${user.lname[0] ?? ""}`.toUpperCase();

  return (
    <div className="account" ref={ref}>
      <button
        className="avatar"
        onClick={() => setOpen(!open)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label="Account"
      >
        {initials}
      </button>
      {open && (
        <div className="menu account-menu" role="menu">
          <div className="account-who">
            <strong>{user.fname} {user.lname}</strong>
            <span>@{user.username}</span>
          </div>
          <button className="menu-item" role="menuitem" onClick={onLogout}>
            <FontAwesomeIcon icon={faArrowRightFromBracket} />
            Log out
          </button>
        </div>
      )}
    </div>
  );
}
