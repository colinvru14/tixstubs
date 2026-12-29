import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faArrowRight } from '@fortawesome/free-solid-svg-icons';
import { Concert } from '.';
import { Festival } from '../Festivals';
import { dateRange } from '../EventDetails/EventSheet';
import { useOpenEvent } from '../EventDetails/openEvent';
import { EventStack, EventTile, stackNames } from '../EventTile';

/** The shows you saw at one festival, as one stack in the list. */
export interface Stack {
  festivalId: number;
  name: string;
  /** First to last. */
  concerts: Concert[];
}

/** A list of shows with those from the same festival gathered where the first of them was. One alone stays as it is. */
export function stackFestivals(concerts: Concert[]): (Concert | Stack)[] {
  const byFestival = new Map<number, Concert[]>();
  concerts.forEach((c) => c.festival_id && byFestival.set(c.festival_id, [...(byFestival.get(c.festival_id) ?? []), c]));
  const placed = new Set<number>();
  return concerts.flatMap((c): (Concert | Stack)[] => {
    const id = c.festival_id;
    const together = id ? byFestival.get(id)! : [];
    if (!id || together.length < 2) return [c];
    if (placed.has(id)) return [];
    placed.add(id);
    return [{ festivalId: id, name: c.festival ?? 'Festival', concerts: [...together].sort((a, b) => a.date.localeCompare(b.date)) }];
  });
}

interface Props {
  stack: Stack;
  /** From the list of festivals: its own photo and dates. */
  festival?: Festival;
  open: boolean;
  onToggle: () => void;
  selectedId: number | null;
  onPick: (id: number) => void;
}

/** One of your festivals in the list, as a stack of your shows there. */
export function FestivalStack({ stack, festival, open, onToggle, selectedId, onPick }: Props) {
  const { name, concerts, festivalId } = stack;
  const openEvent = useOpenEvent();
  const start = festival?.start_date ?? concerts[0].date;
  const end = festival?.end_date ?? concerts[concerts.length - 1].date;
  const best = [...concerts].sort((a, b) => (b.rating ?? -1) - (a.rating ?? -1));

  return (
    <EventStack
      name={name}
      count={concerts.length}
      names={stackNames(best.map((c) => c.artist), concerts.length)}
      location={festival?.location ?? concerts[0].location}
      coverImg={festival?.cover_img || best.find((c) => c.cover_img)?.cover_img || ''}
      start={start}
      end={end}
      dates={dateRange(start, end)}
      friends={Array.from(new Map(concerts.flatMap((c) => c.friends).map((f) => [f.username, f])).values())}
      open={open}
      onToggle={onToggle}
      actions={openEvent && (
        <button type="button" className="glass" onClick={() => openEvent({ kind: 'festival', id: festivalId })}>Festival details <FontAwesomeIcon icon={faArrowRight} /></button>
      )}
    >
      {concerts.map((c) => (
        <EventTile
          key={c.id}
          title={c.artist}
          sharedWith={c.shared_with}
          location={c.stage || c.location}
          coverImg={c.cover_img}
          start={c.date}
          rating={c.rating}
          visibility={c.visibility}
          friends={c.friends}
          selected={selectedId === c.id}
          onClick={() => onPick(c.id)}
        />
      ))}
    </EventStack>
  );
}
