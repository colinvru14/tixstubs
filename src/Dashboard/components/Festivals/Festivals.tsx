import { useEffect, useState } from 'react';
import './css/Festivals.css';
import { api } from '../../../api';
import { Festival } from '.';
import { FestivalDetails } from '../EventDetails';
import { EventTile, TileGrid } from '../EventTile';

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
    return null; // still loading
  }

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
      {isModalOpen && (
        <div className="modal" onClick={closeModal}>
          <div className="modal-content" onClick={(e) => e.stopPropagation()}>
            <button type="button" className="modal-close glass" onClick={closeModal} aria-label="Close">
              &times;
            </button>
            <FestivalDetails eventId={selectedCard ?? 0} />
          </div>
        </div>
      )}
    </>
  );
}
