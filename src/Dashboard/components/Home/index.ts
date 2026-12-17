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
}

export {Home} from './Home';