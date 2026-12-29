import { createContext, useContext } from 'react';

/** Opens a festival's page, by the page's id (not a festival of yours). Given by the Dashboard. */
export const OpenFestivalPageContext = createContext<((pageId: number) => void) | null>(null);
export const useOpenFestivalPage = () => useContext(OpenFestivalPageContext);

export const festivalPath = (pageId: number, tab = 'info', topic?: number | null) =>
  `/festival/${pageId}${tab === 'info' ? '' : `?tab=${tab}${topic ? `&topic=${topic}` : ''}`}`;
