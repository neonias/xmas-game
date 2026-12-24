import { COURSE, courseAt } from './sled-course';

/**
 * Where the rows of Christmas presents stand on the sled course (Sánkovačka z kopca): world (x, z) points on the
 * road, resolved to course distances when the course loads, so they stay put if the course is reshaped.
 * Each row is three presents across the road; the hill's road is wider than the village's.
 */
const HILL: [number, number][] = [
  [-57.8, 490.5], // by grandmother's, before the first trees
  [-4.0, 465.1], // above the fork
  [11.2, 369.2], // below the Kasans', before the hump
  [39.4, 301.8], // the foot of the hill, before the stream
];
const VILLAGE: [number, number][] = [
  [162.0, 300.2], // after the turn onto the 1325
  [228.8, 336.3], // towards Pohľad 2
  [281.9, 303.3], // past the paint works
  [297.1, 93.1], // past Pohľad 3
  [251.8, 53.8],
  [152.7, 29.4], // by the church
  [84.8, 68.6], // the bend by the bus stop
  [-5.4, 25.2], // the last stretch home
];

const hillLanes = [-1.6, 0, 1.6];
const villageLanes = [-1.4, 0, 1.4];

export const giftRows: { at: number; lanes: number[] }[] = [
  ...HILL.map(([x, z]) => ({ at: courseAt(x, z, COURSE.start, COURSE.streamOut), lanes: hillLanes })),
  ...VILLAGE.map(([x, z]) => ({ at: courseAt(x, z, COURSE.turn, COURSE.home), lanes: villageLanes })),
];
