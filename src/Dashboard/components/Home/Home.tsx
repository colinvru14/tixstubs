import { useEffect, useState } from 'react';
import './css/Home.css';
import axios from 'axios';
import { Concert } from '.';
import { ConcertDetails } from '../EventDetails';

interface Props {
  upcoming: boolean;
}

export function Home(props: Props) {
  const [concerts, setConcerts] = useState<Concert[]>([]);
  const [selectedCard, setSelectedCard] = useState<number | null>(null);
  const [isModalOpen, setIsModalOpen] = useState(false);

  useEffect(() => {
    getConcerts();
  }, []);

  const getConcerts = () => {
    axios.get('http://localhost:8888/api/concerts/')
      .then((response) => {
        console.log(response.data);
        setConcerts(response.data);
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
    const today = new Date();

    return concerts.map((concert) => {
      const dateTime = new Date(concert.date);
      const formattedDate = dateTime.toLocaleDateString('en-US', {
        month: 'long',
        day: 'numeric',
        year: 'numeric',
        timeZone: 'UTC'
      });

      const isUpcoming = props.upcoming ? dateTime >= today : dateTime < today;

      return isUpcoming ? (
        <div
          className={`card ${selectedCard === concert.id ? 'selected' : ''}`}
          style={{ backgroundImage: `url(${concert.cover_img})` }}
          key={concert.id}
          onClick={() => handleCardClick(concert.id)}
        >
          <div className='card-content'>
            <h1>{concert.artist}</h1>
            <h4>
              <time dateTime={concert.date}>{formattedDate}</time>
            </h4>
            <h4>{concert.location}</h4>
          </div>
        </div>
      ) : null;
    });
  };

  return (
    <>
      <section>
        <h1 id="greeting">Welcome back, Colin</h1>
        {renderCards()}
      </section>
      {isModalOpen && (
        <div className="modal" onClick={closeModal}>
          <div className="modal-content" onClick={(e) => e.stopPropagation()}>
            <span className="modal-close" onClick={closeModal}>
              &times;
            </span>
            <ConcertDetails eventId={selectedCard ?? 0} />
          </div>
        </div>
      )}
    </>
  );
}
