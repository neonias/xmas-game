import { MathUtils } from 'three';
import type { RacerInput } from '../versus/devices';
import type { SledPhysics } from './sled-physics';
import type { SledStats } from './sleds/types';

/** Seconds of sliding (at the sled's own rate) to reach the blue, orange and purple sparks. */
export const DRIFT_LEVELS = [0.45, 1.2, 2.2] as const;
/** The mini-turbo on letting go, per level: top speed × multiplier for seconds (accel = (m − 1)·40 m/s²). */
const TURBO = [
  { multiplier: 1.06, seconds: 0.5 },
  { multiplier: 1.09, seconds: 0.8 },
  { multiplier: 1.12, seconds: 1.1 },
] as const;

/** How a sled's stats feel in a slide: the Lopár swings out at once, the heavy Vaňa needs a run-up and bleeds speed. */
export function driftFeel(stats: SledStats) {
  const enter = 7 - 0.5 * stats.steering;
  const rate = 0.8 + 0.08 * stats.steering - 0.05 * stats.weight;
  return {
    /** m/s to start a slide, and to keep one going. */
    enter,
    keep: enter - 2,
    /** How fast the sparks climb (1 = DRIFT_LEVELS as given). */
    rate,
    /** Extra deceleration while sliding, m/s²: in step with the rate, so each sled's purple pays off about alike. */
    drag: 1.1 * rate + 0.06 * stats.weight,
    /** How far the nose swings into the turn, radians. */
    yaw: 0.3 + 0.06 * stats.steering,
  };
}

/**
 * The slide („šmyk“) of a sled: in a turn hold the brake and steer, and instead of digging the heels in the
 * sled swings its tail out and slides sideways. The direction is set when it starts; steering into it
 * tightens the line, against it widens it. The longer it slides, the hotter the sparks (blue → orange →
 * purple), and letting go of the brake fires a mini-turbo by the level reached. The brake alone still brakes.
 * `SledPhysics.step` runs it on the input it got; ./sled-tricks.ts shows the sparks and hands out the points.
 */
export class SledDrift {
  active = false;
  /** +1 / −1: the stick side the slide started on. */
  dir = 0;
  /** Seconds charged (already scaled by the sled's rate). */
  charge = 0;
  /** The nose swung out, radians about the vertical (the rig turns the sled and rider by it). */
  yaw = 0;
  /** Extra deceleration in this step, m/s². */
  drag = 0;
  /** Levels (1–3) released into a turbo since the last look (./sled-tricks.ts drains them). */
  readonly releases: number[] = [];
  /** The computer's own hand on the brake (./sled-tricks.ts): turns its input into a slide in sharp bends. */
  pilot: ((input: RacerInput, sled: SledPhysics) => RacerInput) | null = null;

  /** 0 below blue, 1 blue, 2 orange, 3 purple. */
  get level() {
    return DRIFT_LEVELS.reduce((level, threshold, i) => (this.charge >= threshold ? i + 1 : level), 0);
  }

  update(dt: number, input: RacerInput, sled: SledPhysics, running: boolean): RacerInput {
    if (this.pilot && running) input = this.pilot(input, sled);
    const feel = driftFeel(sled.design.stats);
    const able = running && !sled.finished && sled.held === 0 && sled.stunned === 0 && sled.spin === 0 && sled.wet === 0;
    this.drag = 0;
    if (!this.active) {
      if (able && input.brake && Math.abs(input.steer) > 0.35 && !sled.airborne && sled.speed >= feel.enter) {
        this.active = true;
        this.dir = Math.sign(input.steer);
        this.charge = 0;
      }
    } else if (!input.brake || sled.airborne) {
      // Letting go fires the turbo; so does a jump, which leaves the stick free for the tricks in the air.
      const level = this.level;
      if (level > 0) {
        const turbo = TURBO[level - 1];
        sled.addBoost(turbo.multiplier, turbo.seconds, level >= 2);
        this.releases.push(level);
      }
      this.active = false;
    } else if (!able || sled.speed < feel.keep) {
      // Knocked out of it or slowed to a crawl: the slide is lost, no turbo.
      this.active = false;
    }
    let into = 0;
    if (this.active) {
      into = MathUtils.clamp(input.steer * this.dir, -1, 1);
      this.charge += dt * feel.rate * (0.6 + 0.4 * Math.max(0, into));
      this.drag = feel.drag;
      input = { ...input, throttle: false, brake: false, steer: this.dir * MathUtils.clamp(0.2 + 0.7 * into, 0, 1) };
    }
    // The sled turns its nose into the bend (the race's own yaw turns the other way for the same stick).
    const target = this.active ? -this.dir * feel.yaw * (0.75 + 0.25 * into) : 0;
    this.yaw = MathUtils.damp(this.yaw, target, this.active ? 7 : 9, dt);
    return input;
  }

  cancel() {
    this.active = false;
    this.charge = 0;
  }
}
