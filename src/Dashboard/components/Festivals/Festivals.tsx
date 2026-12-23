import { useState } from 'react';
import './css/Festivals.css';
import { Festival } from '.';
import { EventModal, FestivalDetails } from '../EventDetails';
import { EventTile, TileGrid, TileGridSkeleton, invalidateList, useEventList } from '../EventTile';

/** openId: open this festival's pop-up straight away (coming back from editing it). */
export function Festivals({ openId = null }: { openId?: number | null }) {
  const { items: festivals, setItems: setFestivals, error } = useEventList<Festival>('festivals/', (f) => f.cover_img);
  const [selectedCard, setSelectedCard] = useState<number | null>(openId);
  const [isModalOpen, setIsModalOpen] = useState(openId !== null);

  const handleCardClick = (id: number) => {
    setSelectedCard(id);
    setIsModalOpen(true);
  };

  const closeModal = () => {
    setIsModalOpen(false);
  };

  const removeFestival = (id: number) => {
    setIsModalOpen(false);
    setFestivals((list) => list.filter((f) => f.id !== id));
    invalidateList('festivals/');
  };

  if (error) {
    return <div className="empty-state"><strong>Couldn't load your festivals</strong>Check your connection and refresh the page.</div>;
  }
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
                friends={festival.friends}
                selected={selectedCard === festival.id && isModalOpen}
                onClick={() => handleCardClick(festival.id)}
              />
            ))}
          </TileGrid>
        )}
      </section>
      {isModalOpen && selected && (
        <EventModal label={selected.festival} onClose={closeModal}>
          <FestivalDetails key={selected.id} festival={selected} onDeleted={() => removeFestival(selected.id)} />
        </EventModal>
      )}
    </>
  );
}
