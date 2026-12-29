import { useEffect, useRef, useState } from 'react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faThumbsUp } from '@fortawesome/free-solid-svg-icons';
import { faThumbsUp as faThumbsUpOutline } from '@fortawesome/free-regular-svg-icons';
import { api } from '../../../api';
import { Person } from '../People';
import './css/Likes.css';

export interface Liked {
  likes: number;
  /** You're one of them. */
  liked: boolean;
  /** A couple of your friends who are too. Nobody else's name is given. */
  liked_by: Person[];
}

/** "5 likes", or if friends of yours are among them, "You, Sam +3 others". */
function summary({ likes, liked, liked_by }: Liked) {
  if (!liked_by.length) return `${likes} ${likes === 1 ? 'like' : 'likes'}`;
  const names = [...(liked ? ['You'] : []), ...liked_by.map((p) => p.fname || p.username)];
  const others = likes - names.length;
  return names.join(', ') + (others > 0 ? ` +${others} other${others === 1 ? '' : 's'}` : '');
}

interface LikeButtonProps extends Liked {
  kind: 'rating' | 'comment' | 'stub_comment' | 'festival_post';
  id: number;
  /** You wrote it: you see how many liked it, but can't like it. */
  mine: boolean;
  /** Smaller, for comments. */
  small?: boolean;
  onChange?: (now: Liked) => void;
}

/** The thumb on a rating or a comment, with how many like it. It changes at once, and back if it couldn't be saved. */
export function LikeButton({ kind, id, likes, liked, liked_by, mine, small, onChange }: LikeButtonProps) {
  const [now, setNow] = useState<Liked>({ likes, liked, liked_by });
  const busy = useRef(false);

  // the page around it refreshes now and then; not while a tap is still being saved
  useEffect(() => {
    if (!busy.current) setNow({ likes, liked, liked_by });
  }, [likes, liked, liked_by]);

  const size = small ? ' small' : '';
  const text = summary(now);
  if (mine) {
    return now.likes ? <span className={`like-button mine${size}`}><FontAwesomeIcon icon={faThumbsUp} /> <span className="like-text">{text}</span></span> : null;
  }

  const toggle = () => {
    if (busy.current) return;
    busy.current = true;
    const before = now;
    setNow({ ...now, likes: now.likes + (now.liked ? -1 : 1), liked: !now.liked });
    const params = { kind, id };
    (before.liked ? api.delete<Liked>('likes/', { params }) : api.post<Liked>('likes/', {}, { params }))
      .then(({ data }) => {
        const saved = { likes: data.likes, liked: data.liked, liked_by: data.liked_by };
        setNow(saved);
        onChange?.(saved);
      })
      .catch(() => setNow(before))
      .finally(() => {
        busy.current = false;
      });
  };

  return (
    <button type="button" className={`like-button${now.liked ? ' liked' : ''}${size}`} onClick={toggle} aria-pressed={now.liked} aria-label={now.likes ? `Like. Liked by: ${text}` : 'Like'}>
      <FontAwesomeIcon icon={now.liked ? faThumbsUp : faThumbsUpOutline} />
      <span className="like-text">{now.likes ? text : 'Like'}</span>
    </button>
  );
}
