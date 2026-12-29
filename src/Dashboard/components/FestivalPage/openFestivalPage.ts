import { createContext, useContext } from 'react';
import { PageKind } from './types';

/** Opens a festival's or show's page, by the page's id (not a festival or concert of yours). Given by the Dashboard. */
export const OpenFestivalPageContext = createContext<((pageId: number, kind?: PageKind) => void) | null>(null);
export const useOpenFestivalPage = () => useContext(OpenFestivalPageContext);

export const festivalPath = (pageId: number, tab = 'info', topic?: number | null, kind: PageKind = 'festival') =>
  `/${kind}/${pageId}${tab === 'info' ? '' : `?tab=${tab}${topic ? `&topic=${topic}` : ''}`}`;
