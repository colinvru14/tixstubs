export interface Concert {
  id: number;
  cover_img: string;
  artist: string;
  /** Other headliners of a shared bill ("Headstones & Finger Eleven"), or "". */
  shared_with: string;
  date: string;
  location: string;
}

export {Home} from './Home';