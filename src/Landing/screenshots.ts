import homeImage from './images/home.webp';
import bellImage from './images/bell.webp';
import stubRatingImage from './images/stub-rating.webp';
import stubSetlistImage from './images/stub-setlist.webp';
import stubPhotosImage from './images/stub-photos.webp';
import stubFriendsImage from './images/stub-friends.webp';
import lineupImage from './images/lineup.webp';
import festivalInfoImage from './images/festival-info.webp';
import festivalForumImage from './images/festival-forum.webp';
import festivalChatImage from './images/festival-chat.webp';
import discoverImage from './images/discover.webp';
import bandImage from './images/band.webp';
import profileImage from './images/profile.webp';
import importFoundImage from './images/import-found.webp';
import phoneStubImage from './images/phone-stub.webp';
import phoneFeedImage from './images/phone-feed.webp';
import phoneCommentsImage from './images/phone-comments.webp';
import fooFighters from './images/ticket-foo-fighters.webp';
import dojaCat from './images/ticket-doja-cat.webp';
import lorde from './images/ticket-lorde.webp';
import leonBridges from './images/ticket-leon-bridges.webp';
import oasis from './images/ticket-oasis.webp';
import oliviaRodrigo from './images/ticket-olivia-rodrigo.webp';
import kingGizzard from './images/ticket-king-gizzard.webp';
import metric from './images/ticket-metric.webp';
import coldplay from './images/ticket-coldplay.webp';
import wolfAlice from './images/ticket-wolf-alice.webp';
import noahKahan from './images/ticket-noah-kahan.webp';
import wetLeg from './images/ticket-wet-leg.webp';
import florence from './images/ticket-florence.webp';
import tateMcrae from './images/ticket-tate-mcrae.webp';
import fallOutBoy from './images/ticket-fall-out-boy.webp';
import littleSimz from './images/ticket-little-simz.webp';

/**
 * Screenshots of the app, taken at twice their size from a local copy with made-up people and shows in it.
 * When a part of the app changes its looks, take its picture again.
 */
export interface Screenshot {
  src: string;
  width: number;
  height: number;
  alt: string;
}

export const home: Screenshot = { src: homeImage, width: 2000, height: 1250, alt: 'CrowdNote’s home page: a wall of ticket stubs, one for each concert, with its date, venue and star rating' };
export const bell: Screenshot = { src: bellImage, width: 760, height: 665, alt: 'Notifications: friends liking and commenting on your ratings, and adding photos to a show you shared' };
export const stubRating: Screenshot = { src: stubRatingImage, width: 1160, height: 1595, alt: 'A Foo Fighters stub with a 5-star rating, a note about the night and Everlong as the favourite song' };
export const stubSetlist: Screenshot = { src: stubSetlistImage, width: 1160, height: 1595, alt: 'The same stub showing the 26 songs that were played, in order' };
export const stubPhotos: Screenshot = { src: stubPhotosImage, width: 1160, height: 1595, alt: 'The same stub with concert photos added by three friends' };
export const stubFriends: Screenshot = { src: stubFriendsImage, width: 1160, height: 1595, alt: 'The same stub showing the friends who went, each with their own rating and note' };
export const lineup: Screenshot = { src: lineupImage, width: 1160, height: 1595, alt: 'Picking the artists you saw from Osheaga’s line-up' };
export const festivalInfo: Screenshot = { src: festivalInfoImage, width: 1900, height: 1188, alt: 'A festival’s info page: the weather, tips from people going, directions and a packing list' };
export const festivalForum: Screenshot = { src: festivalForumImage, width: 1900, height: 1188, alt: 'A festival’s forum, with topics such as going solo and where to stand' };
export const festivalChat: Screenshot = { src: festivalChatImage, width: 1900, height: 1188, alt: 'A festival’s chat, with people planning the trip there together' };
export const discover: Screenshot = { src: discoverImage, width: 1800, height: 1125, alt: 'Discover: upcoming shows near Toronto by artists you’ve rated, with links to tickets' };
export const band: Screenshot = { src: bandImage, width: 1400, height: 875, alt: 'The page for Foo Fighters: 4.7 stars, friends’ reviews and crowd favourites' };
export const profile: Screenshot = { src: profileImage, width: 1400, height: 875, alt: 'A profile with the number of shows, artists and venues, an average rating and top artists' };
export const importFound: Screenshot = { src: importFoundImage, width: 1700, height: 1391, alt: 'Eight concerts found in an order history, each with its photo, ready to add' };
export const phoneStub: Screenshot = { src: phoneStubImage, width: 780, height: 1688, alt: 'A stub on a phone: 5 stars, a note and a favourite song' };
export const phoneFeed: Screenshot = { src: phoneFeedImage, width: 780, height: 1688, alt: 'The feed on a phone, with friends’ ratings of the shows they went to' };
export const phoneComments: Screenshot = { src: phoneCommentsImage, width: 780, height: 1688, alt: 'Friends talking about the night on a stub they share' };

export const wallTop = [
  { src: fooFighters, alt: 'Foo Fighters at Rogers Stadium, 5 stars' },
  { src: dojaCat, alt: 'Doja Cat at Scotiabank Arena, 4 stars' },
  { src: lorde, alt: 'Lorde at Osheaga, 5 stars' },
  { src: leonBridges, alt: 'Leon Bridges at Osheaga, 5 stars' },
  { src: oasis, alt: 'Oasis at Rogers Stadium, 5 stars' },
  { src: oliviaRodrigo, alt: 'Olivia Rodrigo at Scotiabank Arena, 4.5 stars' },
  { src: kingGizzard, alt: 'King Gizzard & The Lizard Wizard at Budweiser Stage, 5 stars' },
  { src: metric, alt: 'Metric at Budweiser Stage, 4.5 stars' },
];

export const wallBottom = [
  { src: coldplay, alt: 'Coldplay at Rogers Stadium, 4.5 stars' },
  { src: wolfAlice, alt: 'Wolf Alice at Osheaga, 4 stars' },
  { src: noahKahan, alt: 'Noah Kahan at Rogers Stadium, 5 stars' },
  { src: wetLeg, alt: 'Wet Leg at Osheaga, 4.5 stars' },
  { src: florence, alt: 'Florence + the Machine at Scotiabank Arena, 5 stars' },
  { src: tateMcrae, alt: 'Tate McRae at Osheaga, 4 stars' },
  { src: fallOutBoy, alt: 'Fall Out Boy at Budweiser Stage, 4.5 stars' },
  { src: littleSimz, alt: 'Little Simz at Osheaga, 4.5 stars' },
];
