import { Person } from '../People';
import type { Visibility } from '../Visibility';

export interface Concert {
  id: number;
  cover_img: string;
  artist: string;
  /** Other headliners of a shared bill ("Headstones & Finger Eleven"), or "". */
  shared_with: string;
  date: string;
  location: string;
  /** 0 to 5 in half stars, or null if the user hasn't rated it. */
  rating: number | null;
  /** What the user wrote about their rating. */
  rating_note: string;
  /** Their favourite song of the night, or "". */
  favourite_song: string;
  /** Who can see it: everyone, friends or only you. */
  visibility: Visibility;
  /** Set once the concert is shared with friends who went. */
  stub_id: number | null;
  /** Your festival it was at (with its name), and the stage. */
  festival_id: number | null;
  festival: string | null;
  stage: string;
  /** The other people on the stub. */
  friends: Person[];
}

export {Home} from './Home';