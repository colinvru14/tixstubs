import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faArrowLeft } from "@fortawesome/free-solid-svg-icons";
import './css/AddConcert.css';
import { EventType, ConcertForm, FestivalForm } from "./components";
import { ImportOrders } from "./components/ImportOrders";

interface Props {
  type: EventType;
  onCancel: () => void;
}

/** The add-a-concert / add-a-festival / import screen, opened from the Add event button. */
export function AddConcert({ type, onCancel }: Props) {
  return (
    <div className="add-event">
      <button className="back-link glass" onClick={onCancel}>
        <FontAwesomeIcon icon={faArrowLeft} /> Back
      </button>
      {type === EventType.Concert && <ConcertForm />}
      {type === EventType.Festival && <FestivalForm />}
      {type === EventType.Import && <ImportOrders />}
    </div>
  );
}
