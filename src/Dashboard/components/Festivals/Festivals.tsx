import { useEffect, useState } from 'react';
import './css/Festivals.css';
import { api } from '../../../api';
import { Festival } from '.';
import { EventModal, FestivalDetails } from '../EventDetails';
import { EventTile, TileGrid, TileGridSkeleton } from '../EventTile';

export function Festivals() {
  const [festivals, setFestivals] = useState<Festival[] | null>(null);
  const [selectedCard, setSelectedCard] = useState<number | null>(null);
  const [isModalOpen, setIsModalOpen] = useState(false);

  useEffect(() => {
    api.get<Festival[]>('festivals/')
      .then((response) => setFestivals(response.data))
      .catch((error) => console.error(error));
  }, []);

  const handleCardClick = (id: number) => {
    setSelectedCard(id);
    setIsModalOpen(true);
  };

  const closeModal = () => {
    setIsModalOpen(false);
  };

  if (festivals === null) {
    return <TileGridSkeleton />;
  }

  const selected = festivals.find((f) => f.id === selectedCard);

  // Most recent / furthest ahead first
  const shown = [...festivals].sort((a, b) => b.start_date.localeCompare(a.start_date));

  return (
    <>
      <section>
        <div className="section-head">
          <h2>Festivals</h2>
          <span className="count">{shown.length}</span>
        </div>
        {shown.length === 0 ? (
          <div className="empty-state">
            <strong>No festivals yet</strong>
            Use Add event to add a festival.
          </div>
        ) : (
          <TileGrid>
            {shown.map((festival) => (
              <EventTile
                key={festival.id}
                title={festival.festival}
                location={festival.location}
                coverImg={festival.cover_img}
                start={festival.start_date}
                end={festival.end_date}
                selected={selectedCard === festival.id && isModalOpen}
                onClick={() => handleCardClick(festival.id)}
              />
            ))}
          </TileGrid>
        )}
      </section>
      {isModalOpen && selected && (
        <EventModal label={selected.festival} onClose={closeModal}>
          <FestivalDetails festival={selected} />
        </EventModal>
      )}
    </>
  );
}
