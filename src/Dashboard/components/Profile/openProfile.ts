import { createContext, useContext } from 'react';
import type { Person } from '../People';

interface OpenProfile {
  open: (username: string) => void;
  /** Whose profiles you can see: your friends' usernames, and yours. */
  known: Set<string>;
}

/** Opens someone's profile. Given by the Dashboard. */
export const OpenProfileContext = createContext<OpenProfile | null>(null);

/** Opens this person's profile, or null if you can't see it (they aren't a friend). */
export function useOpenProfile(person: Person): (() => void) | null {
  const profiles = useContext(OpenProfileContext);
  return profiles && person.username && profiles.known.has(person.username) ? () => profiles.open(person.username) : null;
}

export const profilePath = (username: string) => `/u/${encodeURIComponent(username)}`;
