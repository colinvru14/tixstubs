import { ReactNode, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import {
  faArrowRight, faCloudSun, faComments, faEyeSlash, faFilePdf, faHeart, faImages, faListOl, faLocationDot,
  faLock, faPlus, faStar, faTicket, faUserGroup, faWandMagicSparkles,
} from '@fortawesome/free-solid-svg-icons';
import { useAuth } from '../auth';
import { Footer } from '../CrowdNote';
import { EventTile } from '../Dashboard/components/EventTile';
import logo from '../images/logo_transparent.png';
import stage from '../images/auth-stage.jpg';
import confetti from '../images/auth-confetti.jpg';
import ticketPhoto from '../images/auth-ticket.jpg';
import { Browser, Phone, Shot } from './Frames';
import { ShotTabs } from './ShotTabs';
import * as shots from './screenshots';
import './css/Landing.css';

const RIBBON = ['Every show you’ve been to', 'Rate it', 'Relive the setlist', 'Share it with who was there', 'Find your next one'];

const QUESTIONS: { q: string; a: ReactNode }[] = [
  {
    q: 'What does it cost?',
    a: 'Nothing. CrowdNote is free, and there are no ads.',
  },
  {
    q: 'Do I have to type in every show I’ve been to?',
    a: 'No. Save your Ticketmaster or StubHub order history as a PDF and CrowdNote finds the concerts in it. For a single show, paste its Ticketmaster link. You can also add shows by hand, which is handy for the ones you paid for at the door.',
  },
  {
    q: 'Who can see my shows?',
    a: <>You choose for each show: everyone on CrowdNote, only your friends, or only you. Shows you rate are for everyone unless you change that, and shows you haven’t been to yet stay private. The <Link to="/privacy">Privacy Policy</Link> has the details.</>,
  },
  {
    q: 'Does it work on my phone?',
    a: 'Yes, in your phone’s browser. The whole site is made to fit a small screen, so you can rate the show on the way home.',
  },
  {
    q: 'What about festivals?',
    a: 'A festival gets its own stub. Pick the artists you saw from the line-up, and each one becomes a show you can rate. The festival also has a page with a forum, a chat and tips from people who are going.',
  },
];

/** In two weeks, so the last ticket's chip reads "In 2 weeks". */
function soon() {
  const d = new Date(Date.now() + 14 * 86400000);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/**
 * The page for people who don't have an account yet: "/" when nobody is logged in, and always at /welcome.
 * The pictures are real screenshots of the app with made-up people in it (see screenshots.ts).
 */
export default function Landing() {
  const { auth } = useAuth();
  const signedIn = auth.status === 'in';

  useEffect(() => {
    const before = document.title;
    document.title = 'CrowdNote: a diary for every concert you’ve been to';
    return () => {
      document.title = before;
      window.scrollTo(0, 0); // signing up starts at the top
    };
  }, []);

  const start = (label: string) => (
    <Link to={signedIn ? '/' : '/signup'} className="glass glass-primary lp-cta">
      {signedIn ? 'Open CrowdNote' : label} <FontAwesomeIcon icon={faArrowRight} />
    </Link>
  );

  return (
    <div className="lp">
      <header className="lp-nav">
        <Link to="/" className="lp-brand" aria-label="CrowdNote home">
          <img src={logo} alt="" />
          <span>CrowdNote</span>
        </Link>
        <nav className="lp-nav-links glass-track" aria-label="On this page">
          <a href="#stubs">Stubs</a>
          <a href="#friends">Friends</a>
          <a href="#festivals">Festivals</a>
          <a href="#discover">Discover</a>
          <a href="#import">Import</a>
        </nav>
        <div className="lp-nav-end">
          {!signedIn && <Link to="/login" className="lp-login">Log in</Link>}
          <Link to={signedIn ? '/' : '/signup'} className="glass glass-primary lp-nav-cta">{signedIn ? 'Open CrowdNote' : 'Sign up free'}</Link>
        </div>
      </header>

      <main>
        <section className="lp-hero">
          <div className="lp-hero-photo" aria-hidden="true"><img src={stage} alt="" /></div>
          <div className="lp-hero-text">
            <h1>Keep every show you’ve ever been to</h1>
            <p>
              CrowdNote is a diary for concerts and festivals. The stubs, the setlists, the photos and what you
              thought, saved with the friends who stood next to you.
            </p>
            <div className="lp-hero-actions">
              {start('Start your diary')}
              <a href="#stubs" className="glass lp-cta">See inside</a>
            </div>
            <p className="lp-fine">Free, with no ads.</p>
          </div>
          <div className="lp-stage">
            <Browser shot={shots.home} className="lp-stage-browser" eager />
            <Phone shot={shots.phoneStub} className="lp-stage-phone" eager />
            <Shot shot={shots.bell} className="lp-stage-bell" eager />
          </div>
        </section>

        <div className="lp-ribbon" aria-hidden="true">
          <div className="lp-ribbon-track">
            {[0, 1].map((copy) => (
              <span key={copy}>{[...RIBBON, ...RIBBON].map((words, i) => <span key={i}>{words}<i>✦</i></span>)}</span>
            ))}
          </div>
        </div>

        <section className="lp-section" id="stubs">
          <div className="lp-heading">
            <h2>Rate it while your ears are still ringing</h2>
            <p>Every show becomes a ticket stub. Open it up and the whole night is in there.</p>
          </div>
          <ShotTabs
            label="What’s on a stub"
            frame="sheet"
            tabs={[
              { id: 'rating', label: 'Rating', icon: faStar, shot: shots.stubRating, title: 'Your verdict, in half stars', text: 'Give it a rating, write down what made the night, and pick your favourite song from what they played.' },
              { id: 'setlist', label: 'Setlist', icon: faListOl, shot: shots.stubSetlist, title: 'What they played, in order', text: 'CrowdNote looks up the setlist for your date, encore and all. No more arguing about what they opened with.' },
              { id: 'photos', label: 'Photos', icon: faImages, shot: shots.stubPhotos, title: 'Everyone’s photos and videos', text: 'You filmed the chorus, your friend got the confetti. Everybody on the stub adds theirs, and you all get the lot.' },
              { id: 'friends', label: 'Friends', icon: faUserGroup, shot: shots.stubFriends, title: 'Who was there with you', text: 'Add the friends you went with. They keep their own copy with their own rating, and you share the comments.' },
            ]}
          />
        </section>

        <section className="lp-wall" aria-label="Ticket stubs from the app">
          <div className="lp-heading">
            <h2>Your wall of stubs, minus the shoebox</h2>
            <p>Paper tickets are gone. These ones don’t fade, and they know what you thought of the encore.</p>
          </div>
          {[shots.wallTop, shots.wallBottom].map((row, r) => (
            <div key={r} className={`lp-wall-row lp-wall-row-${r}`}>
              <div className="lp-wall-track">
                {[0, 1].map((copy) => (
                  <div key={copy} className="lp-wall-set" aria-hidden={copy === 1}>
                    {row.map((tile) => <img key={tile.src} src={tile.src} alt={copy === 0 ? tile.alt : ''} width={680} height={425} loading="lazy" />)}
                  </div>
                ))}
              </div>
            </div>
          ))}
        </section>

        <section className="lp-section lp-friends" id="friends">
          <div className="lp-friends-text">
            <h2>Find out what your friends really thought</h2>
            <p>When a friend rates a show, it lands in your feed. Like it, argue with it, or find out you were both there.</p>
            <ul className="lp-points">
              <li><FontAwesomeIcon icon={faHeart} /><span><strong>Talk about it.</strong> Comments and likes on every rating, between friends.</span></li>
              <li><FontAwesomeIcon icon={faUserGroup} /><span><strong>Share a stub.</strong> Invite whoever you went with, even if they’re not on CrowdNote yet.</span></li>
              <li><FontAwesomeIcon icon={faStar} /><span><strong>Look up any band.</strong> See what the crowd thinks of them live before you buy.</span></li>
            </ul>
          </div>
          <div className="lp-friends-phones">
            <Phone shot={shots.phoneFeed} />
            <Phone shot={shots.phoneComments} />
          </div>
        </section>

        <section className="lp-section" id="festivals">
          <div className="lp-heading">
            <h2>A whole weekend needs more than one stub</h2>
            <p>Festivals get their own page, shared with everybody who’s going.</p>
          </div>
          <ShotTabs
            label="On a festival’s page"
            frame="browser"
            tabs={[
              { id: 'info', label: 'Info', icon: faCloudSun, shot: shots.festivalInfo, title: 'Know before you go', text: 'Weather, directions, a packing list, and tips from people who are going too.' },
              { id: 'forum', label: 'Forum', icon: faComments, shot: shots.festivalForum, title: 'Ask the crowd', text: 'Where to stand, what to do if it rains, who else is going solo.' },
              { id: 'chat', label: 'Chat', icon: faUserGroup, shot: shots.festivalChat, title: 'Meet people before the gates open', text: 'One chat for everyone who’s added the festival.' },
              { id: 'lineup', label: 'Line-up', icon: faTicket, shot: shots.lineup, sheet: true, title: 'Tick off who you saw', text: 'Pick your artists from the line-up afterwards. Each one becomes a show you can rate.' },
            ]}
          />
        </section>

        <section className="lp-section lp-discover" id="discover">
          <Browser shot={shots.discover} />
          <div>
            <h2>Your next favourite night is already on sale</h2>
            <p>
              Discover finds upcoming shows near you, picked from the artists you’ve seen and the ratings you gave them.
              The better your diary, the better the picks.
            </p>
            <ul className="lp-points">
              <li><FontAwesomeIcon icon={faLocationDot} /><span><strong>Near you.</strong> Set your city and how far you’d travel.</span></li>
              <li><FontAwesomeIcon icon={faWandMagicSparkles} /><span><strong>Always with a reason.</strong> Every pick tells you why it’s there.</span></li>
            </ul>
          </div>
        </section>

        <section className="lp-section lp-pair">
          <article className="lp-card">
            <h3>Every band has a live record</h3>
            <p>Ratings, reviews, crowd favourites and the setlist they usually play.</p>
            <Browser shot={shots.band} />
          </article>
          <article className="lp-card">
            <h3>You, in numbers</h3>
            <p>Shows, artists, venues and the bands you keep going back to, on a profile only friends can open.</p>
            <Browser shot={shots.profile} />
          </article>
        </section>

        <section className="lp-section lp-import" id="import">
          <div className="lp-heading">
            <h2>Years of shows, added in one go</h2>
            <p>You already have the history. It’s sitting in your ticket accounts.</p>
          </div>
          <div className="lp-import-body">
            <ol className="lp-steps">
              <li>
                <span className="lp-step-icon"><FontAwesomeIcon icon={faFilePdf} /></span>
                <div><h3>Save your orders</h3><p>Open your past orders on Ticketmaster or StubHub and print the page to a PDF.</p></div>
              </li>
              <li>
                <span className="lp-step-icon"><FontAwesomeIcon icon={faWandMagicSparkles} /></span>
                <div><h3>Drop it in</h3><p>CrowdNote finds the concerts, adds the artist photos and leaves out the hockey games.</p></div>
              </li>
              <li>
                <span className="lp-step-icon"><FontAwesomeIcon icon={faPlus} /></span>
                <div><h3>Add them all</h3><p>Check the list, press one button, and your wall of stubs is up.</p></div>
              </li>
            </ol>
            <Browser shot={shots.importFound} />
          </div>
          <p className="lp-fine lp-import-fine"><FontAwesomeIcon icon={faLock} /> Your PDF is read on your own device. Only each event’s name, date and venue are looked up.</p>
        </section>

        <section className="lp-section lp-private">
          <span className="lp-private-icon"><FontAwesomeIcon icon={faEyeSlash} /></span>
          <div>
            <h2>Your diary, your rules</h2>
            <p>
              Set each show to everyone, friends or only you. There are no ads and no tracking tools, and we don’t sell your
              information. Want out? Delete your account yourself, any time.
            </p>
          </div>
        </section>

        <section className="lp-section lp-faq">
          <h2>Good questions</h2>
          <div>
            {QUESTIONS.map(({ q, a }) => (
              <details key={q}>
                <summary>{q}<FontAwesomeIcon icon={faPlus} /></summary>
                <p>{a}</p>
              </details>
            ))}
          </div>
        </section>

        <section className="lp-last">
          <img src={confetti} alt="" className="lp-last-photo" loading="lazy" />
          <div className="lp-last-text">
            <h2>What was the last show you saw?</h2>
            <p>Start with that one.</p>
            {start('Add your first show')}
          </div>
          <div className="lp-last-ticket" aria-hidden="true">
            <EventTile title="Your next show" location="Wherever the music is" coverImg={ticketPhoto} start={soon()} preview />
          </div>
        </section>
        <p className="lp-small">
          The people in these screenshots are made up. Artist names, photos and event details belong to their owners, and
          CrowdNote isn’t affiliated with or endorsed by them.
        </p>
      </main>
      <Footer />
    </div>
  );
}
