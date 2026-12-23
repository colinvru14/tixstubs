import { useCallback, useEffect, useState } from 'react';
import { api } from '../../../api';
import { Person } from '../People';

export interface Friend extends Person {
  since: string;
}

export interface FriendRequest extends Person {
  id: number;
  created_at: string;
}

/** An invite you emailed that hasn't been used yet. */
export interface EmailInvite {
  id: number;
  email: string;
  created_at: string;
  /** The artist, if it's for a show. */
  show: string | null;
}

export interface FriendsData {
  friends: Friend[];
  /** Requests to you. */
  incoming: FriendRequest[];
  /** Requests you sent that haven't been answered. */
  outgoing: FriendRequest[];
  emailed: EmailInvite[];
}

export const loadFriends = () => api.get<FriendsData>('friends/').then(({ data }) => data);

/** Sends a friend request by exact username. Resolves with the server's message and whether you're friends now. */
export const sendFriendRequest = (username: string) =>
  api
    .post<{ message: string; friends: boolean }>('friends/', { username: username.trim().replace(/^@/, '') })
    .then(({ data }) => data);

export const looksLikeEmail = (text: string) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(text.trim());

/** Emails someone an invite to be friends, or onto one of your shows too. Resolves with the server's message. */
export const sendEmailInvite = (email: string, about: { concert_id?: number; festival_id?: number } = {}) =>
  api
    .post<{ message: string }>('email-invite/', { email: email.trim(), ...about })
    .then(({ data }) => data);

export const cancelEmailInvite = (id: number) => api.delete('email-invite/', { params: { id } });

/** Matches a friend by the start of their first or last name, full name, or username. */
export function matchesPerson(person: Person, query: string): boolean {
  const q = query.trim().replace(/^@/, '').toLowerCase();
  if (!q) return true;
  const full = `${person.fname} ${person.lname}`.toLowerCase();
  return [person.username, person.fname, person.lname, full].some((s) => s.toLowerCase().startsWith(q));
}

/** Your friends and friend requests, kept current like useInvites (every minute, and on coming back). */
export function useFriends() {
  const [data, setData] = useState<FriendsData | null>(null);

  const reload = useCallback(
    () =>
      loadFriends()
        .then(setData)
        .catch((error) => console.error(error)),
    [],
  );

  useEffect(() => {
    reload();
    const visible = () => document.visibilityState === 'visible' && reload();
    const timer = window.setInterval(visible, 60000);
    document.addEventListener('visibilitychange', visible);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', visible);
    };
  }, [reload]);

  return { data, reload };
}
