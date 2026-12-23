/**
 * An emailed invite someone has opened but not used yet, because they still have to sign up or log in. Kept for
 * this tab only, so it survives going to Google or Apple and back. The Dashboard uses it once they're in.
 */
export interface PendingInvite {
  token: string;
  email: string;
  /** First name of who sent it. */
  from: string;
  /** The artist, for an invite to a show. */
  show: string | null;
}

const KEY = 'crowdnote_invite';

export function savePendingInvite(invite: PendingInvite) {
  try {
    sessionStorage.setItem(KEY, JSON.stringify(invite));
  } catch {
    // storage is off: the link in the email still works after they've signed up
  }
}

export function pendingInvite(): PendingInvite | null {
  try {
    return JSON.parse(sessionStorage.getItem(KEY) ?? 'null');
  } catch {
    return null;
  }
}

/** Reads it and forgets it. */
export function takePendingInvite(): PendingInvite | null {
  const invite = pendingInvite();
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    // nothing was kept
  }
  return invite;
}
