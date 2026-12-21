import { clearCovers } from './coverCache';

/** The lists (concerts, festivals) loaded this visit, keyed "username|endpoint". */
export const lists = new Map<string, unknown[]>();

/** Forget a list, so it's loaded fresh next time (after adding something to it). */
export function invalidateList(endpoint: string) {
  lists.forEach((_, key) => {
    if (key.endsWith(`|${endpoint}`)) lists.delete(key);
  });
}

/** Forget everything (on logout), so the next person to log in here starts clean. */
export function clearEventLists() {
  lists.clear();
  clearCovers();
}
