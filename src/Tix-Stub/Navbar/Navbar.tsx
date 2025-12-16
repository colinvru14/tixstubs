import { useState } from "react";
import "./css/Navbar.css";
import logo from './../../images/logo_transparent.png'
import { NavItem } from "..";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faPlus } from "@fortawesome/free-solid-svg-icons";

interface NavbarProps {
  onNavItemClick: (navItem: NavItem) => void;
}

export function Navbar({ onNavItemClick }: NavbarProps) {
  const [, setCurrentNav] = useState<NavItem>("home");

  const handleNavItemClick = (navItem: NavItem) => {
    setCurrentNav(navItem);
    onNavItemClick(navItem);
  };

  return (
    <>
      <div className="container">
        <div className="navbar">
          <ul>
            <img src={logo} alt="logo" />
            <li onClick={() => handleNavItemClick("home")}>HOME</li>
            <li onClick={() => handleNavItemClick("festivals")}>FESTIVALS</li>
            <li onClick={() => handleNavItemClick("upcoming")}>UPCOMING</li>
            <li onClick={() => handleNavItemClick("add")}><FontAwesomeIcon size="xl" icon={faPlus} style={{color: "#ffffff",}} /></li>
          </ul>
        </div>
      </div>
    </>
  );
}
