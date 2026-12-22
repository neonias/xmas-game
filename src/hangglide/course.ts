import { MathUtils, Vector3 } from 'three';

/**
 * The flight's path from the hill to the home in Dolné Otrokovce. Everything along it is measured by
 * `s`, the distance along the path (metres), `u`, the distance to the right of its middle, and the
 * height `y`. The path runs roughly along +z.
 */

/** Height of the hilltop the flight starts from. */
export const HILL = 260;
/** Where they stand on the hill before the run, and the edge they take off from (s = 0). */
export const STAND_S = -30;
export const CAVE_START = 2230;
export const CAVE_END = 2600;
/** The canyon opens into the valley between these two. */
export const OPEN_FROM = 2880;
export const OPEN_TO = 3070;
/** The target in front of the home, on the valley floor (y = 0). */
export const TARGET_S = 3320;
/**
 * Where a ridge splits the canyon in two: the old way on the left, Harry's branch on the right. Both are
 * as long, and they meet again at the end.
 */
export const SPLIT_FROM = 560;
export const SPLIT_TO = 1150;
/** Half the width of the ridge between the two branches, and where its middle is (right of the path). */
export const RIDGE = 9;
export const RIDGE_U = 16;
export const TARGET_RADIUS = 9;
/** Where the scenery starts and ends. */
export const S_MIN = -170;
export const S_MAX = 3800;

/** Where each part of the flight begins (the phases follow these, not the clock). */
export const MARKS = {
  cableCar: 300,
  laundry: 480,
  avalanche: 1260,
  obstacles: 1160,
  breakdown: 1360,
  approach: 2105,
  wind: CAVE_END + 15,
  sleigh: 2690,
  snap: 2780,
  low: 2950,
};

const smooth = MathUtils.smoothstep;

/** The valley's descent: the canyon floor without the cliff at the start or the cave. */
function slope(s: number) {
  return MathUtils.lerp(HILL - 45, 0, smooth(s, 80, OPEN_TO));
}

/** How far the path swings to the side here. */
function swing(s: number) {
  if (s <= 0) return 0;
  const amount = smooth(s, 0, 160) * (1 - smooth(s, OPEN_FROM - 100, OPEN_TO - 10)) * (1 - 0.65 * caveShare(s, 60)) * (1 - 0.7 * splitShare(s));
  return amount * (38 * Math.sin(s / 230) + 12 * Math.sin(s / 83));
}

/** 1 where the ridge stands to its full height, 0 where there is none. */
export function ridgeRise(s: number) {
  return smooth(s, SPLIT_FROM + 20, SPLIT_FROM + 80) * (1 - smooth(s, SPLIT_TO - 70, SPLIT_TO - 10));
}

/** 1 where the canyon is wide enough for two branches. */
export function splitShare(s: number) {
  return smooth(s, SPLIT_FROM - 60, SPLIT_FROM + 20) * (1 - smooth(s, SPLIT_TO - 20, SPLIT_TO + 50));
}

/** The top of the ridge between the branches, or -Infinity where there is none. */
export function ridgeTop(s: number) {
  const rise = ridgeRise(s);
  if (rise <= 0) return -Infinity;
  return MathUtils.lerp(floorY(s), rimY(s) + 3, rise);
}

/** 1 inside the cave, falling to 0 over `edge` metres outside it. */
export function caveShare(s: number, edge = 30) {
  return smooth(s, CAVE_START - edge, CAVE_START) * (1 - smooth(s, CAVE_END, CAVE_END + edge));
}

export function inCave(s: number) {
  return s >= CAVE_START && s <= CAVE_END;
}

/** The ground in the middle of the canyon. */
export function floorY(s: number) {
  if (s <= 0) return HILL;
  const valley = slope(s) + caveShare(s) * 10;
  return MathUtils.lerp(HILL, valley, smooth(s, 0, 55));
}

/** The middle of the flying corridor: where the gliders go when nobody steers up or down. */
export function baseY(s: number) {
  if (s <= 0) return HILL + 1;
  return slope(s) + 20;
}

/** The top of the canyon walls. */
export function rimY(s: number) {
  const canyon = slope(s) + 50 + 30 * (1 - smooth(s, 0, 320));
  if (s <= 0) return HILL + 34;
  return MathUtils.lerp(canyon, slope(s) + 1, smooth(s, OPEN_FROM, OPEN_TO));
}

/** The cave's ceiling; far above everything outside it. */
export function ceilingY(s: number) {
  return inCave(s) ? baseY(s) + 10 : Infinity;
}

/** Half the canyon's width. */
export function halfWidth(s: number) {
  if (s <= 0) return 26;
  let w = 30 + 7 * Math.sin(s / 140);
  // Narrowing towards the cave, and the cave itself.
  w = MathUtils.lerp(w, 17, smooth(s, CAVE_START - 140, CAVE_START - 20) * (1 - smooth(s, CAVE_END, CAVE_END + 70)));
  w = MathUtils.lerp(w, 12, caveShare(s, 20));
  w = MathUtils.lerp(w, 64, splitShare(s));
  return MathUtils.lerp(w, 280, smooth(s, OPEN_FROM, OPEN_TO));
}

export function centerX(s: number) {
  return swing(s);
}

/** The direction of the path at s, flat. */
export function tangent(s: number, out = new Vector3()) {
  return out.set(swing(s + 1) - swing(s - 1), 0, 2).normalize();
}

/** To the right of the path, flat. */
export function right(s: number, out = new Vector3()) {
  const t = tangent(s);
  return out.set(-t.z, 0, t.x);
}

/** The heading (as `Jumper.heading`) of the path at s. */
export function headingAt(s: number) {
  const t = tangent(s);
  return Math.atan2(t.x, t.z);
}

/** The world point at s, u to the right, at height y. */
export function point(s: number, u: number, y: number, out = new Vector3()) {
  const r = right(s);
  return out.set(centerX(s) + r.x * u, y, s + r.z * u);
}

/** The range of u and of the height over `baseY` that a glider may fly in at s. */
export function bounds(s: number) {
  const base = baseY(s);
  const w = halfWidth(s);
  const top = Math.min(rimY(s) - base - 4, ceilingY(s) - base - 2.6, 45);
  return {
    u: Math.max(3, w - 4.6),
    low: floorY(s) - base + 2.6,
    high: top,
  };
}

export const TARGET = point(TARGET_S, 0, 0);
