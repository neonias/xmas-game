import { circuitMarks, legPlan } from '../route';
import type { Track } from '../versus/tracks';
import { COURSE, fromCircuit, fromEgg, sledCourse } from './sled-course';

/**
 * Landmarks of the downhill run, by distance along the sled course (./sled-course.ts; the numbers rise from
 * grandmother's gate towards home). The terrain is the real, mild village hill: flat by grandmother's,
 * about 12 m down between `slopeTop` and `slopeBottom`, then flat again to the stream.
 */
export const SLED_HILL = {
  /** Grandmother's gate: the start. */
  start: COURSE.start,
  /** Where the road starts to fall. */
  slopeTop: COURSE.slopeTop,
  /** The fork on the way down. */
  fork: COURSE.fork,
  /** The foot of the hill. */
  slopeBottom: COURSE.slopeBottom,
  /** The old bridge over the stream, with the jump ramp. */
  stream: COURSE.streamOut,
  /** The end of the downhill: on the meadow past the stream the sleds stop and the dogs are hitched (./dog-team.ts). */
  finish: COURSE.hitch,
} as const;

const boxLanes = [-1.6, 0, 1.6];
const narrowLanes = [-1.4, 0, 1.4];
const { turn, view2, view3, view4 } = circuitMarks;

/**
 * "Sánkovačka z kopca": down the hill on sleds, over the stream, the dogs hitched on the meadow, and round the
 * village behind the dog teams to home. Obstacles on the hill live in ./hill-obstacles.ts, the dogs and the
 * village twists in ./dog-team.ts and ./dog-run.ts; the village's usual race obstacles come from the circuit.
 */
export const sledTrack: Track = {
  id: 'sled-hill',
  name: 'Sánkovačka z kopca',
  description: 'Od babkinej brány dolu kopcom, skokom cez potok, so psím záprahom okolo dediny až domov.',
  route: sledCourse,
  scenery: 'sled',
  vehicles: 'sled',
  theme: 'winter',
  start: COURSE.start,
  finish: COURSE.home,
  hazards: [
    // The race's hidden holes and falling trees on the hill (the lane flips with the direction)…
    ...legPlan['eggs-return'].hazards
      .filter((hazard) => hazard.at < 700 && hazard.at > 400)
      .map((hazard) => ({ ...hazard, at: fromEgg(hazard.at), lane: -hazard.lane })),
    // …and holes in the snow round the village (no fallen trees: the dogs would run through them).
    ...[
      { at: turn + 55, lane: -1.2, width: 0.7 },
      { at: view2 + 28, lane: 1.1, width: 0.65 },
      { at: view3 + 150, lane: -0.9, width: 0.65 },
      { at: view4 + 70, lane: 0.8, width: 0.65 },
    ].map((hole) => ({ kind: 'pothole' as const, ...hole, at: fromCircuit(hole.at) })),
  ],
  weaponBoxes: [
    { at: fromEgg(668), lanes: boxLanes },
    { at: fromEgg(430), lanes: boxLanes },
    { at: fromCircuit(turn + 105), lanes: narrowLanes },
    { at: fromCircuit(view2 + 55), lanes: narrowLanes },
    { at: fromCircuit(view3 + 55), lanes: narrowLanes },
    { at: fromCircuit(view4 + 45), lanes: narrowLanes },
  ],
  // The village's own: as on „Kolečko okolo dediny“ (src/versus/tracks.ts), without the roadworks south of the stream.
  obstacles: [
    { kind: 'tractor', from: fromCircuit(turn + 25), to: fromCircuit(view2 - 22), speed: 4.5 },
    { kind: 'hay', from: fromCircuit(view2 + 35), to: fromCircuit(view3 - 62), startAt: fromCircuit(turn), waitsFor: 0, side: 1 },
    { kind: 'hay', from: fromCircuit(view2 + 35), to: fromCircuit(view3 - 62), startAt: fromCircuit(turn), waitsFor: 1, side: -1 },
    { kind: 'geese', at: COURSE.nursery },
    { kind: 'cow', at: fromCircuit(view3 - 40), side: 1, waitsFor: 0 },
    { kind: 'cow', at: fromCircuit(view3 - 24), side: -1, waitsFor: 1 },
    { kind: 'postwoman', from: fromCircuit(view3 + 18), to: fromCircuit(view4 - 15), startAt: fromCircuit(view3 - 60) },
    { kind: 'dog', at: fromCircuit(view3 + 62), side: 1 },
    { kind: 'granny', at: fromCircuit(view4 + 95), side: -1 },
  ],
};
