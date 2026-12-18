import { Link } from "react-router-dom";
import { LEGAL } from "./details";
import { Contact, Fill, LegalDoc } from "./parts";

/*
 * Written from what the app actually does (see api/). If a feature changes what's collected, who sees
 * it or which outside service gets it, change this too and bump LEGAL.updated.
 */
export const PRIVACY: LegalDoc = {
  title: "Privacy Policy",
  intro: (
    <p>
      CrowdNote is run by <Fill value={LEGAL.operator} missing="who runs CrowdNote" /> ("we", "us"). This policy
      explains what we keep about you when you use CrowdNote, who can see it, and what you can do about it.
    </p>
  ),
  summary: [
    "We keep what you give us: your name, username, email, and the shows you add.",
    "Friends see your name and the shows you rate, with your note. Shows you haven't rated stay private.",
    "No ads, no analytics, no tracking cookies, and we never sell your information.",
    "Imported order PDFs are read in your browser. Only each show's name, date, venue and city reach us.",
    <>Want your account deleted? Email <Contact />.</>,
  ],
  sections: [
    {
      id: "what-we-collect",
      title: "What we collect",
      body: (
        <>
          <p><strong>Your account.</strong> Your first and last name, username, email address and password. Passwords are
            stored only as a one-way hash, so nobody (us included) can read them.</p>
          <p><strong>Your shows.</strong> The concerts and festivals you add: artist or festival name, date, venue and city,
            the cover image link, and any rating and note you give a show.</p>
          <p><strong>Friends and shared shows.</strong> Who you're friends with, friend requests you send or receive, the
            shows you add friends to (and whether they said yes), and the comments you post on shared shows and on
            friends' ratings.</p>
          <p><strong>Technical information.</strong> A session cookie that keeps you logged in (see <a href="#cookies">Cookies</a>).
            Like any website, our host's servers also record standard request logs, such as your IP address, browser type and
            the pages requested.</p>
        </>
      ),
    },
    {
      id: "imports",
      title: "Importing your ticket history",
      body: (
        <>
          <p>When you import a Ticketmaster or StubHub order history, your browser reads the PDF or pasted text on your own
            device. Only the details of each show (its name, date, venue and city) are sent to us so we can look the shows
            up. The file itself is never uploaded or kept, and nothing is saved until you choose which shows to add.</p>
          <p>When you paste a Ticketmaster event link, we use it to look up that event's details.</p>
        </>
      ),
    },
    {
      id: "how-we-use",
      title: "How we use it",
      body: (
        <>
          <p>Only to run CrowdNote: to log you in, show you your shows, find artist photos, setlists and event details, let
            friends find you and share shows with you, and keep the service secure and working.</p>
          <p>We don't show ads, we don't use analytics or tracking tools, and we don't sell or rent your information to
            anyone. We don't send marketing email. If we ever need to email you, it will be about your account.</p>
        </>
      ),
    },
    {
      id: "who-can-see",
      title: "Who can see what",
      body: (
        <>
          <p><strong>Shows you haven't rated are private</strong>, and so are your festivals. Nobody else can see them,
            except the friends you add to a show.</p>
          <p><strong>Shows you rate</strong> appear in your friends' feeds: the show, its date and venue, your rating and
            your note, and which of their friends went with you. Your friends can comment on your rating, and those
            comments are visible to you and your friends. You can delete any comment on your own rating. To take a
            rating out of the feed, clear it.</p>
          <p><strong>Finding you.</strong> There's no public directory. Someone can only find you by typing your exact
            username. When they send you a friend request, they see your name and username.</p>
          <p><strong>Friends</strong> see your name and username and your rated shows, and can add you to a show. You
            choose whether to accept.</p>
          <p><strong>On a shared show</strong>, everyone on that show sees who else is on it, each person's rating and rating
            note for it, and the comments. Comments you post there are visible to everyone on the show, including
            anyone who joins later.</p>
          <p>We may also share information if the law requires it, or to protect people's safety or the service.</p>
        </>
      ),
    },
    {
      id: "services",
      title: "Services we rely on",
      body: (
        <>
          <p>We use a few outside services to run CrowdNote. Each gets only what it needs:</p>
          <ul>
            <li><strong>Our web host</strong> stores the website and database, so your account and shows are kept on its servers, which may be in
              another country than yours.</li>
            <li><strong>Ticketmaster's Discovery API</strong> receives artist names, dates, venues or event links to find
              event details and artist photos. It doesn't receive your name, email or account.</li>
            <li><strong>setlist.fm</strong> receives an artist and date to find the setlist for a show.</li>
            <li><strong>Images</strong> such as artist photos load directly from where they're hosted (usually Ticketmaster's
              image servers), so those servers see your IP address, as with any image on the web.</li>
          </ul>
          <p>CrowdNote isn't affiliated with or endorsed by Ticketmaster, StubHub or setlist.fm.</p>
        </>
      ),
    },
    {
      id: "cookies",
      title: "Cookies",
      body: (
        <p>We use a single cookie, <code>crowdnote_session</code>, to keep you logged in. It's essential for CrowdNote to work,
          can't be read by scripts on the page, and expires after 30 days or when you log out. The app also keeps your
          lists in your browser's memory while it's open so pages load quickly; that's cleared when you log out or close the
          tab. There are no advertising or tracking cookies.</p>
      ),
    },
    {
      id: "keeping",
      title: "How long we keep it",
      body: (
        <>
          <p>We keep your information for as long as you have an account. When you delete a show, it's removed along
            with the comments on your rating of it. When the last person leaves a shared show, its comments are deleted
            too. If you unfriend someone, comments you've already left on each other's ratings stay where they are.</p>
          <p>When your account is deleted, we delete your account, shows, ratings, friendships and comments. Server logs
            and backups are kept by our host for a limited time before they're overwritten.</p>
        </>
      ),
    },
    {
      id: "your-choices",
      title: "Your choices and rights",
      body: (
        <>
          <p>In the app you can edit or delete your shows, ratings and notes, delete your comments, remove friends, and
            leave a shared show by deleting it from your list.</p>
          <p>To get a copy of your information, correct your account details or delete your account, email <Contact />.
            Depending on where you live, privacy laws such as Canada's PIPEDA, the EU and UK GDPR or California's CCPA
            may give you further rights, and you can complain to your local data protection authority. We'll answer
            requests within 30 days.</p>
        </>
      ),
    },
    {
      id: "security",
      title: "Security",
      body: (
        <p>CrowdNote is served over HTTPS, passwords are hashed, and the session cookie is hidden from scripts. No service
          can promise perfect security, so use a password you don't use anywhere else. If we learn of a breach that
          affects you, we'll tell you as the law requires.</p>
      ),
    },
    {
      id: "children",
      title: "Children",
      body: (
        <p>CrowdNote isn't meant for anyone under {LEGAL.minimumAge}, and we don't knowingly collect information from them. If
          you believe a child has made an account, email <Contact /> and we'll delete it.</p>
      ),
    },
    {
      id: "changes",
      title: "Changes to this policy",
      body: (
        <p>If we change this policy, we'll update the date at the top. If a change affects how your information is used or
          shared, we'll tell you in the app before it takes effect.</p>
      ),
    },
    {
      id: "contact",
      title: "Contact",
      body: (
        <p>Questions about privacy or your information: <Contact />. See also our{" "}
          <Link to="/terms">Terms and Conditions</Link>.</p>
      ),
    },
  ],
};
