import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useMatch, useNavigate } from "react-router-dom";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faArrowLeft, faEnvelopeOpen, faXmark } from "@fortawesome/free-solid-svg-icons";
import { Footer, NavItem, Navbar } from "../CrowdNote";
import { AccountPage, AddConcert, AddEventButton, BandPage, BandSearch, Discover, Feed, FestivalPage, Festivals, FriendsPage, Home, OpenBandContext, OpenFestivalPageContext, festivalPath, OpenProfileContext, PostPage, ProfilePage, UnratedNotice, bandPath, profilePath, useFriends, useInvites } from "./components";
import type { PageKind } from "./components/FestivalPage";
import type { SpotifyResult } from "./components/Discover";
import type { NotificationTarget } from "./components/Notifications";
import { ConcertForm, EventType, FestivalForm } from "./components/AddConcert/components";
import { EditEventContext, EditTarget, OpenEventContext, OpenTarget } from "./components/EventDetails";
import { daysFromToday } from "./components/EventTile";
import { api } from "../api";
import { useAuth, useSetlistFmImport, useUser } from "../auth";
import { takePendingInvite } from "../Invite";
import './css/Dashboard.css';

const SUBTITLES: Record<NavItem, string> = {
  home: "Every show you've been to, in one place",
  upcoming: "The shows you've got tickets for",
  festivals: "Your festival weekends",
  feed: "What people thought of the shows they’ve been to",
  discover: "Upcoming shows near you, picked for your taste",
  friends: "Your people, and the shows they’ve added you to",
  account: "Your profile, password and account",
};

/** The page heading while adding something, in place of the greeting. */
const ADD_HEADINGS: Record<EventType, { eyebrow: string; title: string }> = {
  [EventType.Concert]: { eyebrow: "A show you went to, or have tickets for", title: "Add a concert" },
  [EventType.Festival]: { eyebrow: "A festival weekend", title: "Add a festival" },
  [EventType.Import]: { eyebrow: "Your Ticketmaster and StubHub orders", title: "Import your history" },
};

/** What a link in a notification opens. */
function readLink(search: string): NotificationTarget | null {
  const query = new URLSearchParams(search);
  const number = (name: string) => Number(query.get(name)) || 0;
  if (number("post")) return { post: number("post") };
  if (number("concert")) return { concert: number("concert"), date: query.get("date") ?? "" };
  if (number("festival")) return { festival: number("festival") };
  if (number("festival_page")) return { festival_page: number("festival_page"), topic: number("topic") || null, show: query.has("show"), chat: query.has("chat") };
  if (query.get("person")) return { person: query.get("person")! };
  if (query.has("friends")) return { friends: true };
  if (query.has("discover")) return { discover: true };
  if (query.has("account")) return { account: true };
  return null;
}

export function Dashboard() {
  const user = useUser();
  const { logout } = useAuth();
  const setlistFm = useSetlistFmImport();
  // a feed post has its own address (/feed/<id>), so Back and shared links work
  const postMatch = useMatch("/feed/:postId");
  const postId = Number(postMatch?.params.postId) || null;
  const navigate = useNavigate();
  const location = useLocation();
  // so does a band (/band?name=...)
  const bandName = (location.pathname === "/band" && new URLSearchParams(location.search).get("name")?.trim()) || null;
  // and a person (/u/<username>)
  const profileName = useMatch("/u/:username")?.params.username ?? null;
  // and a festival or show everyone shares (/festival/<page id>, /show/<page id>)
  const festivalMatch = useMatch("/festival/:pageId");
  const showMatch = useMatch("/show/:pageId");
  const festivalPageId = Number((festivalMatch ?? showMatch)?.params.pageId) || null;
  const covered = postId !== null || festivalPageId !== null || bandName !== null || profileName !== null;
  const [finding, setFinding] = useState(false);
  const [currentNav, setCurrentNav] = useState<NavItem>(postId ? "feed" : location.pathname === "/discover" ? "discover" : "home");
  // back from connecting Spotify (/spotify/callback sends people to /discover saying how it went)
  const [spotifyResult, setSpotifyResult] = useState<SpotifyResult | null>(
    (location.state as { spotify?: SpotifyResult } | null)?.spotify ?? null,
  );
  useEffect(() => {
    if (location.pathname !== "/discover") return;
    const result = (location.state as { spotify?: SpotifyResult } | null)?.spotify;
    setCurrentNav("discover");
    if (result) setSpotifyResult(result);
    navigate("/", { replace: true }); // so reloading the page doesn't say it again
  }, [location.pathname, location.state, navigate]);
  const [adding, setAdding] = useState<EventType | null>(null);
  // the edit screen, opened from a pop-up's Edit button; afterwards that pop-up opens again
  const [editing, setEditing] = useState<EditTarget | null>(null);
  const [reopen, setReopen] = useState<number | null>(null);
  // a fresh list each time one is opened from elsewhere, so its pop-up opens even if the list was already there
  const [opened, setOpened] = useState(0);
  const { invites, reload: reloadInvites } = useInvites();
  const { data: friends, reload: reloadFriends } = useFriends();
  // came in through an emailed invite: use it, and show what it left on the Friends page
  const [inviteNotice, setInviteNotice] = useState("");
  useEffect(() => {
    const invite = takePendingInvite();
    if (!invite) return;
    setCurrentNav("friends");
    window.scrollTo(0, 0); // the signup page may have been scrolled
    api
      .post<{ name: string; show: boolean }>("email-invite/accept/", { token: invite.token })
      .then(({ data }) => {
        setInviteNotice(`You and ${data.name} are now friends.${data.show && invite.show ? ` Accept ${invite.show} below to add the stub to your shows.` : ""}`);
        return Promise.all([reloadInvites(), reloadFriends()]);
      })
      .catch((error) => setInviteNotice(error.response?.data?.message ?? "Couldn’t open your invite. Try the link again."));
  }, [reloadInvites, reloadFriends]);
  const waiting = (invites?.length ?? 0) + (friends?.incoming.length ?? 0);

  const handleNavItemClick = (navItem: NavItem) => {
    setAdding(null);
    setEditing(null);
    setReopen(null);
    setCurrentNav(navItem);
    setInviteNotice("");
    if (covered) navigate("/");
  };

  const startEditing = useCallback((target: EditTarget) => {
    setAdding(null);
    setEditing(target);
    window.scrollTo(0, 0);
  }, []);
  // The screen stays mounted (hidden) under a post, a band or a profile, so coming back finds it where it was.
  const screenScroll = useRef(0);
  /** Closes a post, band or profile that's over the screen, if one is. */
  const leaveCover = useRef(() => {});
  leaveCover.current = () => {
    if (!covered) return;
    screenScroll.current = 0;
    navigate("/");
  };
  /** To one of your concerts or festivals: from a festival to one of its concerts, or from a friend's profile. */
  const openEvent = useCallback((target: OpenTarget) => {
    leaveCover.current();
    setReopen(target.id);
    setOpened((n) => n + 1);
    setCurrentNav(target.kind === "festival" ? "festivals" : (daysFromToday(target.date) ?? -1) >= 0 ? "upcoming" : "home");
    window.scrollTo(0, 0);
  }, []);
  /** Back to the list the event is in (its date may have moved it), with its pop-up open. */
  const finishEditing = (date?: string) => {
    if (!editing) return;
    if (editing.kind === "concert") {
      setReopen(editing.concert.id);
      if (date) setCurrentNav((daysFromToday(date) ?? -1) >= 0 ? "upcoming" : "home");
    } else {
      setReopen(editing.festival.id);
    }
    setEditing(null);
  };

  const openOver = (path: string, state: object) => {
    if (!covered) screenScroll.current = window.scrollY;
    navigate(path, { state: { ...state, from: festivalPageId ? "festival" : bandName ? "band" : profileName ? "profile" : covered ? "post" : "screen" } });
  };
  const openPost = (id: number, compose: boolean) => openOver(`/feed/${id}`, { compose });
  const openBand = (name: string) => {
    setFinding(false);
    if (name !== bandName) openOver(bandPath(name), {});
  };
  const openBandRef = useRef(openBand);
  openBandRef.current = openBand;
  const openBandFixed = useCallback((name: string) => openBandRef.current(name), []); // the same one each time, for the context
  const openProfileRef = useRef((_: string) => {});
  openProfileRef.current = (username) => {
    setFinding(false);
    if (username !== profileName) openOver(profilePath(username), {});
  };
  const profiles = useMemo(() => ({
    open: (username: string) => openProfileRef.current(username),
    known: new Set([user.username, ...(friends?.friends ?? []).map((f) => f.username)]),
  }), [user.username, friends]);
  const openFestival = (pageId: number, tab?: string, topic?: number | null, kind?: PageKind) => {
    setFinding(false);
    openOver(festivalPath(pageId, tab, topic, kind), {});
  };
  const openFestivalRef = useRef(openFestival);
  openFestivalRef.current = openFestival;
  const openFestivalFixed = useCallback((pageId: number, kind?: PageKind) => openFestivalRef.current(pageId, undefined, null, kind), []);
  /** From the bell. */
  const openNotification = (target: NotificationTarget) => {
    if ("post" in target) {
      if (target.post !== postId) openPost(target.post, false);
    } else if ("festival_page" in target) {
      openFestival(target.festival_page, target.topic ? "forum" : target.chat ? "chat" : "info", target.topic, target.show ? "show" : "festival");
    } else if ("person" in target) {
      profiles.open(target.person);
    } else if ("discover" in target || "account" in target) {
      handleNavItemClick("discover" in target ? "discover" : "account");
      window.scrollTo(0, 0);
    } else if ("friends" in target) {
      handleNavItemClick("friends");
      reloadInvites();
      reloadFriends();
      window.scrollTo(0, 0);
    } else {
      setAdding(null);
      setEditing(null);
      openEvent("festival" in target ? { kind: "festival", id: target.festival } : { kind: "concert", id: target.concert, date: target.date });
    }
  };
  // from a notification in the browser or an email: /go?post=5 (see notification_path in api/lib/notify-email.php)
  const openNotificationRef = useRef(openNotification);
  openNotificationRef.current = openNotification;
  useEffect(() => {
    if (location.pathname !== "/go") return;
    const target = readLink(location.search);
    navigate("/", { replace: true });
    if (target) openNotificationRef.current(target);
  }, [location.pathname, location.search, navigate]);
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    const go = (event: MessageEvent) => {
      const url = typeof event.data?.open === "string" ? new URL(event.data.open, window.location.origin) : null;
      if (url?.pathname === "/go") navigate(`/go${url.search}`);
    };
    navigator.serviceWorker.addEventListener("message", go);
    return () => navigator.serviceWorker.removeEventListener("message", go);
  }, [navigate]);
  const cameFrom = (location.state as { from?: "band" | "festival" | "post" | "profile" | "screen" } | null)?.from;
  const goBack = () => {
    if (cameFrom) navigate(-1);
    else navigate("/", { replace: true });
  };
  const wasCovered = useRef(covered);
  useEffect(() => {
    if (!covered && wasCovered.current) {
      const y = screenScroll.current;
      requestAnimationFrame(() => window.scrollTo(0, y));
    }
    wasCovered.current = covered;
  }, [covered]);

  const homeProps = {
    onAdd: () => setAdding(EventType.Concert),
    onImport: () => setAdding(EventType.Import),
    onFriends: () => handleNavItemClick("friends"),
    people: friends ? friends.friends.length + friends.outgoing.length + friends.emailed.length : null,
  };
  const currentNavScreen = (() => {
    switch (currentNav) {
      case "home":
        return <Home key={`home-${opened}`} upcoming={false} openId={reopen} {...homeProps} />;
      case "upcoming":
        return <Home key={`upcoming-${opened}`} upcoming openId={reopen} {...homeProps} />;
      case "festivals":
        return <Festivals key={`festivals-${opened}`} openId={reopen} onAdd={() => setAdding(EventType.Festival)} />;
      case "discover":
        return <Discover spotifyResult={spotifyResult} onDismissResult={() => setSpotifyResult(null)} onGoTo={handleNavItemClick} />;
      case "feed":
        return <Feed friendCount={friends ? friends.friends.length : null} onGoTo={handleNavItemClick} onOpenPost={openPost} onFindBand={() => setFinding(true)} />;
      case "account":
        return <AccountPage />;
      case "friends":
        return (
          <>
            {inviteNotice && (
              <div className="invite-banner" role="status">
                <FontAwesomeIcon icon={faEnvelopeOpen} />
                <span>{inviteNotice}</span>
                <button type="button" className="person-cancel" onClick={() => setInviteNotice("")} aria-label="Dismiss">
                  <FontAwesomeIcon icon={faXmark} />
                </button>
              </div>
            )}
            <FriendsPage
              invites={invites}
              friends={friends}
              reloadInvites={reloadInvites}
              reloadFriends={reloadFriends}
              onGoTo={handleNavItemClick}
            />
          </>
        );
      default:
        return null;
    }
  })();

  return (
    <OpenBandContext.Provider value={openBandFixed}>
    <OpenFestivalPageContext.Provider value={openFestivalFixed}>
    <OpenProfileContext.Provider value={profiles}>
    <EditEventContext.Provider value={startEditing}>
    <OpenEventContext.Provider value={openEvent}>
      <div className="app-shell">
        <Navbar
          currentNav={currentNav}
          onNavItemClick={handleNavItemClick}
          user={user}
          onLogout={logout}
          onProfile={() => profiles.open(user.username)}
          onFindBand={() => setFinding(true)}
          waitingCount={waiting}
          onNotification={openNotification}
        />
        <main className="content">
          <UnratedNotice />
          {postId !== null && (
            <PostPage
              key={postId}
              postId={postId}
              compose={Boolean((location.state as { compose?: boolean } | null)?.compose)}
              onBack={goBack}
              backLabel={!cameFrom || (cameFrom === "screen" && currentNav === "feed") ? "Feed" : "Back"}
            />
          )}
          {bandName !== null && <BandPage key={bandName} name={bandName} onBack={goBack} onOpenPost={openPost} />}
          {festivalPageId !== null && (
            <FestivalPage key={festivalPageId} id={festivalPageId} onBack={goBack} onOpenPost={openPost} onAdded={() => setOpened((n) => n + 1)} />
          )}
          {profileName !== null && <ProfilePage key={profileName} username={profileName} onBack={goBack} onOpenPost={openPost} />}
          <div className="screen" hidden={covered}>
            {editing ? (
              <div className="page-header adding" key={`heading-edit-${editing.kind}`}>
                <div>
                  <button className="back-link glass" onClick={() => finishEditing()}>
                    <FontAwesomeIcon icon={faArrowLeft} /> Back
                  </button>
                  <p className="eyebrow">
                    {editing.kind === "festival"
                      ? `${editing.festival.festival}: fix the details or the photo`
                      : `${editing.concert.artist}: fix the details, the photo or your rating`}
                  </p>
                  <h1 className="greeting">{editing.kind === "festival" ? "Edit festival" : "Edit concert"}</h1>
                </div>
              </div>
            ) : adding ? (
              <div className="page-header adding" key={`heading-${adding}`}>
                <div>
                  <button className="back-link glass" onClick={() => setAdding(null)}>
                    <FontAwesomeIcon icon={faArrowLeft} /> Back
                  </button>
                  <p className="eyebrow">{adding === EventType.Import && setlistFm ? "From setlist.fm, Ticketmaster or StubHub" : ADD_HEADINGS[adding].eyebrow}</p>
                  <h1 className="greeting">{ADD_HEADINGS[adding].title}</h1>
                </div>
              </div>
            ) : currentNav === "friends" || currentNav === "feed" || currentNav === "discover" || currentNav === "account" ? (
              <div className="page-header" key={`heading-${currentNav}`}>
                <div>
                  <p className="eyebrow">{SUBTITLES[currentNav]}</p>
                  <h1 className="greeting">{{ feed: "Feed", discover: "Discover", friends: "Friends", account: "Account" }[currentNav]}</h1>
                </div>
              </div>
            ) : (
              <div className="page-header">
                <div>
                  <p className="eyebrow">{SUBTITLES[currentNav]}</p>
                  <h1 className="greeting">Welcome{user.is_new ? "" : " back"}, {user.fname}!</h1>
                </div>
                <AddEventButton onSelect={setAdding} />
              </div>
            )}
            {editing ? (
              <div className="add-event" key={`edit-${editing.kind}`}>
                {editing.kind === "concert" ? (
                  <ConcertForm concert={editing.concert} onCancel={() => finishEditing()} onDone={(date) => finishEditing(date)} />
                ) : (
                  <FestivalForm festival={editing.festival} onCancel={() => finishEditing()} onDone={() => finishEditing()} />
                )}
              </div>
            ) : adding ? (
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
    {finding && <BandSearch friends={friends?.friends ?? []} onOpen={openBand} onOpenFestival={openFestival} onOpenFriend={profiles.open} onClose={() => setFinding(false)} />}
    </OpenEventContext.Provider>
    </EditEventContext.Provider>
    </OpenProfileContext.Provider>
    </OpenFestivalPageContext.Provider>
    </OpenBandContext.Provider>
  );
}
