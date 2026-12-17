import { useEffect, useState } from 'react';
import './css/Home.css';
import { api } from '../../../api';
import { Concert } from '.';
import { ConcertDetails, EventModal } from '../EventDetails';
import { EventTile, TileGrid, TileGridSkeleton, daysFromToday } from '../EventTile';

interface Props {
  upcoming: boolean;
}

export function Home({ upcoming }: Props) {
  const [concerts, setConcerts] = useState<Concert[] | null>(null);
  const [selectedCard, setSelectedCard] = useState<number | null>(null);
  const [isModalOpen, setIsModalOpen] = useState(false);

  useEffect(() => {
    api.get<Concert[]>('concerts/')
      .then((response) => setConcerts(response.data))
      .catch((error) => console.error(error));
  }, []);

  const handleCardClick = (id: number) => {
    setSelectedCard(id);
    setIsModalOpen(true);
  };

  // e.g. a new rating: the tile behind the pop-up updates straight away
  const updateConcert = (changed: Concert) =>
    setConcerts((list) => (list ?? []).map((c) => (c.id === changed.id ? changed : c)));

  const closeModal = () => {
    setIsModalOpen(false);
  };

  // Upcoming: today onwards, soonest first. Past: most recent first.
  const shown = (concerts ?? [])
    .filter((c) => {
      const days = daysFromToday(c.date) ?? -1;
      return upcoming ? days >= 0 : days < 0;
    })
    .sort((a, b) => (upcoming ? a.date.localeCompare(b.date) : b.date.localeCompare(a.date)));

  const selected = concerts?.find((c) => c.id === selectedCard);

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
                rating={concert.rating}
                selected={selectedCard === concert.id && isModalOpen}
                onClick={() => handleCardClick(concert.id)}
              />
            ))}
          </TileGrid>
        )}
      </section>
      {isModalOpen && selected && (
        <EventModal label={selected.artist} onClose={closeModal}>
          <ConcertDetails concert={selected} onChange={updateConcert} />
        </EventModal>
      )}
    </>
  );
}
