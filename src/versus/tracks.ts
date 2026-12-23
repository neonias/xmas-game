import { circuitMarks, circuitRoute, EGG_FINISH, legPlan, type Hazard, type Route } from '../route';
import type { Theme } from '../theme';
import type { ObstacleSpec } from './obstacles';

export type TrackId = 'to-grandma' | 'from-grandma' | 'village-loop' | 'sled-hill';

/**
 * A race track: a stretch of a route with its own hazards, weapon boxes and obstacles.
 * New levels are new entries here; nothing else in the race depends on a particular track.
 */
export type Track = {
  id: TrackId;
  name: string;
  description: string;
  route: Route;
  /** Which of the world's sceneries the track runs through. */
  scenery: 'eggs' | 'circuit' | 'sled';
  start: number;
  finish: number;
  hazards: Hazard[];
  /** Rows of weapon boxes across the road, by distance along the route. */
  weaponBoxes: { at: number; lanes: number[] }[];
  obstacles?: ObstacleSpec[];
  /** Eggs to collect: each one takes a second off its collector's time. */
  eggs?: { at: number; lane: number }[];
  /** 'sled': the racers ride the sleds of "Sánkovačka z kopca" (src/sledding) instead of vehicles. */
  vehicles?: 'sled';
  /** The track's own look, whatever the story's theme is (the sled run is always in winter). */
  theme?: Theme;
};

/** One egg every 36 m along a leg, weaving across the road and clear of hazards, ramps and boxes. */
function eggTrail(leg: 'eggs' | 'eggs-return', boxes: number[]) {
  const plan = legPlan[leg];
  const sign = Math.sign(plan.finish - plan.start);
  const length = Math.abs(plan.finish - plan.start);
  const lanes = [-1.8, 0.6, 1.8, -0.6];
  const eggs: { at: number; lane: number }[] = [];
  for (let d = 30, k = 0; d < length - 20; d += 36) {
    const at = plan.start + sign * d;
    if (plan.hazards.some((hazard) => Math.abs(hazard.at - at) < 6)) continue;
    if (plan.route.moats.some((moat) => Math.abs(moat.at - at) < 16)) continue;
    if (boxes.some((box) => Math.abs(box - at) < 5)) continue;
    const limit = plan.route.halfWidth(at) - 1;
    eggs.push({ at, lane: Math.max(-limit, Math.min(limit, lanes[k++ % lanes.length])) });
  }
  return eggs;
}
const toGrandmaBoxes = [100, 215, 400, 520, 655];
const fromGrandmaBoxes = [655, 555, 395, 300, 165];

const boxLanes = [-2.2, 0, 2.2];
const narrowLanes = [-1.6, 0, 1.6];
const { turn, view2, view3, view4 } = circuitMarks;
/** Materská škola Dolné Otrokovce, on the map at about (292, 262) m. */
const nurserySchool = circuitRoute.distanceOf(292.3, 262.5, view2, view3);

export const tracks: Track[] = [
  {
    id: 'to-grandma',
    name: 'Ku babke',
    description: 'Z domu cez potok až k babkinej bráne. Každé vajíčko ti uberie sekundu z času.',
    route: legPlan.eggs.route,
    scenery: 'eggs',
    start: legPlan.eggs.start,
    finish: EGG_FINISH,
    hazards: legPlan.eggs.hazards,
    weaponBoxes: toGrandmaBoxes.map((at) => ({ at, lanes: boxLanes })),
    eggs: eggTrail('eggs', toGrandmaBoxes),
  },
  {
    id: 'from-grandma',
    name: 'Od babky',
    description: 'Od babky dolu k potoku a späť domov. Každé vajíčko ti uberie sekundu z času.',
    route: legPlan['eggs-return'].route,
    scenery: 'eggs',
    start: EGG_FINISH,
    finish: legPlan['eggs-return'].finish,
    hazards: legPlan['eggs-return'].hazards,
    weaponBoxes: fromGrandmaBoxes.map((at) => ({ at, lanes: boxLanes })),
    eggs: eggTrail('eggs-return', fromGrandmaBoxes),
  },
  {
    // The way home runs over the first stretch again, so hazards and boxes stay off it (before ~200 m).
    id: 'village-loop',
    name: 'Kolečko okolo dediny',
    description: 'Z domu dolu k potoku, okolo dediny a späť domov. Pozor na kravu a suseda na traktore!',
    route: circuitRoute,
    scenery: 'circuit',
    start: 18,
    finish: circuitMarks.home,
    hazards: [
      { kind: 'tree', at: 250, lane: 2.75, width: 1.55 },
      { kind: 'pothole', at: 318, lane: 1.7, width: 0.63 },
      { kind: 'pothole', at: turn + 55, lane: -1.2, width: 0.7 },
      { kind: 'pothole', at: view2 + 28, lane: 1.1, width: 0.65 },
      { kind: 'tree', at: view2 + 150, lane: -2.0, width: 1.1 },
      { kind: 'tree', at: view3 + 95, lane: 1.9, width: 1.1 },
      { kind: 'pothole', at: view3 + 150, lane: -0.9, width: 0.65 },
      { kind: 'pothole', at: view4 + 70, lane: 0.8, width: 0.65 },
    ],
    weaponBoxes: [
      { at: 300, lanes: boxLanes },
      { at: turn + 105, lanes: narrowLanes },
      { at: view2 + 55, lanes: narrowLanes },
      { at: view3 + 55, lanes: narrowLanes },
      { at: view4 + 45, lanes: narrowLanes },
    ],
    obstacles: [
      // The neighbour crawls along the straight by the stream (between Pohľad 1 and 2).
      { kind: 'tractor', from: turn + 25, to: view2 - 22, speed: 4.5 },
      // Up the hill towards Pohľad 3 the mayor drives a tractor ahead of each player, losing bales of straw.
      // Each waits by Pohľad 2 and sets off as its player passes Pohľad 1.
      { kind: 'hay', from: view2 + 35, to: view3 - 62, startAt: turn, waitsFor: 0, side: 1 },
      { kind: 'hay', from: view2 + 35, to: view3 - 62, startAt: turn, waitsFor: 1, side: -1 },
      // Geese graze on the road by the nursery school.
      { kind: 'geese', at: nurserySchool },
      // Before the junction at Pohľad 3 two cows graze on the verges, and each steps into the road for its own player.
      { kind: 'cow', at: view3 - 40, side: 1, waitsFor: 0 },
      { kind: 'cow', at: view3 - 24, side: -1, waitsFor: 1 },
      // Down the hill to the stream half the road is dug up: one-way traffic by a light, and a policeman.
      { kind: 'roadworks', at: 282, length: 14, side: 1 },
      // After Pohľad 3 the postwoman cycles down the middle of the road.
      { kind: 'postwoman', from: view3 + 18, to: view4 - 15, startAt: view3 - 60 },
      // A yard dog on the left after Pohľad 3 chases racers for a bit.
      { kind: 'dog', at: view3 + 62, side: 1 },
      // On the way down to the church an old lady on her bench throws a slipper at speeders.
      { kind: 'granny', at: view4 + 95, side: -1 },
    ],
  },
];

export const trackSign = (track: Track) => Math.sign(track.finish - track.start);
export const trackLength = (track: Track) => Math.abs(track.finish - track.start);
