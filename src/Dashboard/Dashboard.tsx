import { useEffect, useState } from "react";
import { Footer, NavItem, Navbar } from "../CrowdNote";
import { AddConcert, Festivals, Home } from "./components";
import './css/Dashboard.css';

export function Dashboard() {
  const [currentNav, setCurrentNav] = useState<NavItem>("home");

  const handleNavItemClick = (navItem: NavItem) => {
    setCurrentNav(navItem);
  };

  useEffect(() => {
    const loggedIn = localStorage.getItem("fname");
    if (!loggedIn) {
      window.location.href = "/login";
    }
  }, []);

  const currentNavScreen = (() => {
    switch (currentNav) {
      case "home":
        return <Home upcoming={false} />;
      case "upcoming":
        return <Home upcoming />;
      case "add":
        return <AddConcert />;
      case "festivals":
        return <Festivals />;
      default:
        return null;
    }
  })();

  return (
    <body>
      <Navbar onNavItemClick={handleNavItemClick} currentNav={currentNav} />
      <div className="content">
        {currentNavScreen}
      </div>
      <Footer />
    </body>
  );
}
