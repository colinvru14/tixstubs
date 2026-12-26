import { useState } from 'react';
import './css/Home.css';
import { Concert } from '.';
import { ConcertDetails, EventModal } from '../EventDetails';
import { EventTile, TileGrid, TileGridSkeleton, daysFromToday, invalidateList, useEventList } from '../EventTile';

interface Props {
  upcoming: boolean;
  /** Open this concert's pop-up straight away (coming back from editing it). */
  openId?: number | null;
}

export function Home({ upcoming, openId = null }: Props) {
  const { items: concerts, setItems: setConcerts, error } = useEventList<Concert>('concerts/', (c) => c.cover_img);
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
    return <div className="empty-state"><strong>Couldn't load your shows</strong>Check your connection and refresh the page.</div>;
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
          <div className="empty-state">
            <strong>{upcoming ? 'No upcoming shows yet' : 'No shows yet'}</strong>
            {upcoming
              ? 'Got tickets? Use Add event to add the concert.'
              : 'Use Add event to add a concert you\u2019ve been to.'}
          </div>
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
      {isModalOpen && selected && (
        <EventModal label={selected.artist} onClose={closeModal}>
          <ConcertDetails concert={selected} onChange={updateConcert} onDeleted={() => removeConcert(selected.id)} onLeave={closeModal} />
        </EventModal>
      )}
    </>
  );
}
