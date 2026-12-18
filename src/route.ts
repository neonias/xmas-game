import { CatmullRomCurve3, MathUtils, Vector3 } from 'three';

export type Leg = 'outbound' | 'delivery' | 'eggs' | 'eggs-return' | 'neighbor';
export type Hazard = { kind: 'pothole' | 'tree'; at: number; lane: number; width: number };
export type Moat = { at: number; gap: number };
export type Coin = { id: string; at: number; lane: number };
export type LandmarkKind =
  'home' | 'hubert' | 'grandmother' | 'church' | 'hall' | 'bridge' | 'fence' | 'fork' | 'notice';
export type Landmark = { kind: LandmarkKind; at: number; side: number };
type Point = [x: number, z: number];

export class Route {
  readonly curve: CatmullRomCurve3;
  readonly length: number;
  constructor(
    points: Point[],
    readonly lanes: readonly [number, number][],
    readonly landmarks: Landmark[],
    readonly moats: Moat[],
    readonly terrainHeight: (z: number) => number = () => 0,
  ) {
    this.curve = new CatmullRomCurve3(points.map(([x, z]) => new Vector3(x, 0, z)));
    this.curve.arcLengthDivisions = 1600;
    this.curve.updateArcLengths();
    this.length = this.curve.getLength();
  }
  coord(at: number, lane = 0, elevation = 0) {
    const t = MathUtils.clamp(at / this.length, 0, 1);
    const center = this.curve.getPointAt(t);
    const tangent = this.curve.getTangentAt(t);
    const side = new Vector3(tangent.z, 0, -tangent.x);
    center.addScaledVector(side, lane);
    center.y = this.terrainHeight(center.z) + elevation;
    return { position: center, tangent, side, yaw: Math.atan2(tangent.x, tangent.z) };
  }
  elevation(at: number) {
    return this.coord(at).position.y;
  }
  grade(at: number) {
    return (this.elevation(at + 0.6) - this.elevation(at - 0.6)) / 1.2;
  }
  halfWidth(at: number) {
    for (let i = 1; i < this.lanes.length; i++) {
      const [next, width] = this.lanes[i];
      if (at <= next) {
        const [prev, prevWidth] = this.lanes[i - 1];
        return MathUtils.lerp(prevWidth, width, MathUtils.smoothstep(at, prev, next));
      }
    }
    return this.lanes.at(-1)![1];
  }
}

export const pizzaRoute = new Route(
  [
    [0, -18],
    [0, 55],
    [8, 118],
    [-8, 184],
    [-31, 243],
    [-27, 303],
    [8, 369],
    [39, 434],
    [34, 500],
    [22, 553],
    [22, 593],
  ],
  [
    [0, 4.7],
    [155, 4.7],
    [245, 5.2],
    [450, 5.2],
    [550, 4.8],
  ],
  [
    { kind: 'home', at: 18, side: -1 },
    { kind: 'hubert', at: 563, side: 1 },
  ],
  [{ at: 302, gap: 7.6 }],
);

export const fuelStation = { at: 213, lane: -9.35, reserveEnd: 231, entry: 189, exit: 239 };
export const neighborStop = { at: 18.5, lane: 5.38 };
export const sisterStop = { at: 20, lane: -4.24 };

export function fuelTurnout(at: number) {
  const { entry, exit } = fuelStation;
  return 5.3 * MathUtils.smoothstep(at, entry, 205) * (1 - MathUtils.smoothstep(at, 224, exit));
}

// The second route compresses the ten reference views into connected drivable sections.
export const eggRoute = new Route(
  [
    [0, -18],
    [0, 42],
    [6, 105],
    [28, 161],
    [34, 214],
    [11, 265],
    [-7, 324],
    [-13, 374],
    [1, 415],
    [25, 452],
    [30, 504],
    [45, 535],
    [79, 566],
    [90, 618],
    [90, 660],
  ],
  [
    [0, 4.7],
    [295, 4.7],
    [354, 3.65],
    [461, 3.65],
    [527, 3.35],
    [600, 3.35],
  ],
  [
    { kind: 'home', at: 18, side: -1 },
    { kind: 'church', at: 95, side: 1 },
    { kind: 'hall', at: 160, side: -1 },
    { kind: 'bridge', at: 295, side: 1 },
    { kind: 'fence', at: 404, side: 1 },
    { kind: 'fork', at: 472, side: 1 },
    { kind: 'notice', at: 617, side: 1 },
    { kind: 'grandmother', at: 692, side: 1 },
  ],
  [
    { at: 258, gap: 6.8 },
    { at: 555, gap: 7 },
  ],
  (z) => 11 * MathUtils.smoothstep(z, 532, 648),
);

export const pizzaCoins: Coin[] = [
  [39, 0],
  [59, 0],
  [81, 0],
  [107, 1.6],
  [129, 1.6],
  [152, 1.6],
  [175, -0.7],
  [199, -0.7],
  [227, -1.65],
  [248, -1.65],
  [272, 0],
  [338, 0],
  [364, 0],
  [387, 1.65],
  [410, 1.65],
  [437, -1.4],
  [460, -1.4],
  [489, 0],
  [512, 0],
  [534, 0],
].map(([at, lane], index) => ({ id: `pizza-${index}`, at, lane }));

export const legPlan: Record<Leg, { route: Route; start: number; finish: number; hazards: Hazard[] }> = {
  neighbor: { route: eggRoute, start: 18, finish: neighborStop.at, hazards: [] },
  outbound: {
    route: pizzaRoute,
    start: 18,
    finish: 563,
    hazards: [
      { kind: 'pothole', at: 94, lane: -2.7, width: 0.92 },
      { kind: 'tree', at: 182, lane: -2.85, width: 1.55 },
      { kind: 'pothole', at: 257, lane: 2.55, width: 1 },
      { kind: 'tree', at: 372, lane: -2.9, width: 1.55 },
      { kind: 'pothole', at: 421, lane: -0.15, width: 0.82 },
      { kind: 'tree', at: 505, lane: 2.9, width: 1.6 },
    ],
  },
  delivery: {
    route: pizzaRoute,
    start: 563,
    finish: 18,
    hazards: [
      { kind: 'tree', at: 499, lane: -2.9, width: 1.6 },
      { kind: 'pothole', at: 458, lane: 0.25, width: 0.8 },
      { kind: 'pothole', at: 398, lane: -2.9, width: 0.92 },
      { kind: 'tree', at: 353, lane: 2.95, width: 1.65 },
      { kind: 'pothole', at: 218, lane: 2.5, width: 1 },
      { kind: 'tree', at: 160, lane: -2.8, width: 1.55 },
      { kind: 'pothole', at: 91, lane: -0.7, width: 0.82 },
    ],
  },
  eggs: {
    route: eggRoute,
    start: 18,
    finish: 692,
    hazards: [
      { kind: 'pothole', at: 72, lane: 1.9, width: 0.82 },
      { kind: 'tree', at: 127, lane: -2.8, width: 1.55 },
      { kind: 'pothole', at: 183, lane: -0.8, width: 0.76 },
      { kind: 'tree', at: 220, lane: 2.75, width: 1.55 },
      { kind: 'pothole', at: 330, lane: 1.7, width: 0.63 },
      { kind: 'tree', at: 392, lane: -2.4, width: 1.25 },
      { kind: 'pothole', at: 455, lane: 0.95, width: 0.67 },
      { kind: 'tree', at: 508, lane: 2.3, width: 1.18 },
      { kind: 'pothole', at: 604, lane: -1.55, width: 0.75 },
      { kind: 'tree', at: 656, lane: -2.2, width: 1.2 },
    ],
  },
  'eggs-return': {
    route: eggRoute,
    start: 692,
    finish: 18,
    hazards: [
      { kind: 'pothole', at: 648, lane: 1.65, width: 0.7 },
      { kind: 'tree', at: 594, lane: 2.2, width: 1.25 },
      { kind: 'pothole', at: 522, lane: -1.55, width: 0.72 },
      { kind: 'tree', at: 475, lane: -2.35, width: 1.3 },
      { kind: 'pothole', at: 410, lane: 0.6, width: 0.65 },
      { kind: 'tree', at: 348, lane: 2.45, width: 1.3 },
      { kind: 'pothole', at: 306, lane: -1.75, width: 0.74 },
      { kind: 'tree', at: 203, lane: -2.75, width: 1.45 },
      { kind: 'pothole', at: 145, lane: 2.3, width: 0.75 },
      { kind: 'tree', at: 92, lane: 2.85, width: 1.55 },
    ],
  },
};

export const TREE_FALL_DISTANCE = 36;
export const RAMP_LENGTH = 5.8;
export const RAMP_HEIGHT = 1.05;
export const RAMP_HALF_WIDTH = 1.35;
export const direction = (leg: Leg) => (leg === 'delivery' || leg === 'eggs-return' ? -1 : 1);

export function rampProgress(moat: Moat, at: number, sign: number) {
  const lip = moat.at - (sign * moat.gap) / 2;
  return 1 + ((at - lip) * sign) / RAMP_LENGTH;
}

// Ice only appears in the Christmas theme. Each patch sits well clear of hazards,
// ramps and the start and finish of both directions, so it can be read and avoided.
export type IcePatch = { at: number; lane: number; length: number; halfWidth: number; push: number };
export const icePatches = new Map<Route, IcePatch[]>([
  [
    pizzaRoute,
    [
      { at: 60, lane: -1.6, length: 6, halfWidth: 1.0, push: 1 },
      { at: 128, lane: -1.2, length: 6.5, halfWidth: 1.1, push: 1 },
      // The only coin on ice: a small risk for a reward.
      { at: 337, lane: -0.3, length: 6, halfWidth: 1.2, push: -1 },
      { at: 440, lane: 1.7, length: 6, halfWidth: 1.15, push: -1 },
      { at: 538, lane: 2.0, length: 6.5, halfWidth: 1.0, push: -1 },
    ],
  ],
  [
    eggRoute,
    [
      { at: 110, lane: 1.1, length: 6, halfWidth: 1.15, push: -1 },
      { at: 164, lane: -1.3, length: 6.5, halfWidth: 1.2, push: 1 },
      { at: 370, lane: 0.8, length: 5.5, halfWidth: 1.05, push: -1 },
      { at: 432, lane: -0.9, length: 5.5, halfWidth: 1.05, push: 1 },
      { at: 491, lane: 0.6, length: 5.5, halfWidth: 1.0, push: -1 },
      { at: 626, lane: 0, length: 5.5, halfWidth: 1.0, push: 1 },
    ],
  ],
]);

export function iceAt(route: Route, at: number, lane: number) {
  return icePatches.get(route)?.find(
    (patch) => Math.abs(at - patch.at) < patch.length / 2 && Math.abs(lane - patch.lane) < patch.halfWidth,
  );
}
