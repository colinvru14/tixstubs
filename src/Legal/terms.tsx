import { Link } from "react-router-dom";
import { LEGAL } from "./details";
import { Contact, Fill, LegalDoc } from "./parts";

export const TERMS: LegalDoc = {
  title: "Terms and Conditions",
  intro: (
    <p>
      These terms are the agreement between you and <Fill value={LEGAL.operator} missing="who runs CrowdNote" /> ("we",
      "us") for using CrowdNote. By creating an account or using CrowdNote, you agree to them. If you don't agree,
      please don't use it.
    </p>
  ),
  summary: [
    "Be yourself, keep your password to yourself, and be kind in comments.",
    "What you add is yours. You let us store it and show it to the people it's shared with. Shows you rate are visible to everyone on CrowdNote.",
    "Only import your own ticket history, and only add friends who were there.",
    "CrowdNote is free and provided as is. Show details from other services may be wrong.",
    "You can leave any time. We can close accounts that break these terms.",
  ],
  sections: [
    {
      id: "account",
      title: "Your account",
      body: (
        <>
          <p>You need to be at least {LEGAL.minimumAge} years old to use CrowdNote. If you're under the age of majority where
            you live, you need a parent's or guardian's permission.</p>
          <p>Use your real name and an email address you can get to, and keep your password secret. You're responsible for
            what happens on your account, so let us know at <Contact /> if you think someone else has got into it. An
            account is for one person; don't share it or create one for someone else.</p>
        </>
      ),
    },
    {
      id: "your-content",
      title: "What you add",
      body: (
        <>
          <p>The shows, ratings, notes and comments you add are yours. You give us permission to store them, show them to
            you, and show them to the people you share them with (see the <Link to="/privacy#who-can-see">Privacy
            Policy</Link>), only so we can run CrowdNote. That permission ends when you delete them or your account, except
            for copies in backups until they're overwritten.</p>
          <p>You're responsible for what you post. Only add things you have the right to share. Cover images you link to
            remain their owners' property.</p>
        </>
      ),
    },
    {
      id: "sharing",
      title: "Friends and shared shows",
      body: (
        <>
          <p>Only add friends to shows they actually went to, or have tickets for, with you. They can accept or decline. Once
            they're on a show, they'll see everyone's ratings, notes and comments for it.</p>
          <p>Shows you rate, with your note and favourite song, are visible to everyone on CrowdNote unless you mark them for friends or only you, and your friends can
            comment on them. Notes, and comments there and on shared shows, are a place to talk about the show. Don't post anything hateful, harassing, threatening, sexually
            explicit, illegal, or anyone's private information, and don't spam people with friend requests
            or invites. Only invite someone you know who'd want it.</p>
          <p>If someone does, use the "…" on what they posted to report it or block them. We look at reports and may hide or
            remove what breaks these terms. Something several people report is hidden until we've looked. Please don't
            report things just because you disagree.</p>
        </>
      ),
    },
    {
      id: "imports",
      title: "Imports and outside services",
      body: (
        <>
          <p>Only import order history and links from your own Ticketmaster, StubHub or setlist.fm account. You're responsible for
            following those services' own terms.</p>
          <p>Event details, artist photos, setlists and suggested shows come from outside services such as Ticketmaster,
            setlist.fm and Spotify. We can't promise they're complete or correct, or that a suggested show still has
            tickets. Tickets are bought on Ticketmaster's site, under its terms, not from us. Those services, their names
            and their images belong to their owners, and CrowdNote isn't affiliated with or endorsed by them.</p>
          <p>If you connect Spotify, you're also following Spotify's terms, and you can disconnect at any time.</p>
        </>
      ),
    },
    {
      id: "acceptable-use",
      title: "Using CrowdNote fairly",
      body: (
        <>
          <p>Don't:</p>
          <ul>
            <li>pretend to be someone else;</li>
            <li>try to get into other people's accounts or parts of CrowdNote you aren't meant to reach;</li>
            <li>scrape, copy or collect information about other users, or try to work out who has an account;</li>
            <li>overload, disrupt or reverse-engineer the service, or use bots or automated tools on it;</li>
            <li>use CrowdNote to break the law or anyone else's rights.</li>
          </ul>
        </>
      ),
    },
    {
      id: "service",
      title: "The service",
      body: (
        <p>CrowdNote is free. We're always working on it, so features may change, and we may pause or stop the service. If we
          plan to shut it down, we'll give you reasonable notice so you can ask for a copy of your information.</p>
      ),
    },
    {
      id: "ending",
      title: "Leaving or closing an account",
      body: (
        <p>You can stop using CrowdNote whenever you like, and delete your account on the Account page or by emailing <Contact privacy />. We may suspend
          or close an account that breaks these terms or puts other people or the service at risk. Where it's reasonable, we'll
          tell you why first.</p>
      ),
    },
    {
      id: "disclaimers",
      title: "Disclaimers and liability",
      body: (
        <>
          <p>CrowdNote is provided "as is" and "as available", without warranties of any kind, to the fullest extent the law
            allows. We don't promise it will always be available or error-free, or that your information can never be lost.
            Keep your own copies of anything important.</p>
          <p>To the fullest extent the law allows, we aren't liable for indirect or consequential losses, or for anything
            other users post. Nothing in these terms limits rights
            you have under consumer protection law that can't be waived.</p>
        </>
      ),
    },
    {
      id: "changes",
      title: "Changes to these terms",
      body: (
        <p>We may update these terms. We'll change the date at the top, and tell you in the app before any important change
          takes effect. If you keep using CrowdNote after that, you agree to the new terms.</p>
      ),
    },
    {
      id: "law",
      title: "Governing law",
      body: (
        <p>These terms are governed by the laws of{" "}
          <Fill value={LEGAL.governingLaw} missing="province or state, and country" />, unless the law where you live says
          otherwise.</p>
      ),
    },
    {
      id: "contact",
      title: "Contact",
      body: (
        <p>Questions about these terms: <Contact />. How we handle your information is covered in the{" "}
          <Link to="/privacy">Privacy Policy</Link>.</p>
      ),
    },
  ],
};
