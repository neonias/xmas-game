import { MathUtils, Vector3 } from 'three';
import { eggRoutePoints } from '../egg-map';
import { circuitMarks, circuitRoute, eggRoute, icePatches, Route, villageTerrain, type Landmark } from '../route';

/**
 * The whole course of "Sánkovačka z kopca" as one route (the race runs on one route):
 *
 * 1. the egg route backwards, from grandmother's gate down the hill to the old bridge, with the jump over
 *    the stream (sleds alone, gravity);
 * 2. the meadow south of the stream: the sleds slide out onto it and stop, the dog teams come running and are
 *    hitched, and the teams swing round the meadow in a loop and jump the stream back northwards;
 * 3. round the village like the circuit „Kolečko okolo dediny“ (src/route.ts): the turn after the bridge onto
 *    the 1325, Pohľad 2 (paint works, nursery school), Pohľad 3 (farm cooperative), Pohľad 4, the church, the
 *    bend by the bus stop and home to no. 130.
 *
 * The real geography puts the turn onto the 1325 on the north bank, the side the hill comes down, so the
 * meadow loop is what lets the course keep the stream jump and still go on round the village.
 * Distances on this route rise from the start (`COURSE.start`) to home (`COURSE.home`).
 */

type Point = [number, number];

// The stream crossing: both passes run along one straight line over the bridge, so the ramps drawn for the
// first pass serve the second as well. `along` points north (up the hill), `across` to the east.
const streamCentre = eggRoute.coord(362).position;
const northward = eggRoute.coord(362).tangent.setY(0).normalize();
const eastward = new Vector3(northward.z, 0, -northward.x);
if (eastward.x < 0) eastward.negate();
/** A point by the bridge: `u` metres north along the road, `v` metres east of it. */
const local = (u: number, v = 0): Point => [
  +(streamCentre.x + northward.x * u + eastward.x * v).toFixed(2),
  +(streamCentre.z + northward.z * u + eastward.z * v).toFixed(2),
];

/** The meadow loop, a balloon on the stem over the bridge: out on the west side, round, back on the east. */
const LOOP_CENTRE = -31;
const LOOP_RADIUS = 6.8;
const loopPoint = (degrees: number): Point => {
  const angle = MathUtils.degToRad(degrees);
  return local(LOOP_CENTRE + LOOP_RADIUS * Math.cos(angle), LOOP_RADIUS * Math.sin(angle));
};

/**
 * The sledding hill is steeper than the real one: the climb up to grandma's (south of the stream) rises
 * SLED_HILL_STEEPNESS times as much. The north of the village keeps its real height, so the dogs don't haul uphill.
 */
export const SLED_HILL_STEEPNESS = 2.5;
export const sledTerrain = (z: number) => villageTerrain(z) + (SLED_HILL_STEEPNESS - 1) * 12 * MathUtils.smoothstep(z, 338, 478);

const hill = eggRoutePoints.slice(12).reverse();
const overTheStream: Point[] = [local(17), local(8.5), local(-8.5), local(-17)];
const meadowLoop: Point[] = [local(-22.5, -2.6), loopPoint(-62), loopPoint(-110), loopPoint(-155), loopPoint(155), loopPoint(110), loopPoint(62), local(-22.5, 2.6)];
const backOverTheStream: Point[] = [local(-17), local(-8.5), local(8.5), local(15, 1.8)];
// From the bridge onto the 1325 and round the village as the circuit goes (its points after the turn).
const circuitTurn = circuitRoute.coord(circuitMarks.turn).position;
const village: Point[] = [[72, 261.2], [80, 264.2], [105.2, 271.8], [160.5, 299.4], [215.9, 328.2], [266.5, 354.5], [285.0, 289.5], [301.7, 239.7], [315.5, 189.9], [332.1, 134.5], [287.8, 84.7], [249.1, 51.5], [218.6, 26.6], [188.2, 2.8], [167.2, 18.3], [146.7, 34.9], [130.1, 57.0], [117.3, 76.4], [108.5, 86.5], [98.5, 80.5], ...eggRoutePoints.slice(0, 5).reverse()];

const coursePoints: Point[] = [...hill, ...overTheStream, ...meadowLoop, ...backOverTheStream, ...village];

/** The course with a provisional width (the marks below are needed to shape the real one). */
const draft = new Route(coursePoints, [[0, 4]], [], [], sledTerrain);
/** `Route.distanceOf`, then refined to a few centimetres. */
const near = (route: Route, x: number, z: number, from: number, to: number) => {
  const rough = route.distanceOf(x, z, from, to);
  let best = rough,
    bestDistance = Infinity;
  for (let s = rough - 0.6; s <= rough + 0.6; s += 0.02) {
    const p = route.curve.getPointAt(MathUtils.clamp(s / route.length, 0, 1));
    const distance = (p.x - x) ** 2 + (p.z - z) ** 2;
    if (distance < bestDistance) {
      bestDistance = distance;
      best = s;
    }
  }
  return best;
};

const marks = (route: Route) => {
  const loop = near(route, ...loopPoint(180), 300, 500);
  const at = (x: number, z: number, from: number, to = route.length) => near(route, x, z, from, to);
  const streamOut = at(streamCentre.x, streamCentre.z, loop - 80, loop);
  const streamBack = at(streamCentre.x, streamCentre.z, loop, loop + 80);
  const turn = at(circuitTurn.x, circuitTurn.z, streamBack, streamBack + 60);
  // The circuit's own points after the turn are the course's: one offset maps one onto the other.
  const shared = circuitRoute.coord(circuitMarks.view2).position;
  const offset = at(shared.x, shared.z, turn + 100) - circuitMarks.view2;
  // The egg route runs the other way on the hill: course distance = eggBase − egg distance.
  const eggPoint = eggRoute.coord(600).position;
  const eggBase = at(eggPoint.x, eggPoint.z, 0, streamOut) + 600;
  return { loop, streamOut, streamBack, turn, offset, eggBase };
};
const d = marks(draft);

/** The course's road: the egg route's widths on the hill, roomy on the meadow, the circuit's round the village. */
const lanes: [number, number][] = [
  [0, 3.35],
  [d.eggBase - 600, 3.35],
  [d.eggBase - 575, 3.65],
  [d.eggBase - 392, 3.65],
  [d.streamOut - 12, 4.4],
  [d.streamOut + 14, 4.6],
  [d.streamBack - 14, 4.6],
  [d.streamBack + 9, 4.2],
  [d.turn + 12, 3.4],
  [circuitMarks.view2 + d.offset - 10, 3.4],
  [circuitMarks.view2 + d.offset + 12, 3.1],
  [circuitMarks.bend + d.offset - 14, 3.1],
  [circuitMarks.bend + d.offset + 6, 4.7],
];

export const sledCourse = new Route(coursePoints, lanes, [], [], sledTerrain);

const m = marks(sledCourse);
/** Course distance of a point on the egg route's hill (egg distance `s`). */
export const fromEgg = (s: number) => m.eggBase - s;
/** Course distance of a point on the circuit after the turn onto the 1325 (circuit distance `s`). */
export const fromCircuit = (s: number) => s + m.offset;
/** Course distance of the point nearest to world (x, z), searched between `from` and `to`. */
export const courseAt = (x: number, z: number, from = 0, to = sledCourse.length) => sledCourse.distanceOf(x, z, from, to);

/** Materská škola Dolné Otrokovce, on the map at about (292, 262) m. */
const nursery = fromCircuit(circuitRoute.distanceOf(292.3, 262.5, circuitMarks.view2, circuitMarks.view3));
/** Harry's house, no. 185, on the way home (src/houses/buildings.json). */
const harryHouse = { x: -32.52, z: 30.43, yaw: 2.6686 };

/** Key places of the course, as distances along it. */
export const COURSE = {
  /** Grandmother's gate. */
  start: fromEgg(719),
  slopeTop: fromEgg(615),
  fork: fromEgg(577),
  slopeBottom: fromEgg(470),
  /** The jump over the stream, southwards (sleds alone). */
  streamOut: m.streamOut,
  /** Where the sleds stop on the meadow and the dogs are hitched, where the loop round the meadow begins. */
  hitch: m.streamOut + 21,
  /** The far end of the meadow loop. */
  loop: m.loop,
  /** The jump back over the stream, northwards, with the dogs. */
  streamBack: m.streamBack,
  /** Onto the 1325 (Pohľad 1). */
  turn: m.turn,
  view2: fromCircuit(circuitMarks.view2),
  nursery,
  view3: fromCircuit(circuitMarks.view3),
  view4: fromCircuit(circuitMarks.view4),
  /** The church stands up the side street at the bend (132.8, 26.6). */
  church: courseAt(132.8, 26.6, fromCircuit(circuitMarks.view4), fromCircuit(circuitMarks.bend)),
  bend: fromCircuit(circuitMarks.bend),
  harry: 0,
  /** Home, no. 130: the finish. */
  home: fromCircuit(circuitMarks.home),
};
COURSE.harry = courseAt(harryHouse.x, harryHouse.z, COURSE.bend, COURSE.home);
export { harryHouse };

sledCourse.moats.push({ at: COURSE.streamOut, gap: 6.8 }, { at: COURSE.streamBack, gap: 6.8 });
sledCourse.landmarks.push(...([
  { kind: 'grandmother', at: COURSE.start, side: -1 },
  { kind: 'notice', at: fromEgg(695), side: -1 },
  { kind: 'fork', at: fromEgg(577), side: -1 },
  { kind: 'fence', at: fromEgg(515), side: -1 },
  { kind: 'bridge', at: COURSE.streamOut, side: 1 },
  { kind: 'church', at: COURSE.church, side: 1, place: [132.8, 26.6, -0.39] },
  { kind: 'hall', at: COURSE.home - 34, side: 1 },
  { kind: 'home', at: COURSE.home, side: 1 },
] satisfies Landmark[]));

// Ice on the hill where the egg route has it (the lane flips with the direction), and the circuit's after the turn.
icePatches.set(sledCourse, [
  ...(icePatches.get(eggRoute) ?? []).filter((patch) => patch.at > 400).map((patch) => ({ ...patch, at: fromEgg(patch.at), lane: -patch.lane })),
  ...(icePatches.get(circuitRoute) ?? []).filter((patch) => patch.at > circuitMarks.turn).map((patch) => ({ ...patch, at: fromCircuit(patch.at) })),
]);
