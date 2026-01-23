import { useState } from "react";
import './css/AddConcert.css';
import { EventType, ConcertForm, FestivalForm } from "./components";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faMusic, faCalendarDays } from "@fortawesome/free-solid-svg-icons";

export function AddConcert() {
  const [isHidden, setIsHidden] = useState<boolean>(false);
  const [formType, setFormType] = useState<EventType>(EventType.Concert);
  
  const handleVisibility = (type: EventType) => {
    setIsHidden(!isHidden);
    setFormType(type);
  }

  return (
    <>
      {!isHidden && (
        <div className="add-concert-container">
          <h1 className="page-title">Create New Event</h1>
          <p className="page-subtitle">Choose the type of event you'd like to add</p>
          <div className="event-type-cards">
            <div className="event-card concert-card" onClick={() => handleVisibility(EventType.Concert)}>
              <div className="card-icon">
                <FontAwesomeIcon icon={faMusic} size="3x" />
              </div>
              <h2>Add A Concert</h2>
              <p>Add a concert you attended</p>
            </div>
            <div className="event-card festival-card" onClick={() => handleVisibility(EventType.Festival)}>
              <div className="card-icon">
                <FontAwesomeIcon icon={faCalendarDays} size="3x" />
              </div>
              <h2>Add A Festival</h2>
              <p>Add a festival and pick the acts you saw</p>
            </div>
          </div>
        </div>
      )}

      {isHidden && (formType === EventType.Concert ? <ConcertForm /> : <FestivalForm />)}
    </>
  );
}