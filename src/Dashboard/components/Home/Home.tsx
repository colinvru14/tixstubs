import { useState } from 'react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faCircleExclamation, faMagnifyingGlass, faPlus, faRotateRight, faTicket } from '@fortawesome/free-solid-svg-icons';
import './css/Home.css';
import { EmptyState } from '../../../CrowdNote/Message';
import { useUser } from '../../../auth';
import { Concert } from '.';
import { ConcertDetails, EventModal } from '../EventDetails';
import { Festival } from '../Festivals';
import { FirstSteps } from './FirstSteps';
import { useShowFilter } from './useShowFilter';
import { FestivalStack, stackFestivals } from './FestivalStack';
import { TrackedShows } from '../FestivalPage/TrackedShows';
import { EventTile, TileGrid, TileGridSkeleton, daysFromToday, invalidateList, useEventList } from '../EventTile';

interface Props {
  upcoming: boolean;
  /** Open this concert's pop-up straight away (coming back from editing it). */
  openId?: number | null;
  /** Opens the form to add a concert. */
  onAdd: () => void;
  onImport: () => void;
  onFriends: () => void;
  /** Friends, and people they've asked or invited. Null: not known yet. */
  people: number | null;
}

export function Home({ upcoming, openId = null, onAdd, onImport, onFriends, people }: Props) {
  const { items: concerts, setItems: setConcerts, error, reload } = useEventList<Concert>('concerts/', (c) => c.cover_img);
  const { items: festivals, error: noFestivals } = useEventList<Festival>('festivals/', (f) => f.cover_img); // for the stacks' photos
  const user = useUser();
  const [selectedCard, setSelectedCard] = useState<number | null>(openId);
  const [isModalOpen, setIsModalOpen] = useState(openId !== null);

  /** The festival whose stubs are out; undefined: nobody has chosen, so the one with openId in it. */
  const [opened, setOpened] = useState<number | null>();

  const handleCardClick = (id: number) => {
    setSelectedCard(id);
    setIsModalOpen(true);
  };

  // e.g. a new rating: the tile behind the pop-up updates straight away
  const updateConcert = (changed: Concert) =>
    setConcerts((list) => list.map((c) => (c.id === changed.id ? changed : c)));

  const closeModal = () => {
    setIsModalOpen(false);
  };

  const removeConcert = (id: number) => {
    setIsModalOpen(false);
    setConcerts((list) => list.filter((c) => c.id !== id));
    invalidateList('concerts/');
  };

  // Upcoming: today onwards, soonest first. Past: most recent first.
  const shown = (concerts ?? [])
    .filter((c) => {
      const days = daysFromToday(c.date) ?? -1;
      return upcoming ? days >= 0 : days < 0;
    })
    .sort((a, b) => (upcoming ? a.date.localeCompare(b.date) : b.date.localeCompare(a.date)));

  const filter = useShowFilter(shown);

  const selected = concerts?.find((c) => c.id === selectedCard);

  if (error) {
    return (
      <EmptyState icon={faCircleExclamation} title="Couldn’t load your shows" role="alert">
        Check your connection and try again.
        <button type="button" className="glass empty-action" onClick={reload}><FontAwesomeIcon icon={faRotateRight} /> Try again</button>
      </EmptyState>
    );
  }
  const list = filter.searching ? filter.found : stackFestivals(filter.found); // searching for an artist finds their show, not the festival's stack
  const stacked = list.some((item) => 'concerts' in item);
  const starting = !upcoming && concerts !== null && concerts.length === 0 && user.start_done === false && people !== null; // the first steps say it
  const openStack = opened === undefined ? concerts?.find((c) => c.id === openId)?.festival_id ?? null : opened;

  if (concerts === null || (stacked && festivals === null && !noFestivals)) {
    return <TileGridSkeleton />;
  }

  return (
    <>
      {!upcoming && <FirstSteps concerts={concerts} people={people} onAdd={onAdd} onImport={onImport} onFriends={onFriends} onRate={handleCardClick} />}
      <section hidden={starting}>
        <div className={`section-head${filter.bar ? ' with-filter' : ''}`}>
          <h2>{upcoming ? 'Upcoming shows' : 'Past shows'}</h2>
          <span className="count">{filter.filtering ? `${filter.found.length} of ${shown.length}` : shown.length}</span>
          {filter.bar}
        </div>
        {shown.length === 0 ? (
          <EmptyState icon={faTicket} title={upcoming ? 'No upcoming shows yet' : 'No shows yet'}>
            {upcoming ? 'Got tickets to something? Add it, and we’ll count down the days.' : 'Every concert you add gets its own ticket stub here.'}
            <button type="button" className="glass glass-primary empty-action" onClick={onAdd}><FontAwesomeIcon icon={faPlus} /> Add a concert</button>
          </EmptyState>
        ) : filter.found.length === 0 ? (
          <EmptyState icon={faMagnifyingGlass} title="None of your shows match" role="status">
            Try another artist, venue, city or year.
            <button type="button" className="glass empty-action" onClick={filter.clear}>Show them all</button>
          </EmptyState>
        ) : (
          <TileGrid className={stacked ? 'with-stacks' : undefined}>
            {list.map((concert) => 'concerts' in concert ? (
              <FestivalStack
                key={`festival-${concert.festivalId}`}
                stack={concert}
                festival={festivals?.find((f) => f.id === concert.festivalId)}
                open={openStack === concert.festivalId}
                onToggle={() => setOpened(openStack === concert.festivalId ? null : concert.festivalId)}
                selectedId={isModalOpen ? selectedCard : null}
                onPick={handleCardClick}
              />
            ) : (
              <EventTile
                key={concert.id}
                title={concert.artist}
                sharedWith={concert.shared_with}
                location={concert.location}
                coverImg={concert.cover_img}
                start={concert.date}
                festival={concert.festival}
                rating={concert.rating}
                visibility={concert.visibility}
                friends={concert.friends}
                selected={selectedCard === concert.id && isModalOpen}
                onClick={() => handleCardClick(concert.id)}
              />
            ))}
          </TileGrid>
        )}
      </section>
      {upcoming && <TrackedShows />}
      {isModalOpen && selected && (
        <EventModal label={selected.artist} onClose={closeModal}>
          <ConcertDetails concert={selected} onChange={updateConcert} onDeleted={() => removeConcert(selected.id)} onLeave={closeModal} />
        </EventModal>
      )}
    </>
  );
}
