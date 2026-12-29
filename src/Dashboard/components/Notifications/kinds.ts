export type PushKind = 'invites' | 'requests' | 'comments' | 'likes' | 'photos' | 'prices' | 'shows' | 'reminders' | 'forum' | 'chat';
export type EmailKind = Exclude<PushKind, 'chat'>;

/** What you can be told about, as the settings list it. The server's are PUSH_SETTINGS and EMAIL_SETTINGS. */
export const KINDS: { id: PushKind; name: string; about: string }[] = [
  { id: 'invites', name: 'Shared shows', about: 'A friend adds you to a show, or accepts your invite' },
  { id: 'requests', name: 'Friend requests', about: 'New ones, and yours being accepted' },
  { id: 'comments', name: 'Comments', about: 'On your ratings and shared shows, and replies after yours' },
  { id: 'likes', name: 'Likes', about: 'On your ratings, comments and posts' },
  { id: 'photos', name: 'Photos and videos', about: 'Added to a show you share' },
  { id: 'prices', name: 'Price drops', about: 'Shows you track, when tickets drop 10% or more' },
  { id: 'shows', name: 'New shows near you', about: 'Artists you like, once your area is set in Discover' },
  { id: 'reminders', name: 'Show reminders', about: 'On the day, and to rate it the day after' },
  { id: 'forum', name: 'Forum replies', about: 'In topics you started or replied to' },
  { id: 'chat', name: 'Group chat', about: 'The first message you haven’t read' },
];
