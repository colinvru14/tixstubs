import { useState } from 'react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faCircleExclamation, faPlus, faRotateRight, faTicket } from '@fortawesome/free-solid-svg-icons';
import './css/Home.css';
import { EmptyState } from '../../../CrowdNote/Message';
import { Concert } from '.';
import { ConcertDetails, EventModal } from '../EventDetails';
import { TrackedShows } from '../FestivalPage/TrackedShows';
import { EventTile, TileGrid, TileGridSkeleton, daysFromToday, invalidateList, useEventList } from '../EventTile';

interface Props {
  upcoming: boolean;
  /** Open this concert's pop-up straight away (coming back from editing it). */
  openId?: number | null;
  /** Opens the form to add a concert. */
  onAdd: () => void;
}

export function Home({ upcoming, openId = null, onAdd }: Props) {
  const { items: concerts, setItems: setConcerts, error, reload } = useEventList<Concert>('concerts/', (c) => c.cover_img);
  const [selectedCard, setSelectedCard] = useState<number | null>(openId);
  const [isModalOpen, setIsModalOpen] = useState(openId !== null);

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

  const selected = concerts?.find((c) => c.id === selectedCard);

  if (error) {
    return (
      <EmptyState icon={faCircleExclamation} title="Couldn’t load your shows" role="alert">
        Check your connection and try again.
        <button type="button" className="glass empty-action" onClick={reload}><FontAwesomeIcon icon={faRotateRight} /> Try again</button>
      </EmptyState>
    );
  }
  if (concerts === null) {
    return <TileGridSkeleton />;
  }

  return (
    <>
      <section>
        <div className="section-head">
          <h2>{upcoming ? 'Upcoming shows' : 'Past shows'}</h2>
          <span className="count">{shown.length}</span>
        </div>
        {shown.length === 0 ? (
          <EmptyState icon={faTicket} title={upcoming ? 'No upcoming shows yet' : 'No shows yet'}>
            {upcoming ? 'Got tickets to something? Add it, and we’ll count down the days.' : 'Every concert you add gets its own ticket stub here.'}
            <button type="button" className="glass glass-primary empty-action" onClick={onAdd}><FontAwesomeIcon icon={faPlus} /> Add a concert</button>
          </EmptyState>
        ) : (
          <TileGrid>
            {shown.map((concert) => (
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
