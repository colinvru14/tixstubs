import { useState } from 'react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faCampground, faCircleExclamation, faPlus, faRotateRight } from '@fortawesome/free-solid-svg-icons';
import './css/Festivals.css';
import { EmptyState } from '../../../CrowdNote/Message';
import { Festival } from '.';
import { EventModal, FestivalDetails } from '../EventDetails';
import { EventTile, TileGrid, TileGridSkeleton, invalidateList, useEventList } from '../EventTile';

/** openId: open this festival's pop-up straight away (coming back from editing it). onAdd: opens the form to add one. */
export function Festivals({ openId = null, onAdd }: { openId?: number | null; onAdd: () => void }) {
  const { items: festivals, setItems: setFestivals, error, reload } = useEventList<Festival>('festivals/', (f) => f.cover_img);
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
    return (
      <EmptyState icon={faCircleExclamation} title="Couldn’t load your festivals" role="alert">
        Check your connection and try again.
        <button type="button" className="glass empty-action" onClick={reload}><FontAwesomeIcon icon={faRotateRight} /> Try again</button>
      </EmptyState>
    );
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
          <EmptyState icon={faCampground} title="No festivals yet">
            Add one, then pick the artists you saw there.
            <button type="button" className="glass glass-primary empty-action" onClick={onAdd}><FontAwesomeIcon icon={faPlus} /> Add a festival</button>
          </EmptyState>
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
