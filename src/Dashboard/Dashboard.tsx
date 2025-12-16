import { useState } from "react";
import { Footer, NavItem, Navbar } from "../Tix-Stub";
import { AddConcert, Festivals, Home } from "./components";
import './css/Dashboard.css';

export function Dashboard() {
  const [currentNav, setCurrentNav] = useState<NavItem>("home");

  const handleNavItemClick = (navItem: NavItem) => {
    setCurrentNav(navItem);
  };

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
      <Navbar onNavItemClick={handleNavItemClick} />
      <div className="content">
        {currentNavScreen}
      </div>
      <Footer />
    </body>
  );
}
