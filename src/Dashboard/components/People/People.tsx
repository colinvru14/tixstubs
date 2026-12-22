import './css/People.css';

export interface Person {
  /** Empty for people who aren't your friends (it's what finds and adds someone). */
  username: string;
  fname: string;
  lname: string;
  /** Their profile photo's file name, or empty (initials instead). */
  photo?: string;
}

/** Where a profile photo is served from (only to people who are logged in). */
export const photoUrl = (photo: string) => `/api/avatar/?f=${encodeURIComponent(photo)}`;

export const fullName = (p: Person) => `${p.fname} ${p.lname}`.trim() || p.username;

/** A stable colour per person, from their username. */
function hue(username: string): number {
  let h = 0;
  for (let i = 0; i < username.length; i++) h = (h * 31 + username.charCodeAt(i)) % 360;
  return h;
}

/** A round glass bubble with someone's profile photo, or their initials. */
export function Avatar({ person, size = 36, className = '' }: { person: Person; size?: number; className?: string }) {
  const initials = `${person.fname[0] ?? ''}${person.lname[0] ?? ''}`.toUpperCase() || person.username[0]?.toUpperCase() || '?';
  return (
    <span
      className={`avatar-bubble${person.photo ? ' has-photo' : ''} ${className}`}
      style={{ width: size, height: size, fontSize: size * 0.38, '--hue': hue(person.username || fullName(person)) } as React.CSSProperties}
      title={fullName(person)}
      aria-hidden="true"
    >
      {person.photo ? <img src={photoUrl(person.photo)} alt="" loading="lazy" decoding="async" draggable={false} /> : initials}
    </span>
  );
}

/** Overlapping avatars, "+2" past `max`. */
export function AvatarStack({ people, max = 3, size = 26 }: { people: Person[]; max?: number; size?: number }) {
  const shown = people.slice(0, max);
  const more = people.length - shown.length;
  return (
    <span className="avatar-stack">
      {shown.map((p) => <Avatar key={p.username} person={p} size={size} />)}
      {more > 0 && (
        <span className="avatar-bubble avatar-more" style={{ width: size, height: size, fontSize: size * 0.36 }}>+{more}</span>
      )}
    </span>
  );
}

/** "Sam", "Sam and Alex", "Sam, Alex and 2 others" */
export function namesList(people: Person[]): string {
  const names = people.map((p) => p.fname || p.username);
  if (names.length <= 2) return names.join(' and ');
  if (names.length === 3) return `${names[0]}, ${names[1]} and ${names[2]}`;
  return `${names[0]}, ${names[1]} and ${names.length - 2} others`;
}

/** "just now", "5m", "3h", "2d", "Mar 4", "Mar 4, 2024" */
export function timeAgo(iso: string): string {
  const then = new Date(iso);
  const seconds = (Date.now() - then.getTime()) / 1000;
  if (seconds < 60) return 'just now';
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)}h`;
  if (seconds < 7 * 86400) return `${Math.floor(seconds / 86400)}d`;
  const sameYear = then.getFullYear() === new Date().getFullYear();
  return then.toLocaleDateString('en-US', { month: 'short', day: 'numeric', ...(sameYear ? {} : { year: 'numeric' }) });
}
