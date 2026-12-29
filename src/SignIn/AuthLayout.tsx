import { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faArrowRight, faStar, faTicket, faUserGroup } from '@fortawesome/free-solid-svg-icons';
import { EventTile } from '../Dashboard/components/EventTile';
import logo from '../images/logo_transparent.png';
import stage from '../images/auth-stage.jpg';
import confetti from '../images/auth-confetti.jpg';
import ticketPhoto from '../images/auth-ticket.jpg';
import './css/Auth.css';

interface Props {
  page: 'login' | 'signup';
  title: string;
  subtitle: ReactNode;
  children: ReactNode;
}

const RIBBON = ['Every show you’ve been to', 'Rate it', 'Share it with who was there', 'Find your next one'];

/** In two weeks, so the sample ticket's chip reads "In 2 weeks". */
function soon() {
  const d = new Date(Date.now() + 14 * 86400000);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/**
 * Login and signup: the form in a card on the left, with a little card under it pointing to the other
 * page, and on the right a concert photo with ribbons of text across it and a ticket stub floating over it.
 */
export function AuthLayout({ page, title, subtitle, children }: Props) {
  const other = page === 'login'
    ? { to: '/signup', title: 'New to CrowdNote?', text: 'Make an account and start your concert diary', label: 'Create an account' }
    : { to: '/login', title: 'Been here before?', text: 'Log in to your shows, ratings and friends', label: 'Log in' };

  return (
    <div className="auth">
      <main className="auth-main">
        <section className="auth-card">
          <div className="auth-brand">
            <img src={logo} alt="" />
            <span>CrowdNote</span>
          </div>
          <h1 className="auth-title">{title}</h1>
          <p className="auth-subtitle">{subtitle}</p>
          {children}
        </section>

        <Link to={other.to} className="auth-other" aria-label={other.label}>
          <span className="auth-other-icons" aria-hidden="true">
            <span><FontAwesomeIcon icon={faTicket} /></span>
            <span><FontAwesomeIcon icon={faStar} /></span>
            <span><FontAwesomeIcon icon={faUserGroup} /></span>
          </span>
          <span className="auth-other-text">
            <strong>{other.title}</strong>
            <span>{other.text}</span>
          </span>
          <span className="auth-other-go glass" aria-hidden="true"><FontAwesomeIcon icon={faArrowRight} /></span>
        </Link>
      </main>

      <aside className="auth-visual" aria-hidden="true">
        <img className="auth-photo" src={page === 'login' ? stage : confetti} alt="" />
        <div className="auth-visual-shade" />
        {[0, 1, 2].map((i) => (
          <div key={i} className={`auth-ribbon auth-ribbon-${i}`}>
            <div className="auth-ribbon-track">
              {[0, 1].map((copy) => (
                <span key={copy}>
                  {RIBBON.map((words) => <span key={words}>{words}<i>✦</i></span>)}
                </span>
              ))}
            </div>
          </div>
        ))}
        <div className="auth-ticket">
          <EventTile title="Your next show" location="Wherever the music is" coverImg={ticketPhoto} start={soon()} rating={5} preview />
        </div>
        <div className="auth-visual-card">
          <div className="auth-visual-points">
            <span className="auth-point"><FontAwesomeIcon icon={faTicket} /> Your concert diary</span>
            <span className="auth-point"><FontAwesomeIcon icon={faUserGroup} /> With your friends</span>
          </div>
          <p>Every show, every rating and every setlist, in one place.</p>
        </div>
      </aside>
    </div>
  );
}
