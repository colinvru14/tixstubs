import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faArrowUp } from "@fortawesome/free-solid-svg-icons";
import './css/Footer.css';
import logo from './../../images/logo_transparent.png';
import { NavItem } from "..";

interface FooterProps {
  currentNav: NavItem;
  onNavItemClick: (navItem: NavItem) => void;
  username: string;
}

const GROUPS: { heading: string; links: { id: NavItem; label: string }[] }[] = [
  {
    heading: "Your shows",
    links: [
      { id: "home", label: "Concerts" },
      { id: "upcoming", label: "Upcoming" },
      { id: "festivals", label: "Festivals" },
    ],
  },
  {
    heading: "People",
    links: [{ id: "friends", label: "Friends" }],
  },
];

function toTop() {
  const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  window.scrollTo({ top: 0, behavior: still ? 'auto' : 'smooth' });
}

export function Footer({ currentNav, onNavItemClick, username }: FooterProps) {
  const go = (id: NavItem) => {
    onNavItemClick(id);
    toTop();
  };

  return (
    <footer className="site-footer">
      <div className="footer-inner">
        <div className="footer-brand">
          <button className="footer-logo" onClick={() => go("home")} aria-label="CrowdNote home">
            <img src={logo} alt="" />
            <span>CrowdNote</span>
          </button>
          <p>Every show you've been to, in one place. The tickets, the ratings and the friends you went with.</p>
        </div>

        <nav className="footer-links" aria-label="Footer">
          {GROUPS.map((group) => (
            <div className="footer-group" key={group.heading}>
              <h2>{group.heading}</h2>
              <ul>
                {group.links.map((link) => (
                  <li key={link.id}>
                    <button
                      className={currentNav === link.id ? "active" : undefined}
                      aria-current={currentNav === link.id ? "page" : undefined}
                      onClick={() => go(link.id)}
                    >
                      {link.label}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </nav>

        <button className="footer-top glass" onClick={toTop}>
          <FontAwesomeIcon icon={faArrowUp} />
          Back to top
        </button>
      </div>

      <div className="footer-base">
        <span>© {new Date().getFullYear()} CrowdNote</span>
        <span>Signed in as @{username}</span>
      </div>
    </footer>
  );
}
