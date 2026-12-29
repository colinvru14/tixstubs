import { useState } from 'react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faArrowRight, faCalendarDays, faComments, faLocationDot } from '@fortawesome/free-solid-svg-icons';
import { Notice } from '../../../CrowdNote/Message';
import { Festival } from '../Festivals';
import { daysFromToday } from '../EventTile';
import { Fact, SheetHero, dateRange, dayCount, splitVenue } from './EventSheet';
import { api } from '../../../api';
import { FestivalSets } from './FestivalSets';
import { MediaSection } from './Media';
import { Comments, WentWith, useStub } from './StubPanels';
import { StubRef } from './stubRef';
import { SheetTab, SheetTabs } from './SheetTabs';
import { useEditEvent } from './editEvent';
import { useOpenFestivalPage } from '../FestivalPage/openFestivalPage';
import '../FestivalPage/css/FestivalPage.css';
import './css/EventDetails.css';

const TABS: SheetTab[] = [
  { id: 'top', label: 'Details' },
  { id: 'artists', label: 'Artists' },
  { id: 'friends', label: 'Friends' },
  { id: 'photos', label: 'Photos' },
  { id: 'comments', label: 'Comments' },
];

interface Props {
  festival: Festival;
  /** Called once the festival is deleted. */
  onDeleted?: () => void;
}

export function FestivalDetails({ festival, onDeleted }: Props) {
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [busy, setBusy] = useState(false);
  const [deleteFailed, setDeleteFailed] = useState(false);
  const [saw, setSaw] = useState(0);
  const edit = useEditEvent();
  const openPage = useOpenFestivalPage();
  const ref: StubRef = `festival/${festival.id}`;
  const { stub, reload: reloadStub, failed: stubFailed } = useStub(ref);
  const friends = stub?.members.filter((m) => !m.me) ?? [];
  const days = dayCount(festival.start_date, festival.end_date);
  const upcoming = (daysFromToday(festival.end_date || festival.start_date) ?? -1) >= 0;
  const [venue, city] = splitVenue(festival.location);
  const length = `${days} day${days === 1 ? '' : 's'}`;

  const remove = () => {
    setBusy(true);
    setDeleteFailed(false);
    api
      .delete('festival/', { params: { id: festival.id } })
      .then(() => onDeleted?.())
      .catch((error) => {
        console.error(error);
        setBusy(false);
        setDeleteFailed(true);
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
      <SheetTabs key={festival.id} tabs={stubFailed && !stub ? TABS.filter((t) => t.id !== 'comments') : TABS} />

      <div className="sheet-body">
        <div className="sheet-facts">
          <Fact icon={<FontAwesomeIcon icon={faCalendarDays} />} label="Dates" value={dateRange(festival.start_date, festival.end_date)} detail={length} />
          <Fact icon={<FontAwesomeIcon icon={faLocationDot} />} label="Where" value={venue} detail={city} />
        </div>
        {openPage && festival.page_id && (
          <button type="button" className="glass festival-page-link" onClick={() => openPage(festival.page_id!)}>
            <FontAwesomeIcon icon={faComments} />
            <span><strong>Festival page</strong><small>Forum, chat, {upcoming ? 'weather, tips and a packing list' : 'line-up and ratings'}</small></span>
            <FontAwesomeIcon icon={faArrowRight} />
          </button>
        )}
        <FestivalSets festival={festival} friends={friends} onCount={setSaw} onSaved={reloadStub} />

        <WentWith of={ref} stub={stub} failed={stubFailed} reload={reloadStub} upcoming={upcoming} />

        <MediaSection stub={ref} onShared={reloadStub} />

        <Comments of={ref} stub={stub} reload={reloadStub} />
      </div>

      <footer className={`sheet-actions${confirmingDelete ? ' confirming' : ''}`}>
        {confirmingDelete ? (
          <>
            {deleteFailed && <Notice className="sheet-delete-failed">That didn’t work, so your festival is still here. Please try again.</Notice>}
            <span className="sheet-confirm">Delete this festival?{saw > 0 && ` Your ${saw} concert stub${saw === 1 ? '' : 's'} from it will stay.`}{friends.length > 0 && ' Your friends keep theirs.'}</span>
            <button type="button" className="glass" onClick={() => { setConfirmingDelete(false); setDeleteFailed(false); }} disabled={busy}>Cancel</button>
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
