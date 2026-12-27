import { useState } from "react";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faArrowRight, faTicket } from "@fortawesome/free-solid-svg-icons";
import { Notice } from '../../../../CrowdNote/Message';
import { useSetlistFmImport } from '../../../../auth';
import { api } from "../../../../api";
import './css/ImportLink.css';

export interface ImportedConcert {
  artist: string;
  date: string;
  location: string;
  cover_img: string;
}

interface ImportResult {
  match: 'event' | 'link';
  concert: ImportedConcert;
  duplicate: boolean;
}

/**
 * "Paste a Ticketmaster link" box at the top of the Add Concert form. The API looks the event up and
 * the form is filled in; nothing is saved until the person presses Add.
 */
export function ImportLink({ onImport, onImportHistory }: { onImport: (concert: ImportedConcert) => void; onImportHistory: () => void }) {
  const [text, setText] = useState('');
  const setlistFm = useSetlistFmImport();
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ kind: 'ok' | 'check' | 'error'; message: string } | null>(null);

  const importLink = async () => {
    if (!text.trim() || busy) return;
    setBusy(true);
    setNote(null);
    try {
      const { data } = await api.post<ImportResult>('import-link/', { text });
      onImport(data.concert);
      const messages = [];
      if (data.match === 'event') {
        messages.push('Found it on Ticketmaster. Check the details below, then press Add concert.');
      } else {
        messages.push("Ticketmaster doesn't list this show anymore (it removes past events), so we filled in what the link says. Check the details below.");
      }
      if (data.duplicate) messages.push("You've already added this concert.");
      setNote({ kind: data.match === 'event' && !data.duplicate ? 'ok' : 'check', message: messages.join(' ') });
    } catch (error: any) {
      setNote({ kind: 'error', message: error.response?.data?.message ?? "Couldn't look up that link. Please try again." });
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="import-link">
      <div className="import-link-head">
        <span className="import-link-icon" aria-hidden="true">
          <FontAwesomeIcon icon={faTicket} />
        </span>
        <div>
          <h2>Got a Ticketmaster link?</h2>
          <p>Paste it here and we'll fill in the show for you.</p>
        </div>
      </div>
      <div className="import-link-row">
        <input
          type="url"
          className="glass-input"
          aria-label="Ticketmaster event link"
          placeholder="https://www.ticketmaster.com/…/event/…"
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault(); // don't submit the concert form
              importLink();
            }
          }}
        />
        <button type="button" className="glass" onClick={importLink} disabled={busy || !text.trim()}>
          {busy ? 'Looking up…' : 'Import'}
        </button>
      </div>
      {note && <Notice tone={note.kind} className="import-link-note">{note.message}</Notice>}
      <button type="button" className="import-link-history" onClick={onImportHistory}>
        Lots of past shows? Import them from {setlistFm && 'setlist.fm, '}Ticketmaster or StubHub
        <FontAwesomeIcon icon={faArrowRight} />
      </button>
    </section>
  );
}
