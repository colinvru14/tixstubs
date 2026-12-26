import { useCallback, useRef, useState } from "react";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faCalendarDays, faChevronDown, faMusic, faPlus, faTicket } from "@fortawesome/free-solid-svg-icons";
import { useSetlistFmImport } from "../../../auth";
import { useDismiss } from "../../../CrowdNote";
import { EventType } from "../AddConcert/components";

/** The "Add event" pill in the page header; opens a menu to pick concert, festival or importing past shows. */
export function AddEventButton({ onSelect }: { onSelect: (type: EventType) => void }) {
  const [open, setOpen] = useState(false);
  const setlistFm = useSetlistFmImport();
  const ref = useRef<HTMLDivElement>(null);
  const close = useCallback(() => setOpen(false), []);
  useDismiss(ref, open, close);

  const choose = (type: EventType) => {
    setOpen(false);
    onSelect(type);
  };

  return (
    <div className="add-event-button" ref={ref}>
      <button className="cta glass glass-primary" onClick={() => setOpen(!open)} aria-haspopup="menu" aria-expanded={open}>
        <FontAwesomeIcon icon={faPlus} />
        <span>Add event</span>
        <FontAwesomeIcon icon={faChevronDown} className={`cta-chevron${open ? " open" : ""}`} />
      </button>
      {open && (
        <div className="menu add-menu" role="menu">
          <button className="menu-item rich" role="menuitem" onClick={() => choose(EventType.Concert)}>
            <span className="menu-icon"><FontAwesomeIcon icon={faMusic} /></span>
            <span>
              Concert
              <small>A show you went to or have tickets for</small>
            </span>
          </button>
          <button className="menu-item rich" role="menuitem" onClick={() => choose(EventType.Festival)}>
            <span className="menu-icon"><FontAwesomeIcon icon={faCalendarDays} /></span>
            <span>
              Festival
              <small>A multi-day festival</small>
            </span>
          </button>
          <button className="menu-item rich" role="menuitem" onClick={() => choose(EventType.Import)}>
            <span className="menu-icon"><FontAwesomeIcon icon={faTicket} /></span>
            <span>
              Import past shows
              <small>From {setlistFm && "setlist.fm, "}Ticketmaster or StubHub</small>
            </span>
          </button>
        </div>
      )}
    </div>
  );
}
