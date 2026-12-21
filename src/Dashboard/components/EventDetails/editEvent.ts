import { createContext, useContext } from 'react';
import type { Concert } from '../Home';
import type { Festival } from '../Festivals';

/** Something to open in the edit screen. */
export type EditTarget = { kind: 'concert'; concert: Concert } | { kind: 'festival'; festival: Festival };

/** Opens the edit screen (the Dashboard provides it), so a pop-up's Edit button can reach it. */
export const EditEventContext = createContext<((target: EditTarget) => void) | null>(null);

export function useEditEvent() {
  return useContext(EditEventContext);
}
