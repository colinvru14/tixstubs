import { Person } from '../People';

export interface Festival {
  id: number;
  cover_img: string;
  festival: string;
  start_date: string;
  end_date: string;
  location: string;
  /** Set once it's shared with friends who went, or has photos. */
  stub_id: number | null;
  /** Its page, shared with everyone who's added the same festival. */
  page_id: number | null;
  /** The other people on it. */
  friends: Person[];
};

export {Festivals} from './Festivals';