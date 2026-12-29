import { ReactNode, useCallback, useEffect, useState } from 'react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faRotateRight } from '@fortawesome/free-solid-svg-icons';
import { Notice } from '../../../CrowdNote/Message';
import { api } from '../../../api';
import { dateRange } from '../EventDetails/EventSheet';
import { EventStack, TileSkeleton, stackNames } from '../EventTile';
import type { ProfileShow, ShowStack } from './ProfilePage';

/** The shows in stacks opened this visit, by "username/festival", so coming back from one shows them at once. */
const kept = new Map<string, ProfileShow[]>();
export const clearStacks = () => kept.clear();

type Page = { posts: ProfileShow[]; next: string | null };

/** Every show of theirs from a festival, first to last. */
async function loadShows(username: string, festival: number): Promise<ProfileShow[]> {
  const shows: ProfileShow[] = [];
  let before: string | null = null;
  do {
    const page: Page = (await api.get<Page>('profile/', { params: { username, festival, ...(before ? { before } : {}) } })).data;
    shows.push(...page.posts);
    before = page.next;
  } while (before);
  return shows.sort((a, b) => a.date.localeCompare(b.date) || a.id - b.id);
}

interface Props {
  username: string;
  stack: ShowStack;
  open: boolean;
  onToggle: () => void;
  children: (show: ProfileShow) => ReactNode;
}

/** A festival on someone's profile, as a stack of the shows they saw there, which load as it's opened. */
export function ProfileStack({ username, stack, open, onToggle, children }: Props) {
  const key = `${username}/${stack.festival_id}`;
  const [shows, setShows] = useState(kept.get(key));
  const [failed, setFailed] = useState(false);

  const load = useCallback(() => {
    setFailed(false);
    loadShows(username, stack.festival_id)
      .then((list) => {
        kept.set(key, list);
        setShows(list);
      })
      .catch((error) => {
        console.error(error);
        setFailed(true);
      });
  }, [username, stack.festival_id, key]);
  useEffect(() => {
    if (open) load();
  }, [open, load]);

  return (
    <EventStack
      name={stack.name}
      count={stack.count}
      names={stackNames(stack.names, stack.count)}
      location={stack.location}
      coverImg={stack.cover_img}
      start={stack.start}
      end={stack.end}
      dates={dateRange(stack.start, stack.end)}
      open={open}
      onToggle={onToggle}
    >
      {shows ? shows.map(children) : failed ? (
        <Notice className="stack-failed">Couldn’t load these. <button type="button" className="glass" onClick={load}><FontAwesomeIcon icon={faRotateRight} /> Try again</button></Notice>
      ) : (
        Array.from({ length: Math.min(stack.count, 6) }, (_, i) => <TileSkeleton key={i} />)
      )}
    </EventStack>
  );
}
