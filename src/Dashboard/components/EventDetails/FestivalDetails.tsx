import { useEffect, useState } from "react";
import axios from "axios";
import './css/EventDetails.css'
import { Festival } from "../Festivals";

interface Props {
  eventId: number;
}

export function FestivalDetails({ eventId }: Props) {
  const [festival, setFestival] = useState<Festival>();

  useEffect(() => {
    getFestivals();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const getFestivals = () => {
    const url = `http://localhost:8888/api/festival/?id=${eventId}`;
    axios
      .get(url)
      .then((response) => {
        console.log(response.data);
        setFestival(response.data);
      })
      .catch((error) => {
        console.log(error);
      });
  };

  return (
    <div className="event-details">
      <div className="header">
        <div className="image-container">
          <img
            src={festival?.cover_img}
            alt="cover"
            className="cover-image"
          />
        </div>
      </div>
      <h1>{festival?.festival}</h1>
      <h2>{festival?.start_date} - {festival?.end_date}</h2>
      <h2>{festival?.location}</h2>
    </div>
  );
}
