import { createContext, useContext } from 'react';

/** Opens a band's page. Given by the Dashboard; null where there's nowhere to go (the sign-in page's sample stub). */
export const OpenBandContext = createContext<((name: string) => void) | null>(null);
export const useOpenBand = () => useContext(OpenBandContext);

/** A band's address. A query, not a path: names have slashes in them ("AC/DC"). */
export const bandPath = (name: string) => `/band?name=${encodeURIComponent(name)}`;
