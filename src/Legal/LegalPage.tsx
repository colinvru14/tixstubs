import { useEffect } from "react";
import { Link, useNavigate } from "react-router-dom";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faArrowLeft } from "@fortawesome/free-solid-svg-icons";
import { Footer } from "../CrowdNote";
import { useAuth } from "../auth";
import logo from '../images/logo_transparent.png';
import { LEGAL } from "./details";
import { PRIVACY } from "./privacy";
import { TERMS } from "./terms";
import './css/Legal.css';

const DOCS = { terms: TERMS, privacy: PRIVACY };

/** The Terms or the Privacy Policy, readable logged in or out. */
export function LegalPage({ doc }: { doc: keyof typeof DOCS }) {
  const { auth } = useAuth();
  const navigate = useNavigate();
  const page = DOCS[doc];
  const other = doc === 'terms'
    ? { to: '/privacy', label: 'Privacy Policy' }
    : { to: '/terms', label: 'Terms and Conditions' };

  useEffect(() => {
    document.title = `${page.title} · CrowdNote`;
    if (!window.location.hash) window.scrollTo(0, 0);
    return () => { document.title = 'CrowdNote'; };
  }, [page.title]);

  // back to wherever they came from in the app; straight from a link, to the start
  const back = () => ((window.history.state?.idx ?? 0) > 0 ? navigate(-1) : navigate('/'));

  return (
    <div className="legal-shell">
      <header className="legal-top">
        <Link className="footer-logo" to="/" aria-label="CrowdNote home">
          <img src={logo} alt="" />
          <span>CrowdNote</span>
        </Link>
        <button className="legal-back glass" onClick={back}>
          <FontAwesomeIcon icon={faArrowLeft} /> Back
        </button>
      </header>

      <main className="legal">
        <p className="legal-eyebrow">Legal</p>
        <h1 className="legal-title">{page.title}</h1>
        <p className="legal-updated">Last updated {LEGAL.updated}</p>
        <div className="legal-intro">{page.intro}</div>

        <aside className="legal-summary" aria-label="In short">
          <h2>In short</h2>
          <ul>
            {page.summary.map((line, i) => <li key={i}>{line}</li>)}
          </ul>
        </aside>

        <nav className="legal-toc" aria-label="On this page">
          <h2>On this page</h2>
          <ol>
            {page.sections.map((s) => <li key={s.id}><a href={`#${s.id}`}>{s.title}</a></li>)}
          </ol>
        </nav>

        {page.sections.map((s, i) => (
          <section className="legal-section" id={s.id} key={s.id} aria-labelledby={`${s.id}-title`}>
            <h2 id={`${s.id}-title`}><span className="legal-num">{i + 1}</span>{s.title}</h2>
            {s.body}
          </section>
        ))}

        <p className="legal-see-also">
          See also the <Link to={other.to}>{other.label}</Link>.
        </p>
      </main>

      <Footer username={auth.status === 'in' ? auth.user.username : undefined} />
    </div>
  );
}
