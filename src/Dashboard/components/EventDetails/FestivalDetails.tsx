import { useState } from 'react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faCalendarDays, faCamera, faLocationDot, faMusic } from '@fortawesome/free-solid-svg-icons';
import { Festival } from '../Festivals';
import { daysFromToday } from '../EventTile';
import { Fact, SheetEmpty, SheetHero, SheetSection, dateRange, dayCount, splitVenue } from './EventSheet';
import { api } from '../../../api';
import { useEditEvent } from './editEvent';
import './css/EventDetails.css';

interface Props {
  festival: Festival;
  /** Called once the festival is deleted. */
  onDeleted?: () => void;
}

export function FestivalDetails({ festival, onDeleted }: Props) {
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [busy, setBusy] = useState(false);
  const edit = useEditEvent();
  const days = dayCount(festival.start_date, festival.end_date);
  const upcoming = (daysFromToday(festival.end_date || festival.start_date) ?? -1) >= 0;
  const [venue, city] = splitVenue(festival.location);
  const length = `${days} day${days === 1 ? '' : 's'}`;

  const remove = () => {
    setBusy(true);
    api
      .delete('festival/', { params: { id: festival.id } })
      .then(() => onDeleted?.())
      .catch((error) => {
        console.error(error);
        setBusy(false);
        alert("Couldn't delete this festival. Please try again.");
      });
  };

  return (
    <div className="event-sheet">
      <SheetHero
        title={festival.festival}
        coverImg={festival.cover_img}
        date={festival.start_date}
        kicker={`${upcoming ? 'Upcoming festival' : 'Festival'} · ${length}`}
      />
      <div className="sheet-body">
        <div className="sheet-facts">
          <Fact icon={<FontAwesomeIcon icon={faCalendarDays} />} label="Dates" value={dateRange(festival.start_date, festival.end_date)} detail={length} />
          <Fact icon={<FontAwesomeIcon icon={faLocationDot} />} label="Where" value={venue} detail={city} />
        </div>
        <div className="sheet-pair">
          <SheetSection title="Sets you saw">
            <SheetEmpty icon={<FontAwesomeIcon icon={faMusic} />}>No sets added yet</SheetEmpty>
          </SheetSection>
          <SheetSection title="Photos">
            <SheetEmpty icon={<FontAwesomeIcon icon={faCamera} />}>No photos yet</SheetEmpty>
          </SheetSection>
        </div>
      </div>

      <footer className={`sheet-actions${confirmingDelete ? ' confirming' : ''}`}>
        {confirmingDelete ? (
          <>
            <span className="sheet-confirm">Delete this festival?</span>
            <button type="button" className="glass" onClick={() => setConfirmingDelete(false)} disabled={busy}>Cancel</button>
            <button type="button" className="glass glass-danger" onClick={remove} disabled={busy}>
              {busy ? 'Deleting…' : 'Delete'}
            </button>
          </>
        ) : (
          <>
            <button type="button" className="glass glass-danger sheet-delete" onClick={() => setConfirmingDelete(true)}>Delete</button>
            {edit && (
              <button type="button" className="glass glass-primary" onClick={() => edit({ kind: 'festival', festival })}>Edit</button>
            )}
          </>
        )}
      </footer>
    </div>
  );
}
