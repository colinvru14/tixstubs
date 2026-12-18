import { useState } from "react";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faArrowLeft } from "@fortawesome/free-solid-svg-icons";
import { Footer, NavItem, Navbar } from "../CrowdNote";
import { AddConcert, AddEventButton, Feed, Festivals, FriendsPage, Home, useFriends, useInvites } from "./components";
import { EventType } from "./components/AddConcert/components";
import { useAuth, useUser } from "../auth";
import './css/Dashboard.css';

const SUBTITLES: Record<NavItem, string> = {
  home: "Every show you've been to, in one place",
  upcoming: "The shows you've got tickets for",
  festivals: "Your festival weekends",
  feed: "What your friends thought of the shows they’ve been to",
  friends: "Your people, and the shows they’ve added you to",
};

/** The page heading while adding something, in place of the greeting. */
const ADD_HEADINGS: Record<EventType, { eyebrow: string; title: string }> = {
  [EventType.Concert]: { eyebrow: "A show you went to, or have tickets for", title: "Add a concert" },
  [EventType.Festival]: { eyebrow: "A festival weekend", title: "Add a festival" },
  [EventType.Import]: { eyebrow: "Your Ticketmaster and StubHub orders", title: "Import your history" },
};

export function Dashboard() {
  const user = useUser();
  const { logout } = useAuth();
  const [currentNav, setCurrentNav] = useState<NavItem>("home");
  const [adding, setAdding] = useState<EventType | null>(null);
  const { invites, reload: reloadInvites } = useInvites();
  const { data: friends, reload: reloadFriends } = useFriends();
  const waiting = (invites?.length ?? 0) + (friends?.incoming.length ?? 0);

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
      case "feed":
        return <Feed friendCount={friends ? friends.friends.length : null} onGoTo={handleNavItemClick} />;
      case "friends":
        return (
          <FriendsPage
            invites={invites}
            friends={friends}
            reloadInvites={reloadInvites}
            reloadFriends={reloadFriends}
            onGoTo={handleNavItemClick}
          />
        );
      default:
        return null;
    }
  })();

  return (
    <div className="app-shell">
      <Navbar
        currentNav={currentNav}
        onNavItemClick={handleNavItemClick}
        user={user}
        onLogout={logout}
        waitingCount={waiting}
      />
      <main className="content">
        {adding ? (
          <div className="page-header adding" key={`heading-${adding}`}>
            <div>
              <button className="back-link glass" onClick={() => setAdding(null)}>
                <FontAwesomeIcon icon={faArrowLeft} /> Back
              </button>
              <p className="eyebrow">{ADD_HEADINGS[adding].eyebrow}</p>
              <h1 className="greeting">{ADD_HEADINGS[adding].title}</h1>
            </div>
          </div>
        ) : currentNav === "friends" || currentNav === "feed" ? (
          <div className="page-header" key={`heading-${currentNav}`}>
            <div>
              <p className="eyebrow">{SUBTITLES[currentNav]}</p>
              <h1 className="greeting">{currentNav === "feed" ? "Feed" : "Friends"}</h1>
            </div>
          </div>
        ) : (
          <div className="page-header">
            <div>
              <p className="eyebrow">{SUBTITLES[currentNav]}</p>
              <h1 className="greeting">Welcome back, {user.fname}!</h1>
            </div>
            <AddEventButton onSelect={setAdding} />
          </div>
        )}
        {adding ? (
          <AddConcert
            key={`screen-${adding}`}
            type={adding}
            onCancel={() => setAdding(null)}
            onSwitch={setAdding}
            onDone={(list) => handleNavItemClick(list)}
          />
        ) : (
          currentNavScreen
        )}
      </main>
      <Footer nav={{ current: currentNav, onClick: handleNavItemClick }} username={user.username} />
    </div>
  );
}
