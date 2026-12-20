import { Group, MathUtils, Mesh, MeshStandardMaterial, Vector3 } from 'three';
import { box, drum, oval } from '../art';
import type { Track } from './tracks';
import { trackSign } from './tracks';

/** How often a two-player race has a barrier: every race (the minigame at it is random). */
export const BARRIER_CHANCE = 1;
/** The first one at the barrier waits this long for the other; if they are later, it simply opens. */
export const BARRIER_WAIT = 4;
/** Karts stop this far before the barrier. */
const STOP_GAP = 1.8;

/**
 * Picks a spot about halfway along the track that is clear of the stream, hazards, weapon boxes and
 * obstacles, or null if there is none.
 */
export function barrierSpot(track: Track): number | null {
  const sign = trackSign(track);
  const length = Math.abs(track.finish - track.start);
  const busy: [number, number][] = [
    ...track.route.moats.map((moat) => [moat.at - 30, moat.at + 30] as [number, number]),
    ...track.hazards.map((hazard) => [hazard.at - 15, hazard.at + 15] as [number, number]),
    ...track.weaponBoxes.map((row) => [row.at - 10, row.at + 10] as [number, number]),
    ...(track.obstacles ?? []).map((spec): [number, number] => {
      if ('at' in spec) return [spec.at - 25 - ('length' in spec ? spec.length : 0), spec.at + 25 + ('length' in spec ? spec.length : 0)];
      return [Math.min(spec.from, spec.to) - 25, Math.max(spec.from, spec.to) + 25];
    }),
  ];
  const clear: number[] = [];
  for (let d = length * 0.38; d < length * 0.66; d += 5) {
    const at = track.start + sign * d;
    if (!busy.some(([from, to]) => at >= from && at <= to)) clear.push(at);
  }
  return clear.length ? clear[Math.floor(Math.random() * clear.length)] : null;
}

/** One arm of the barrier, from a post at the road's edge to the middle. */
type Arm = { pivot: Group; side: -1 | 1; lift: number; target: number };

/**
 * A level-crossing barrier across the road: two striped arms that meet in the middle, each on its own post
 * with a crank. The group's local −z points along the race; x runs across the road, left to right as the
 * racers see it. The barrier stands at z = 0; the minigames play before it, at positive z.
 */
export class Barrier {
  readonly group = new Group();
  readonly at: number;
  readonly stopAt: number;
  readonly halfWidth: number;
  readonly arms: Arm[] = [];
  /** A crank handle on each post, for the crank race; index 0 on the left. */
  readonly cranks: Group[] = [];
  private readonly lamps: Mesh[] = [];
  private readonly lampOn = new MeshStandardMaterial({ color: 0xff3b2f, emissive: 0xff2010, emissiveIntensity: 2.2 });
  private readonly lampOff = new MeshStandardMaterial({ color: 0x5a1a16, roughness: 0.5 });
  /** Race time each racer reached the barrier, by index. */
  readonly arrived: (number | null)[] = [null, null];
  state: 'down' | 'busy' | 'up' = 'down';

  constructor(readonly track: Track, at: number) {
    this.at = at;
    const sign = trackSign(track);
    this.stopAt = at - sign * STOP_GAP;
    const point = track.route.coord(at);
    this.group.position.copy(point.position);
    // Local +z faces back towards the coming racers (and the minigame's camera).
    this.group.rotation.y = point.yaw + (sign < 0 ? 0 : Math.PI);
    this.halfWidth = track.route.halfWidth(at);
    const post = this.halfWidth + 0.35;
    for (const side of [-1, 1] as const) {
      const x = side * post;
      box(this.group, 0xe9e4d8, x, 0.55, 0, 0.16, 1.1, 0.16);
      box(this.group, 0x2c2c2c, x, 0.04, 0, 0.34, 0.08, 0.34);
      // The warning light on top of the post.
      oval(this.group, 0x222222, x, 1.22, 0.05, 0.09, 0.09, 0.06);
      const lamp = oval(this.group, this.lampOff, x, 1.22, 0.1, 0.06, 0.06, 0.02);
      this.lamps.push(lamp);
      // The crank on the post's road side, facing the camera.
      const crank = new Group();
      crank.position.set(x - side * 0.12, 0.85, 0.12);
      drum(crank, 0x4a4a4a, 0, 0, 0.03, 0.05, 0.06).rotation.x = Math.PI / 2;
      box(crank, 0x8a8a8a, 0, 0.09, 0.07, 0.03, 0.18, 0.03);
      drum(crank, 0xd23a2a, 0, 0.17, 0.12, 0.022, 0.1).rotation.x = Math.PI / 2;
      this.group.add(crank);
      this.cranks.push(crank);
      // The arm: red and white stripes from the post to the middle, with a counterweight behind.
      const pivot = new Group();
      pivot.position.set(x, 0.95, 0);
      this.group.add(pivot);
      const length = post + 0.05;
      const stripes = 7;
      for (let i = 0; i < stripes; i++) {
        const along = (i + 0.5) * (length / stripes);
        box(pivot, i % 2 ? 0xffffff : 0xd8262b, -side * along, 0, 0, length / stripes + 0.002, 0.09, 0.07);
      }
      box(pivot, 0x3a3a3a, side * 0.28, 0, 0, 0.36, 0.16, 0.12);
      this.arms.push({ pivot, side, lift: 0, target: 0 });
    }
    this.group.traverse((part) => {
      if (part instanceof Mesh) part.castShadow = true;
    });
  }

  /** Has the racer at `at` (and `sign`) reached the stop line? */
  reached(at: number) {
    return (at - this.stopAt) * trackSign(this.track) >= -0.4;
  }

  /** Keeps a kart from passing the barrier while it is down. */
  restrain(kart: { at: number; speed: number; sign: number }) {
    if (this.state === 'up') return false;
    if ((kart.at - this.stopAt) * kart.sign <= 0) return false;
    kart.at = this.stopAt;
    const stopped = kart.speed > 1;
    kart.speed = 0;
    return stopped;
  }

  /** Lifts each arm towards `lift` (0 down, 1 up) and blinks the lights while it is down. */
  update(dt: number, clock: number) {
    for (const arm of this.arms) {
      arm.lift = MathUtils.damp(arm.lift, this.state === 'up' ? 1 : arm.target, 5, dt);
      arm.pivot.rotation.z = -arm.side * 1.35 * MathUtils.smoothstep(arm.lift, 0, 1);
    }
    const blink = this.state !== 'up' && Math.floor(clock * 2.5) % 2 === 0;
    for (const [i, lamp] of this.lamps.entries()) {
      lamp.material = (i === 0 ? blink : !blink && this.state !== 'up') ? this.lampOn : this.lampOff;
    }
  }

  /** Which way lanes run along the barrier's x: +1 if lane +1 is at x = +1. */
  private laneSign = 0;

  /** The road's height at a point in the barrier's space, relative to the barrier's foot. */
  groundAt(x: number, z: number) {
    const route = this.track.route;
    const at = this.at - trackSign(this.track) * z;
    if (!this.laneSign) {
      const right = this.toWorld(1, 0, 0);
      const plus = route.coord(this.at, 1).position;
      const minus = route.coord(this.at, -1).position;
      this.laneSign = plus.distanceTo(right) <= minus.distanceTo(right) ? 1 : -1;
    }
    return route.coord(at, this.laneSign * x).position.y - this.group.position.y;
  }

  /** A point in the barrier's space, in world space. */
  toWorld(x: number, y: number, z: number) {
    this.group.updateMatrixWorld(true);
    return this.group.localToWorld(new Vector3(x, y, z));
  }
}
