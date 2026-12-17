import './css/AddConcert.css';
import { EventType, ConcertForm, FestivalForm } from "./components";
import { ImportOrders } from "./components/ImportOrders";
import { NavItem } from "../../../CrowdNote";
import { daysFromToday } from "../EventTile";

interface Props {
  type: EventType;
  onCancel: () => void;
  /** Something was added: go to the list it belongs in. */
  onDone: (list: NavItem) => void;
  /** Switch to another kind of add screen (e.g. from a concert to importing a whole history). */
  onSwitch: (type: EventType) => void;
}

/** The add-a-concert / add-a-festival / import screen, opened from the Add event button. */
export function AddConcert({ type, onCancel, onDone, onSwitch }: Props) {
  return (
    <div className="add-event">
      {type === EventType.Concert && (
        <ConcertForm
          onCancel={onCancel}
          onImportHistory={() => onSwitch(EventType.Import)}
          onAdded={(date) => onDone((daysFromToday(date) ?? -1) >= 0 ? 'upcoming' : 'home')}
        />
      )}
      {type === EventType.Festival && <FestivalForm onCancel={onCancel} onAdded={() => onDone('festivals')} />}
      {type === EventType.Import && <ImportOrders />}
    </div>
  );
}
