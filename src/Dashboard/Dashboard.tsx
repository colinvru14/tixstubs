import { useState } from "react";
import { Footer, NavItem, Navbar } from "../CrowdNote";
import { AddConcert, AddEventButton, Festivals, Home } from "./components";
import { EventType } from "./components/AddConcert/components";
import { useAuth, useUser } from "../auth";
import './css/Dashboard.css';

const SUBTITLES: Record<NavItem, string> = {
  home: "Every show you've been to, in one place",
  upcoming: "The shows you've got tickets for",
  festivals: "Your festival weekends",
};

export function Dashboard() {
  const user = useUser();
  const { logout } = useAuth();
  const [currentNav, setCurrentNav] = useState<NavItem>("home");
  const [adding, setAdding] = useState<EventType | null>(null);

  const handleNavItemClick = (navItem: NavItem) => {
    setAdding(null);
    setCurrentNav(navItem);
  };

  const currentNavScreen = (() => {
    switch (currentNav) {
      case "home":
        return <Home upcoming={false} />;
      case "upcoming":
        return <Home upcoming />;
      case "festivals":
        return <Festivals />;
      default:
        return null;
    }
  })();

  return (
    <div className="app-shell">
      <Navbar currentNav={currentNav} onNavItemClick={handleNavItemClick} user={user} onLogout={logout} />
      <main className="content">
        <div className="page-header">
          <div>
            <p className="eyebrow">{adding ? "Add to your collection" : SUBTITLES[currentNav]}</p>
            <h1 className="greeting">Welcome back, {user.fname}!</h1>
          </div>
          {!adding && <AddEventButton onSelect={setAdding} />}
        </div>
        {adding ? <AddConcert type={adding} onCancel={() => setAdding(null)} /> : currentNavScreen}
      </main>
      <Footer />
    </div>
  );
}
