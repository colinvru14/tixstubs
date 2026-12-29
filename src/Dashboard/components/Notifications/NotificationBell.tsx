import { useCallback, useEffect, useRef, useState } from 'react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faBell, faCalendarDay, faCamera, faCircleExclamation, faComment, faGear, faLocationDot, faRotateRight, faStar, faTags, faThumbsUp, faTicket, faUserGroup } from '@fortawesome/free-solid-svg-icons';
import { EmptyState, Notice } from '../../../CrowdNote/Message';
import { useDismiss } from '../../../CrowdNote/useDismiss';
import { Avatar, fullName, timeAgo } from '../People';
import { Notification, NotificationTarget, useNotifications } from './useNotifications';
import './css/Notifications.css';

const ICONS = {
  like_rating: faThumbsUp, like_comment: faThumbsUp, comment: faComment, reply: faComment, stub_comment: faComment,
  media: faCamera, friends: faUserGroup, request: faUserGroup, invite: faTicket, joined: faTicket, festival_reply: faComment, like_post: faThumbsUp, forum_also: faComment,
  price_drop: faTags, new_shows: faLocationDot, show_day: faCalendarDay, rate_show: faStar,
};
/** Nobody did these: there's no face, and the server says all of it. */
const NOBODY = ['price_drop', 'new_shows', 'show_day', 'rate_show'];

/** The bell in the top bar: how many new things there are, and a list of what people did that's about you. */
export function NotificationBell({ onOpen }: { onOpen: (target: NotificationTarget) => void }) {
  const { bell, failed, load, markSeen } = useNotifications();
  const [open, setOpen] = useState(false);
  // the ones that were new when it was opened stay marked until it's closed
  const [fresh, setFresh] = useState<Set<string>>(new Set());
  const ref = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const close = useCallback(() => setOpen(false), []);
  useDismiss(ref, open, close);
  const count = bell?.new ?? 0;

  useEffect(() => {
    if (!open || !bell) {
      if (!open) setFresh((f) => (f.size ? new Set() : f));
      return;
    }
    if (!bell.new) return;
    setFresh((f) => new Set([...Array.from(f), ...bell.items.filter((item) => item.new).map((item) => item.key)]));
    markSeen();
  }, [open, bell, markSeen]);

  return (
    <div className="bell" ref={ref} onKeyDown={(e) => e.key === 'Escape' && open && button.current?.focus()}>
      <button
        type="button"
        ref={button}
        className={`bell-button glass${open ? ' active' : ''}`}
        onClick={() => {
          setOpen(!open);
          if (!open) load();
        }}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={count ? `Notifications, ${count} new` : 'Notifications'}
        title="Notifications"
      >
        <FontAwesomeIcon icon={faBell} />
        {count > 0 && <span className="friends-badge" key={count}>{count > 9 ? '9+' : count}</span>}
      </button>
      {open && (
        <div className="menu bell-menu" role="dialog" aria-label="Notifications">
          <div className="bell-head">
            <h2>Notifications</h2>
            <button type="button" className="bell-settings" onClick={() => { setOpen(false); onOpen({ account: true }); }}><FontAwesomeIcon icon={faGear} /> Settings</button>
          </div>
          {!bell ? (
            failed ? (
              <EmptyState small icon={faCircleExclamation} title="Couldn’t load these" role="status">
                Check your connection and try again.
                <button type="button" className="glass empty-action" onClick={load}><FontAwesomeIcon icon={faRotateRight} /> Try again</button>
              </EmptyState>
            ) : <Notice tone="busy">One moment…</Notice>
          ) : bell.items.length === 0 ? (
            <EmptyState small icon={faBell} title="Nothing yet">Likes, comments, photos from shared shows, friend requests and price drops turn up here.</EmptyState>
          ) : (
            <ul>
              {bell.items.map((item) => (
                <li key={item.key}>
                  <button
                    type="button"
                    className={`bell-item${fresh.has(item.key) ? ' new' : ''}`}
                    onClick={() => {
                      setOpen(false);
                      onOpen(item.open);
                    }}
                  >
                    <span className="bell-who">
                      {item.people[0] ? <Avatar person={item.people[0]} size={42} /> : <span className={`bell-anyone${NOBODY.includes(item.kind) ? ` ${item.kind}` : ''}`}><FontAwesomeIcon icon={NOBODY.includes(item.kind) ? ICONS[item.kind] : faUserGroup} /></span>}
                      {!NOBODY.includes(item.kind) && <span className="bell-kind" aria-hidden="true"><FontAwesomeIcon icon={ICONS[item.kind]} /></span>}
                    </span>
                    <span className="bell-text">
                      <span><Sentence item={item} /></span>
                      {item.text && <span className="bell-quote">{item.text}</span>}
                      <time dateTime={item.at} title={new Date(item.at).toLocaleString()}>{timeAgo(item.at)}</time>
                    </span>
                    {fresh.has(item.key) && <span className="bell-dot" role="img" aria-label="New" />}
                  </button>
                  {item.credit && <a className="bell-credit" href={item.credit.url} target="_blank" rel="noopener noreferrer">Price from {item.credit.name}</a>}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

/** "Sam Rivera", "Sam, Alex +3 others", or "Someone" and "3 people" when none of them are your friends. */
function names({ people, others }: Notification) {
  if (!people.length) return others === 1 ? 'Someone' : `${others} people`;
  if (people.length === 1 && !others) return fullName(people[0]);
  return people.map((p) => p.fname || p.username).join(', ') + (others ? ` +${others} other${others === 1 ? '' : 's'}` : '');
}

function added({ media, count }: Notification) {
  if (media === 'both') return `${count} photos and videos`;
  return count === 1 ? `a ${media}` : `${count} ${media}s`;
}

function Sentence({ item }: { item: Notification }) {
  const who = <strong>{names(item)}</strong>;
  const show = <strong>{item.title}</strong>;
  switch (item.kind) {
    case 'like_rating': return <>{who} liked your rating of {show}</>;
    case 'like_comment': return <>{who} liked your comment on {show}</>;
    case 'comment': return <>{who} commented on your rating of {show}</>;
    case 'reply': return <>{who} {item.owner ? <>also commented on {item.owner}’s</> : 'replied on their'} rating of {show}</>;
    case 'stub_comment': return <>{who} commented on {show}</>;
    case 'media': return <>{who} added {added(item)} to {show}</>;
    case 'friends': return <>You and {who} are now friends</>;
    case 'request': return <>{who} wants to be your friend</>;
    case 'invite': return <>{who} added you to {show}. Accept it to put it with your shows</>;
    case 'joined': return <>{who} accepted your invite to {show}</>;
    case 'festival_reply': return <>{who} replied to your topic {show}</>;
    case 'forum_also': return <>{who} also replied to {show}</>;
    case 'like_post': return <>{who} liked your post</>;
    default: return show;
  }
}
