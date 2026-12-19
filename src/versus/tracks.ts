import { EGG_FINISH, legPlan, type Hazard, type Leg, type Route } from '../route';

export type TrackId = 'to-grandma' | 'from-grandma';

/**
 * A race track: a stretch of one of the story's routes with its own hazards and weapon boxes.
 * New levels are new entries here; nothing else in the race depends on a particular track.
 */
export type Track = {
  id: TrackId;
  name: string;
  description: string;
  route: Route;
  /** The story leg whose scenery, hazards and direction the track borrows. */
  leg: Leg;
  start: number;
  finish: number;
  hazards: Hazard[];
  /** Rows of weapon boxes across the road, by distance along the route. */
  weaponBoxes: { at: number; lanes: number[] }[];
};

const boxLanes = [-2.2, 0, 2.2];

export const tracks: Track[] = [
  {
    id: 'to-grandma',
    name: 'Ku babke',
    description: 'Z domu cez potok až k babkinej bráne.',
    route: legPlan.eggs.route,
    leg: 'eggs',
    start: legPlan.eggs.start,
    finish: EGG_FINISH,
    hazards: legPlan.eggs.hazards,
    weaponBoxes: [100, 215, 400, 520, 655].map((at) => ({ at, lanes: boxLanes })),
  },
  {
    id: 'from-grandma',
    name: 'Od babky',
    description: 'Od babky dolu k potoku a späť domov.',
    route: legPlan['eggs-return'].route,
    leg: 'eggs-return',
    start: EGG_FINISH,
    finish: legPlan['eggs-return'].finish,
    hazards: legPlan['eggs-return'].hazards,
    weaponBoxes: [655, 555, 395, 300, 165].map((at) => ({ at, lanes: boxLanes })),
  },
];

export const trackSign = (track: Track) => Math.sign(track.finish - track.start);
export const trackLength = (track: Track) => Math.abs(track.finish - track.start);
