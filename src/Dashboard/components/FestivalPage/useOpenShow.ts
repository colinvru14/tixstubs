import { useState } from 'react';
import { api } from '../../../api';
import { useOpenFestivalPage } from './openFestivalPage';
import { problem } from './types';

/** Opens the page of one of Ticketmaster's shows, by its id there. busy is the one being opened. */
export function useOpenShow() {
  const openPage = useOpenFestivalPage();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState('');

  const open = (event: string, artist: string) => {
    setBusy(event);
    setError('');
    api
      .post<{ id: number }>('show-pages/', { event, artist })
      .then(({ data }) => openPage?.(data.id, 'show'))
      .catch((e) => setError(problem(e, 'Couldn’t open that show. Please try again.')))
      .finally(() => setBusy(null));
  };
  return { open, busy, error };
}
