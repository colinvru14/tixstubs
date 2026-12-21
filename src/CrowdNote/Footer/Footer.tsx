import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faArrowUp } from "@fortawesome/free-solid-svg-icons";
import { Link, useLocation } from "react-router-dom";
import './css/Footer.css';
import logo from './../../images/logo_transparent.png';
import { NavItem } from "..";

interface FooterProps {
  /** The app's sections, linked when there is a dashboard to switch (not on the Terms and Privacy pages). */
  nav?: { current: NavItem; onClick: (navItem: NavItem) => void };
  /** Shown as "Signed in as", when someone is. */
  username?: string;
}

const GROUPS: { heading: string; links: { id: NavItem; label: string }[] }[] = [
  {
    heading: "Your shows",
    links: [
      { id: "home", label: "Concerts" },
      { id: "upcoming", label: "Upcoming" },
      { id: "festivals", label: "Festivals" },
      { id: "discover", label: "Discover" },
    ],
  },
  {
    heading: "People",
    links: [
      { id: "feed", label: "Feed" },
      { id: "friends", label: "Friends" },
    ],
  },
];

const LEGAL_LINKS = [
  { to: "/terms", label: "Terms and Conditions" },
  { to: "/privacy", label: "Privacy Policy" },
];

function toTop() {
  const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  window.scrollTo({ top: 0, behavior: still ? 'auto' : 'smooth' });
}

export function Footer({ nav, username }: FooterProps) {
  const { pathname } = useLocation();
  const go = (id: NavItem) => {
    nav?.onClick(id);
    toTop();
  };

  return (
    <footer className="site-footer">
      <div className="footer-inner">
        <div className="footer-brand">
          {nav ? (
            <button className="footer-logo" onClick={() => go("home")} aria-label="CrowdNote home">
              <img src={logo} alt="" />
              <span>CrowdNote</span>
            </button>
          ) : (
            <Link className="footer-logo" to="/" aria-label="CrowdNote home">
              <img src={logo} alt="" />
              <span>CrowdNote</span>
            </Link>
          )}
          <p>Every show you've been to, in one place. The tickets, the ratings and the friends you went with.</p>
        </div>

        <nav className="footer-links" aria-label="Footer">
          {nav && GROUPS.map((group) => (
            <div className="footer-group" key={group.heading}>
              <h2>{group.heading}</h2>
              <ul>
                {group.links.map((link) => (
                  <li key={link.id}>
                    <button
                      className={nav.current === link.id ? "active" : undefined}
                      aria-current={nav.current === link.id ? "page" : undefined}
                      onClick={() => go(link.id)}
                    >
                      {link.label}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ))}
          <div className="footer-group">
            <h2>Legal</h2>
            <ul>
              {LEGAL_LINKS.map((link) => (
                <li key={link.to}>
                  <Link
                    to={link.to}
                    className={pathname === link.to ? "active" : undefined}
                    aria-current={pathname === link.to ? "page" : undefined}
                  >
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        </nav>

        <button className="footer-top glass" onClick={toTop}>
          <FontAwesomeIcon icon={faArrowUp} />
          Back to top
        </button>
      </div>

      <div className="footer-base">
        <span>© {new Date().getFullYear()} CrowdNote</span>
        {username && <span>Signed in as @{username}</span>}
      </div>
    </footer>
  );
}
