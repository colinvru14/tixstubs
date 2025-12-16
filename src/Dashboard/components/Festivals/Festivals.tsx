import { useEffect, useState } from 'react';
import './css/Festivals.css';
import axios from 'axios';
import { Festival } from '.';
import { FestivalDetails } from '../EventDetails';

export function Festivals() {
  const [festivals, setFestivals] = useState<Festival[]>([]);
  const [selectedCard, setSelectedCard] = useState<number | null>(null);
  const [isModalOpen, setIsModalOpen] = useState(false);

  useEffect(() => {
    getFestivals();
  }, []);

  const getFestivals = () => {
    axios.get('http://localhost:8888/api/festivals/')
      .then((response) => {
        console.log(response.data);
        setFestivals(response.data);
      })
      .catch((error) => {
        console.log(error);
      });
  };

  const handleCardClick = (id: number) => {
    setSelectedCard(id);
    setIsModalOpen(true);
  };

  const closeModal = () => {
    setIsModalOpen(false);
  };

  const renderCards = () => {
    return festivals.map((festival) => {
      const startDateTime = new Date(festival.start_date);
      const formattedStartDate = startDateTime.toLocaleDateString('en-US', {
        month: 'long',
        day: 'numeric',
        year: 'numeric',
        timeZone: 'UTC'
      });

      const endDateTime = new Date(festival.end_date);
      const formattedEndDate = endDateTime.toLocaleDateString('en-US', {
        month: 'long',
        day: 'numeric',
        year: 'numeric',
        timeZone: 'UTC'
      });
  
      return (
        <div onClick={() => handleCardClick(festival.id)} className="card" style={{ backgroundImage: `url(${festival.cover_img})` }} key={festival.id}>
          <h1>{festival.festival}</h1>
          <h4>
            <time>{formattedStartDate} - {formattedEndDate}</time>
          </h4>
          <h4>{festival.location}</h4>
        </div>
      );
    });
  };
  

  return (
    <>
      <section>
        <h1 id="greeting">Welcome back, Colin</h1>
        {renderCards()}
      </section>
      {isModalOpen && (
        <div className="modal">
          <div className="modal-content">
            <span className="modal-close" onClick={closeModal}>
              &times;
            </span>
            <FestivalDetails eventId={selectedCard ?? 0} />
          </div>
        </div>
      )}
    </>
  );
}
