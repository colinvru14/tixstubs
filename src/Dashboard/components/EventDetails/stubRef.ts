/** Whose stub it is: "concert/12" or "festival/29", your own concert or festival. A string, so it compares simply. */
export type StubRef = `concert/${number}` | `festival/${number}`;

export const isFestivalRef = (ref: StubRef) => ref.startsWith('festival/');
const idOf = (ref: StubRef) => Number(ref.split('/')[1]);

/** What the stub's endpoints take: ?id=12 or ?festival=29 */
export const stubParams = (ref: StubRef) => (isFestivalRef(ref) ? { festival: idOf(ref) } : { id: idOf(ref) });
/** The same for a request body (email invites). */
export const stubBody = (ref: StubRef) => (isFestivalRef(ref) ? { festival_id: idOf(ref) } : { concert_id: idOf(ref) });
