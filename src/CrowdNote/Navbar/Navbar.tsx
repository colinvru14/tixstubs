import "./css/Navbar.css";
import logo from './../../images/logo_transparent.png'
import { NavItem } from "..";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faPlus } from "@fortawesome/free-solid-svg-icons";

interface NavbarProps {
  onNavItemClick: (navItem: NavItem) => void;
  currentNav?: NavItem;
  onLogout: () => void;
}

export function Navbar({ onNavItemClick, currentNav = "home", onLogout }: NavbarProps) {
  const handleNavItemClick = (navItem: NavItem) => {
    onNavItemClick(navItem);
  };

  return (
    <>
      <div className="container">
        <div className="navbar">
          <ul>
            <img src={logo} alt="logo" />
            <li 
              className={currentNav === "home" ? "active" : ""}
              onClick={() => handleNavItemClick("home")}
            >
              HOME
            </li>
            <li 
              className={currentNav === "festivals" ? "active" : ""}
              onClick={() => handleNavItemClick("festivals")}
            >
              FESTIVALS
            </li>
            <li 
              className={currentNav === "upcoming" ? "active" : ""}
              onClick={() => handleNavItemClick("upcoming")}
            >
              UPCOMING
            </li>
            <li 
              className={currentNav === "add" ? "active" : ""}
              onClick={() => handleNavItemClick("add")}
            >
              <FontAwesomeIcon size="xl" icon={faPlus} style={{color: "#ffffff",}} />
            </li>
            <li onClick={onLogout}>
              LOG OUT
            </li>
          </ul>
        </div>
      </div>
    </>
  );
}

