import { createContext, useContext } from 'react';

/** A concert or festival to show; a concert's date says which list it's in. */
export type OpenTarget = { kind: 'concert'; id: number; date: string } | { kind: 'festival'; id: number };

/** Goes to the list an event is in and opens its pop-up. Given by the Dashboard. */
export const OpenEventContext = createContext<((target: OpenTarget) => void) | null>(null);
export const useOpenEvent = () => useContext(OpenEventContext);
