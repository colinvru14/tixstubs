import { useEffect, useState } from "react";
import { Footer, NavItem, Navbar } from "../CrowdNote";
import { AddConcert, Festivals, Home } from "./components";
import './css/Dashboard.css';
import { api, CurrentUser } from "../api";

export function Dashboard() {
  const [currentNav, setCurrentNav] = useState<NavItem>("home");
  const [user, setUser] = useState<CurrentUser | null>(null);

  const handleNavItemClick = (navItem: NavItem) => {
    setCurrentNav(navItem);
  };

  // Ask the server who is logged in; the API client sends anyone logged out to /login.
  useEffect(() => {
    api.get<CurrentUser>("me/")
      .then((response) => setUser(response.data))
      .catch((error) => {
        if (error.response?.status !== 401) console.error(error);
      });
  }, []);

  const handleLogout = () => {
    api.post("logout/")
      .catch((error) => console.error(error))
      .finally(() => { window.location.href = "/login"; });
  };

  const currentNavScreen = (() => {
    switch (currentNav) {
      case "home":
        return <Home upcoming={false} fname={user?.fname ?? ""} />;
      case "upcoming":
        return <Home upcoming fname={user?.fname ?? ""} />;
      case "add":
        return <AddConcert />;
      case "festivals":
        return <Festivals fname={user?.fname ?? ""} />;
      default:
        return null;
    }
  })();

  if (!user) {
    return null;
  }

  return (
    <body>
      <Navbar onNavItemClick={handleNavItemClick} currentNav={currentNav} onLogout={handleLogout} />
      <div className="content">
        {currentNavScreen}
      </div>
      <Footer />
    </body>
  );
}
