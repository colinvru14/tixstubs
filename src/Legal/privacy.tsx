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
    "Everyone on CrowdNote can see your name, your photo and the shows you rate, with your note and favourite song. Shows you haven't rated are only for your friends, or only for you if you prefer.",
    "No ads, no analytics, no tracking cookies, and we never sell your information.",
    "If you connect Spotify, we only read which artists you play most and follow, to suggest shows. Disconnect any time.",
    "Imported order PDFs are read in your browser. Only each show's name, date, venue and city reach us.",
    <>You can delete your account yourself, on the Account page, or by emailing <Contact privacy />.</>,
  ],
  sections: [
    {
      id: "what-we-collect",
      title: "What we collect",
      body: (
        <>
          <p><strong>Your account.</strong> Your first and last name, username, email address and password. Passwords are
            stored only as a one-way hash, so nobody (us included) can read them. If you change your email address, we keep the
            new one next to the old until you confirm it or cancel, and then only the one you use.</p>
          <p><strong>Photos and videos you add to a show.</strong> Photos are saved again at web size, which drops the
            hidden details the original carried, such as where and when it was taken. Videos (up to 2 minutes) are uploaded
            as you recorded them and then made smaller on our server, to at most 1080p. The original is deleted once
            that's done. We remove their metadata, including the location your phone may have stored, before anyone can
            see them.</p>
          <p><strong>Your profile photo, if you add one.</strong> The square you crop on the Account page, saved again at a
            small size. Saving it again drops everything else the original file carried, such as where and when it
            was taken.</p>
          <p><strong>Google or Apple, if you sign in with them.</strong> Your name, your email address and the id Google or
            Apple gives your account, which is how we recognise you the next time. We don't get your Google or Apple
            password or anything else from those accounts. If you choose to hide your email from Apple, we get a private
            address from Apple that forwards to yours.</p>
          <p><strong>Your shows.</strong> The concerts and festivals you add: artist or festival name, date, venue and city,
            the cover image link, and any rating, note and favourite song you give a show.</p>
          <p><strong>Friends and shared shows.</strong> Who you're friends with, friend requests you send or receive, the
            shows you add friends to (and whether they said yes), and the comments you post on shared shows and on
            friends' ratings.</p>
          <p><strong>Email addresses you invite.</strong> If you invite someone by email, we use the address to send them that
            one invite, with your name and the show if there is one. We don't use it for anything else.</p>
          <p><strong>Your contacts stay on your phone.</strong> In the apps you can pick a contact to invite. The app only gets the
            contact you pick, uses their name to write the message, and keeps the name on your phone. It isn't sent to us.</p>
          <p><strong>Notifications, if you allow them.</strong> The address Apple or Google gives the app on your phone, or the one your browser's
            maker gives your browser, which notifications you want, and which friends you want to hear from when they rate a show. They
            aren't told that you do. Also your time zone, so reminders come during the day, and the shows whose prices you track.</p>
          <p><strong>Discover.</strong> The area you want shows suggested in: a city you type, or your location if you
            choose to share it, which we round to about a kilometre before keeping it. Also how far you'll travel.</p>
          <p><strong>Spotify, if you connect it.</strong> Your Spotify display name and user id, the artists you play most
            and the artists you follow (with their Spotify photo and link), and the keys Spotify gives us to read those
            again. We ask Spotify for read-only access to just these two things: not your playlists, listening history,
            email or anything else, and we never post to your account.</p>
          <p><strong>Technical information.</strong> A session cookie that keeps you logged in (see <a href="#cookies">Cookies</a>).
            Like any website, our host's servers also record standard request logs, such as your IP address, browser type and
            the pages requested. To stop password guessing, we count recent tries to log in or reset a password for up to a
            day, by username or email and IP address, stored in a scrambled form.</p>
          <p><strong>Error reports.</strong> When something breaks in the website, your browser tells us what went wrong, on which kind of page and in
            which browser. We don't keep who it happened to, and delete the report 30 days after the error last happened.</p>
        </>
      ),
    },
    {
      id: "imports",
      title: "Importing your past shows",
      body: (
        <>
          <p>When you import a Ticketmaster or StubHub order history, your browser reads the PDF or pasted text on your own
            device. Only the details of each show (its name, date, venue and city) are sent to us so we can look the shows
            up. The file itself is never uploaded or kept, and nothing is saved until you choose which shows to add.</p>
          <p>When you import from setlist.fm (which only some people can do for now), we send it the username you type and get back the shows that person marked as
            attended, which anyone can see there. We don't keep the username, and only the shows you choose are saved.</p>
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
            friends find you and share shows with you, suggest upcoming shows near you from the shows you've added and
            rated (and your Spotify artists, if connected), and keep the service secure and working.</p>
          <p>We don't show ads, we don't use analytics or tracking tools, and we don't sell or rent your information to
            anyone. We don't send marketing email. We email you about your account, such as a link to reset your password, and, once
            you've confirmed your address, about things that happen on CrowdNote: a friend adding you to a show, a comment, new shows near you or,
            if you turn it on, a price that dropped. You choose which on the Account page or with the link at the bottom of each email, which can also stop them all.</p>
        </>
      ),
    },
    {
      id: "who-can-see",
      title: "Who can see what",
      body: (
        <>
          <p><strong>You choose for each show.</strong> Shows are for everyone unless you mark one "Friends only" or "Only
            me". Everyone means what the rest of this section says. A friends-only show and its rating are only seen by your
            friends, and don't count towards the artist's average. A show marked "Only me" is seen by nobody else,
            so it can't have friends on its stub. If you accept an invite to a show you'd marked that way, yours becomes friends-only.</p>
          <p><strong>Shows you've been to but haven't rated</strong> are on your profile, which only your friends can open:
            the artist, date, venue and photo, and which of the friends you both have went with you. Until December 26, 2026
            these were private. To keep them to yourself, turn them off on your Account page; the friends you add to a show
            still see that show.</p>
          <p><strong>Upcoming shows and festivals are private.</strong> Nobody else can see them,
            except the friends you add to a show or festival. Friends on a festival with you see its photos, videos and
            comments and which artists you saw, and you share the shows of the artists you both saw there.</p>
          <p><strong>Festival pages.</strong> Everyone who adds the same festival shares a page for it. It opens to everyone who is logged in once people who
            aren't on the same festival stub have added it, or someone has written in its forum or tips. It shows the festival's name, dates and place as people entered
            them, and how many people added it, but never who. Your packing list is only for you.</p>
          <p><strong>Show pages.</strong> A single show has the same kind of page, shared by everyone who adds it, and it opens to everyone the same way, or
            when someone opens it from Ticketmaster's listings. It never counts a show you've set to only you, except for you. Shows whose prices you track are only listed for you.
            If you add what you paid for a ticket, or saw it for, everyone who can open the page sees the price, the day and where it was from, but not that it was you. You can delete it any time.</p>
          <p><strong>What you write on a festival or show page</strong> shows your name and profile photo, so people can tell you're going. Everyone who is logged in can
            read the forum and tips, and everyone who has added the festival or show can read the chat, including anyone who adds it later. You can delete what you wrote; deleting
            a topic deletes its replies.</p>
          <p><strong>Shows you rate</strong> are visible to everyone who is logged in to CrowdNote, in the Feed and on the band's page:
            the show, its date and venue, your rating, note and favourite song, with your name and profile photo. Anyone
            looking also sees which of their own friends went with you. They count towards the band's average rating and
            favourite songs. This includes shows you rated before December 22, 2026, when only friends could see them.
            To take a rating out of all of these, clear it or change who can see the show.</p>
          <p><strong>Comments on a rating</strong> are only visible to its owner and their friends, who are also the only
            ones who can add them. You can delete any comment on your own rating.</p>
          <p><strong>Your Discover page</strong>, your area and your Spotify artists are only for you. Friends don't see
            them.</p>
          <p><strong>Finding you.</strong> There's no public directory. Someone can only send you a friend request by typing your exact
            username, which people who aren't your friends don't see on your ratings. When they send you a friend request, they see your name, username and profile photo.
            Someone who invites you by email isn't told whether that address has an account.</p>
          <p><strong>Your profile photo</strong> shows wherever your name does: to friends, in the Feed, on bands' pages, on shared shows
            and comments, and with friend requests. It's only shown to people who are logged in to CrowdNote.</p>
          <p><strong>Friends</strong> see your name, username, profile photo and the shows you've been to, and can add you to a show. You
            choose whether to accept. Your profile, which only your friends can open, puts those shows together, by festival if they
            were at one, with numbers worked out from them, such as how many artists you've seen and the ones you see most.</p>
          <p><strong>On a shared show</strong>, everyone on that show sees who else is on it, each person's rating and rating
            note for it, the comments, and the photos and videos. Comments, photos and videos you add there are
            visible to everyone on the show, including anyone who joins later.</p>
          <p><strong>If you like a rating, a comment or something on a festival or show page</strong>, everyone who can see it sees how many people like it. Only your
            friends see that you're one of them.</p>
          <p><strong>The bell</strong> lists what people did that's about you: likes, comments, replies on festival and show pages, photos on shows you share,
            friend requests and invites. We keep when you last looked at it, to show what's new.</p>
          <p><strong>If you block someone</strong>, you stop seeing each other's ratings, comments, photos, videos and posts on
            festival and show pages, and you aren't friends any more. They aren't told. On shows you already share, you each still see that the other is on it.</p>
          <p><strong>If you report something</strong>, whoever runs CrowdNote gets an email with what you reported, whose it is, your
            name and what you wrote. The person you reported isn't told it was you. When three people report the same
            thing, it's hidden from everyone but its owner until it's been looked at.</p>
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
            <li><strong>Ticketmaster's Discovery API</strong> receives artist names (including what you type to find a band), dates, venues, festival names or event links to find
              event details, bands and artist photos, and, for Discover, the city you type or your rounded location and the
              artists you like, to find shows near you. It doesn't receive your name, email or account. Ticket links take
              you to Ticketmaster's own site, where their privacy policy applies.</li>
            <li><strong>Spotify</strong>, only if you connect it: you log in on Spotify's own site and choose to let
              CrowdNote read your top and followed artists. We never see your Spotify password.</li>
            <li><strong>Google and Apple</strong>, only if you sign in with them: you log in on their own site, and they
              tell us who you are (see above). We never see your Google or Apple password.</li>
            <li><strong>Apple's push service</strong>, only if you allow notifications in the iPhone app: it carries each one to your phone,
              with what it says, such as a friend's name, the show and the start of a comment.</li>
            <li><strong>Google's push service</strong> (Firebase Cloud Messaging), only if you allow notifications in the Android app: it does the
              same there. Google's software in the app also gives your phone an id for this.</li>
            <li><strong>Your browser's push service</strong> (Google's, Mozilla's, Apple's or Microsoft's), only if you turn on notifications in
              a browser: it carries each one there. What it says is encrypted, so only your browser can read it.</li>
            <li><strong>setlist.fm</strong> receives your username there if you import your shows from it, artist names you look up, and a show's date, to find setlists, and a
              festival's place and dates, to find who played.</li>
            <li><strong>NeedATicket</strong> receives an artist's name and a show's date, to find what resale tickets cost. It doesn't receive anything about you.
              Links to tickets take you to its site or a ticket seller's, where their own privacy policies apply.</li>
            <li><strong>Open-Meteo</strong> receives a festival's or show's city and dates, to find its weather. It doesn't receive anything about you.</li>
            <li><strong>Google Maps</strong> only gets a festival's or show's place, and only if you tap Directions or Places to stay on its page.</li>
            <li><strong>OpenFreeMap</strong> sends the Android app the small map on a show's page, so it gets your IP address and which area
              the map is of. Your phone's own maps service (usually Google's) finds where the venue is.</li>
            <li><strong>Images</strong> such as artist photos load directly from where they're hosted (usually Ticketmaster's
              image servers), so those servers see your IP address, as with any image on the web.</li>
          </ul>
          <p>CrowdNote isn't affiliated with or endorsed by Ticketmaster, StubHub, NeedATicket, setlist.fm, Spotify, Google or Apple.</p>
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
            with the comments on your rating of it. Photos and videos you added to a shared show stay there for the
            others when you leave it; you can remove any of yours whenever you like. When the last person leaves a shared
            show, its comments, photos and videos are deleted too. If you unfriend someone, comments you've already left on each other's ratings stay where they are.</p>
          <p>Your Spotify artists are read again every few days while you're connected. When you disconnect Spotify, we
            delete the keys and the artists we read from it straight away. You can also remove CrowdNote's access from
            your Spotify account settings. Clearing your area in Discover deletes it. If you sign in with Google or Apple, you
            can remove CrowdNote from your Google or Apple account settings at any time.</p>
          <p>When you log out of the iPhone app or a browser, we forget its address for notifications. Price drops, reminders and new shows
            we told you about are deleted after 30 days.</p>
          <p>Reports are kept for up to a year, with a copy of what was reported. We keep the list of people you've blocked until you unblock them.</p>
          <p>The address on an email invite is deleted when the invite is used or taken back, and after 60 days at most. If
            someone asks for no more invites, we keep a scrambled form of their address, only so we can keep that promise.</p>
          <p>When your account is deleted, we delete your account, profile photo, the photos and videos you added, shows, ratings, friendships, comments, likes, area and
            anything from Spotify, along with the link to your Google or Apple sign-in. Server logs
            and backups are kept by our host for a limited time before they're overwritten. We also keep a daily backup of our own on a computer we control, in case
            something happens to our host, and delete each one after about a month.</p>
        </>
      ),
    },
    {
      id: "your-choices",
      title: "Your choices and rights",
      body: (
        <>
          <p>In the app you can edit or delete your shows, ratings and notes, delete your comments, remove friends, leave a
            shared show by deleting it from your list, change your Discover area, and connect or disconnect Spotify.</p>
          <p>On the Account page you can change your name, email address, photo and password, download a copy of your information, and delete your account. To
            correct anything else or delete your account another way, email <Contact privacy />.
            Depending on where you live, privacy laws such as Quebec's Act respecting the protection of personal
            information in the private sector, Canada's PIPEDA, the EU and UK GDPR or California's CCPA may give you
            further rights, and you can complain to your local data protection authority (in Quebec, the Commission
            d'accès à l'information). We'll answer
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
          you believe a child has made an account, email <Contact privacy /> and we'll delete it.</p>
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
        <p>Questions about privacy or your information: <Contact privacy />. The person in charge of protecting
          personal information at CrowdNote is <Fill value={LEGAL.privacyOfficer} missing="privacy officer" />, who can
          be reached at the same address. See also our{" "}
          <Link to="/terms">Terms and Conditions</Link>.</p>
      ),
    },
  ],
};
