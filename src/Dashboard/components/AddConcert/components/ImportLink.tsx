import { useState } from "react";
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
        messages.push('Found it on Ticketmaster. Check the details below, then press Add.');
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
    <div className="import-link">
      <label htmlFor="ticketmaster-link">Import from a Ticketmaster link:</label>
      <div className="import-link-row">
        <input
          type="url"
          id="ticketmaster-link"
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
      {note && <p className={`import-link-note ${note.kind}`} role="status">{note.message}</p>}
      <button type="button" className="import-link-history" onClick={onImportHistory}>
        Lots of past shows? Import your Ticketmaster or StubHub history
      </button>
      <p className="import-link-or">or fill it in yourself</p>
    </div>
  );
}
