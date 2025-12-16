import { useState } from "react";
import './css/AddConcert.css';
import headerImg from '../../../images/card-header.jpg';
import headerImg1 from '../../../images/card-header1.jpg';
import { EventType, ConcertForm, FestivalForm } from "./components";

export function AddConcert() {
  const [isHidden, setIsHidden] = useState<boolean>(false);
  const [formType, setFormType] = useState<EventType>(EventType.Concert);
  
  const handleVisibility = (type: EventType) => {
    setIsHidden(!isHidden);
    setFormType(type);
  }

  return (
    <>
      {!isHidden && <div className="container">
        <div className="concert" style={{ backgroundImage: `url(${headerImg1})`}} onClick={() => handleVisibility(EventType.Concert)}>
          <h1>Add A Concert</h1>
        </div>
        <div className="festival" style={{ backgroundImage: `url(${headerImg})`}} onClick={() => handleVisibility(EventType.Festival)}>
          <h1>Add A Festival</h1>
        </div>
      </div>}

      {isHidden && (formType === EventType.Concert ? <ConcertForm /> : <FestivalForm />)}
    </>
  );
}