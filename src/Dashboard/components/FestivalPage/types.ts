import { Liked } from '../Likes';
import { FeedPost } from '../Feed/useFeed';
import { Person } from '../People';

/** A festival, or a single show. Both have the same kind of page. */
export type PageKind = 'festival' | 'show';

export interface PageFacts {
  id: number;
  kind: PageKind;
  name: string;
  location: string;
  start_date: string;
  end_date: string;
  cover_img: string;
  /** How many people have added it, never who. 0 if it would only be about one person. */
  going: number;
}

export interface PageData {
  festival: PageFacts;
  /** Your own festival's (or concert's) id, if you've added it. */
  mine: number | null;
  /** You're tracking this show's prices. */
  watching: boolean;
  /** The friends on its stub with you. */
  with: Person[];
  /** Chat messages you haven't read. */
  chat_new: number;
  topics: number;
  editions: { id: number; name: string; start_date: string }[];
  average: number | null;
  count: number;
  posts: FeedPost[];
  next: string | null;
}

/** A topic, reply, tip or chat message. Strangers' usernames are empty. */
export interface FestivalPost extends Person, Liked {
  id: number;
  kind: 'topic' | 'reply' | 'tip' | 'chat';
  section: string;
  title: string;
  body: string;
  created_at: string;
  last_at: string;
  replies: number;
  mine: boolean;
}

export type Weather =
  | { kind: 'forecast'; days: { date: string; high: number; low: number; rain: number; code: number }[] }
  | { kind: 'usual'; high: number; low: number; wet: number; years: number };

export interface PageInfo {
  weather: Weather | null;
  tickets: { url: string; artists: string[] } | null;
}

/** The API's own words for what went wrong, if it gave any. */
export const problem = (error: any, otherwise: string): string => error?.response?.data?.message ?? otherwise;
