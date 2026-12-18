import { useEffect, useRef, useState } from "react";
import { useLocation, useMatch, useNavigate } from "react-router-dom";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faArrowLeft } from "@fortawesome/free-solid-svg-icons";
import { Footer, NavItem, Navbar } from "../CrowdNote";
import { AddConcert, AddEventButton, Feed, Festivals, FriendsPage, Home, PostPage, useFriends, useInvites } from "./components";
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
  // a feed post has its own address (/feed/<id>), so Back and shared links work
  const postMatch = useMatch("/feed/:postId");
  const postId = Number(postMatch?.params.postId) || null;
  const navigate = useNavigate();
  const location = useLocation();
  const [currentNav, setCurrentNav] = useState<NavItem>(postId ? "feed" : "home");
  const [adding, setAdding] = useState<EventType | null>(null);
  const { invites, reload: reloadInvites } = useInvites();
  const { data: friends, reload: reloadFriends } = useFriends();
  const waiting = (invites?.length ?? 0) + (friends?.incoming.length ?? 0);

  const handleNavItemClick = (navItem: NavItem) => {
    setAdding(null);
    setCurrentNav(navItem);
    if (postId) navigate("/");
  };

  // The feed stays mounted (hidden) under a post, so coming back finds it where it was.
  const feedScroll = useRef(0);
  const openPost = (id: number, compose: boolean) => {
    feedScroll.current = window.scrollY;
    navigate(`/feed/${id}`, { state: { compose, fromFeed: true } });
  };
  const closePost = () => {
    if ((location.state as { fromFeed?: boolean } | null)?.fromFeed) navigate(-1);
    else navigate("/", { replace: true });
  };
  const wasOnPost = useRef(postId !== null);
  useEffect(() => {
    if (postId) {
      setCurrentNav("feed");
      setAdding(null);
    } else if (wasOnPost.current) {
      const y = feedScroll.current;
      requestAnimationFrame(() => window.scrollTo(0, y));
    }
    wasOnPost.current = postId !== null;
  }, [postId]);

  const currentNavScreen = (() => {
    switch (currentNav) {
      case "home":
        return <Home upcoming={false} />;
      case "upcoming":
        return <Home upcoming />;
      case "festivals":
        return <Festivals />;
      case "feed":
        return <Feed friendCount={friends ? friends.friends.length : null} onGoTo={handleNavItemClick} onOpenPost={openPost} />;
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
        {postId !== null && (
          <PostPage
            key={postId}
            postId={postId}
            compose={Boolean((location.state as { compose?: boolean } | null)?.compose)}
            onBack={closePost}
          />
        )}
        <div className="screen" hidden={postId !== null}>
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
        </div>
      </main>
      <Footer nav={{ current: currentNav, onClick: handleNavItemClick }} username={user.username} />
    </div>
  );
}
