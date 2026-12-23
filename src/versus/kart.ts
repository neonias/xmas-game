import { MathUtils } from 'three';
import { iceAt, RAMP_HALF_WIDTH, RAMP_HEIGHT, rampProgress, type Route } from '../route';
import type { VehicleSpec } from '../vehicle-specs';
import type { VehicleStats } from './profiles';
import { trackSign, type Track } from './tracks';
import type { RacerInput } from './devices';

/** 'land' is a sled coming down after a jump. */
export type KartEvent = 'jump' | 'splash' | 'crash' | 'ice' | 'finish' | 'land';

/**
 * Driving for the race mode. It follows the story's `Ride.step` (speed, steering, nitro, moat jumps,
 * ice) without the story: a crash only slows the kart down, and weapons and abilities act on it
 * through the effect methods below.
 */
export class KartPhysics {
  readonly route: Route;
  readonly sign: number;
  at: number;
  lane: number;
  speed = 0;
  steer = 0;
  height = 0;
  lift = 0;
  slope = 0;
  slide = 0;
  airborne = false;
  nitroCharge = 1;
  boosting = false;
  /** Seconds of wobble after a crash or a hit; the rig shakes while it lasts. */
  recovery = 0;
  onIce = false;
  finished = false;
  /** Seconds of slowdown left from a hit. */
  stunned = 0;
  /** Seconds the tyres keep sliding after a slick. */
  slipping = 0;
  /** Seconds left of being held fast (Luky's flower): no speed, no steering. */
  held = 0;
  /** Seconds left of immunity to hits and slicks. */
  immune = 0;
  /** Seconds left of immunity to slicks only. */
  slickProof = 0;
  icy = false;
  /** For collisions between racers: the heavier one pushes the lighter one away. */
  mass = 1;
  /** How hard a collision throws this racer sideways (1 for the karts). */
  bounce = 1;
  /** Seconds left of passing through other racers without touching (the sled pirouette). */
  ghost = 0;
  private boosts: { multiplier: number; time: number; nitro: boolean }[] = [];
  protected readonly iceVisits = new Set<object>();
  protected readonly crashed = new Set<number>();

  constructor(
    readonly track: Track,
    public stats: VehicleStats,
    public vehicle: VehicleSpec,
    lane: number,
  ) {
    this.route = track.route;
    this.sign = trackSign(track);
    this.at = track.start;
    this.lane = lane;
  }

  /** Distance driven from the start line. */
  get progress() {
    return (this.at - this.track.start) * this.sign;
  }

  get fraction() {
    return MathUtils.clamp(this.progress / Math.abs(this.track.finish - this.track.start), 0, 1);
  }

  get boostMultiplier() {
    return this.boosts.reduce((value, boost) => Math.max(value, boost.multiplier), 1);
  }

  /** A boost with the nitro trail is running (mega nitro). */
  get hasNitroBoost() {
    return this.boosts.some((boost) => boost.nitro);
  }

  /** Counts the boosts down and drops the finished ones. */
  protected tickBoosts(dt: number) {
    for (const boost of this.boosts) boost.time -= dt;
    this.boosts = this.boosts.filter((boost) => boost.time > 0);
  }

  /** Something pulls or pushes: top speed times `multiplier` for `seconds`. `nitro` shows the nitro trail. */
  addBoost(multiplier: number, seconds: number, nitro = false) {
    this.boosts.push({ multiplier, time: seconds, nitro });
  }

  /** A weapon hit: slow down and wobble for `seconds`. */
  applyHit(seconds: number) {
    if (this.immune > 0) return false;
    const taken = seconds * (1 - this.stats.hitResistance);
    this.stunned = Math.max(this.stunned, taken);
    this.recovery = Math.max(this.recovery, Math.min(0.8, taken));
    this.speed *= 0.45;
    this.boosting = false;
    return true;
  }

  /** Something grabs the kart and holds it still for `seconds` (Luky's flower), unless immune. */
  hold(seconds: number) {
    if (this.immune > 0) return false;
    this.held = Math.max(this.held, seconds);
    this.speed = 0;
    this.slide = 0;
    this.boosting = false;
    this.recovery = Math.max(this.recovery, 0.5);
    return true;
  }

  /** A slick on the road: the tyres break loose and the kart drifts to one side. */
  applySlick(push: number) {
    if (this.immune > 0 || this.slickProof > 0 || this.airborne) return false;
    this.slipping = Math.max(this.slipping, 1.4);
    this.slide += push * MathUtils.clamp(this.speed / 16, 0.5, 1.3) * 2.6;
    this.speed *= 0.82;
    return true;
  }

  /** Ran into a moving obstacle (a cow, a tractor): like a crash, unless immune. */
  bump() {
    if (this.immune > 0) return false;
    this.speed = Math.min(this.speed, 4);
    this.slide = 0;
    this.boosting = false;
    this.recovery = 0.7;
    this.stunned = Math.max(this.stunned, 0.6);
    return true;
  }

  setImmune(seconds: number) {
    this.immune = Math.max(this.immune, seconds);
  }

  /** Moves the kart along the road at once, keeping its speed (the teleport). */
  warpTo(at: number, lane: number) {
    this.at = at;
    this.lane = this.clampLane(at, lane);
    this.height = this.lift = this.slope = 0;
    this.airborne = false;
  }

  clampLane(at: number, lane: number) {
    const halfWidth = this.route.halfWidth(at);
    const side = lane * this.sign;
    return this.sign * MathUtils.clamp(side, -halfWidth + 0.42, halfWidth - this.vehicle.rightMargin);
  }

  step(dt: number, input: RacerInput, running: boolean): KartEvent[] {
    const events: KartEvent[] = [];
    this.recovery = Math.max(0, this.recovery - dt);
    this.stunned = Math.max(0, this.stunned - dt);
    this.slipping = Math.max(0, this.slipping - dt);
    this.immune = Math.max(0, this.immune - dt);
    this.slickProof = Math.max(0, this.slickProof - dt);
    this.held = Math.max(0, this.held - dt);
    this.tickBoosts(dt);
    if (this.finished || !running || this.held > 0) {
      // Before the start and after the finish the kart rolls to a stop.
      input = { throttle: false, brake: this.finished, steer: 0, nitro: false };
    }

    this.steer = MathUtils.damp(this.steer, input.steer, 8, dt);
    const extraBoost = this.boosts.some((boost) => boost.nitro);
    this.boosting = this.held === 0 && (extraBoost || (input.nitro && !input.brake && this.nitroCharge > 0 && this.stunned === 0));
    if (this.boosting && !extraBoost) this.nitroCharge = Math.max(0, this.nitroCharge - dt / 2.4);
    else if (!input.nitro) this.nitroCharge = Math.min(1, this.nitroCharge + dt / 6);

    const pulled = this.boosts.length > 0 && !extraBoost && this.held === 0;
    const throttle = input.throttle || this.boosting || pulled;
    const patch = this.icy && !this.airborne && this.height < 0.05 ? iceAt(this.route, this.at, this.lane) : undefined;
    this.onIce = !!patch;
    const stun = this.stunned > 0 ? 0.4 : 1;
    const topSpeed =
      (this.stats.topSpeed + (this.boosting ? this.stats.nitroPower : 0)) * this.boostMultiplier * stun;
    const targetSpeed = input.brake && !pulled ? 0 : throttle ? topSpeed : 0;
    const rate =
      (input.brake && !pulled ? 27 : this.boosting || pulled ? 20 : throttle ? this.stats.accel : 4.4) *
      (patch ? 0.4 : 1);
    this.speed += MathUtils.clamp(targetSpeed - this.speed, -rate * dt * (this.stunned > 0 ? 3 : 1), rate * dt);
    if (this.held > 0) this.speed = 0;
    const previous = this.at;
    const previousLane = this.lane;
    this.at += this.sign * this.speed * dt;

    const halfWidth = this.route.halfWidth(this.at);
    const steerSpeed = Math.min(7.7, this.speed * 0.43) * this.stats.grip;
    const loose = !!patch || this.slipping > 0;
    if (patch && !this.iceVisits.has(patch)) {
      this.iceVisits.add(patch);
      this.slide += patch.push * MathUtils.clamp(this.speed / 18, 0.35, 1.2) * 1.7;
      events.push('ice');
    }
    if (loose) {
      this.slide -= this.steer * steerSpeed * 0.9 * dt;
      this.slide = MathUtils.damp(this.slide, 0, 0.6, dt);
    } else {
      this.slide = MathUtils.damp(this.slide, 0, 3.2, dt);
    }
    const grip = loose ? 0.28 : 1;
    const side =
      this.lane * this.sign - this.steer * steerSpeed * dt * (this.airborne ? 0.5 : grip) + this.slide * dt;
    const low = -halfWidth + 0.42,
      high = halfWidth - this.vehicle.rightMargin;
    if (side <= low || side >= high) this.slide = 0;
    this.lane = this.sign * MathUtils.clamp(side, low, high);

    let rampHeight = 0;
    let rampSlope = 0;
    for (const moat of this.route.moats) {
      const progress = rampProgress(moat, this.at, this.sign);
      const oldProgress = rampProgress(moat, previous, this.sign);
      if (Math.abs(this.lane) <= RAMP_HALF_WIDTH && progress > 0 && progress <= 1) {
        rampHeight = progress * RAMP_HEIGHT;
        rampSlope = 0.18;
      }
      if (!this.airborne && oldProgress <= 1 && progress >= 1 && progress > oldProgress && this.speed >= 11) {
        const crossing = (1 - oldProgress) / (progress - oldProgress);
        const takeoffLane = previousLane + (this.lane - previousLane) * crossing;
        if (Math.abs(takeoffLane) <= RAMP_HALF_WIDTH) {
          this.airborne = true;
          this.height = RAMP_HEIGHT;
          this.lift = 3.6 + this.speed * 0.105;
          events.push('jump');
        }
      }
      if (Math.abs(this.at - moat.at) < moat.gap / 2 - 0.06 && (!this.airborne || this.height < 0.07)) {
        // Into the stream: back before the ramp, to try the jump again.
        this.at = moat.at - this.sign * (moat.gap / 2 + 11);
        this.lane = 0;
        this.speed = this.steer = this.height = this.lift = this.slope = this.slide = 0;
        this.airborne = this.boosting = false;
        this.recovery = 0.5;
        return [...events, 'splash'];
      }
    }
    if (this.airborne) {
      this.height += this.lift * dt;
      this.lift -= 12 * dt;
      this.slope = MathUtils.clamp(this.lift / Math.max(this.speed, 9), -0.15, 0.2);
      if (this.height <= 0) {
        this.airborne = false;
        this.height = 0;
        this.slope = 0;
      }
    } else {
      this.height = rampHeight;
      this.slope = rampSlope + Math.atan(this.route.grade(this.at) * this.sign);
    }

    for (const [index, hazard] of this.track.hazards.entries()) {
      const near = Math.abs(this.at - hazard.at) <= 1.05;
      if (!near) {
        if (Math.abs(this.at - hazard.at) > 4) this.crashed.delete(index);
        continue;
      }
      if (this.crashed.has(index) || this.height > 0.3) continue;
      if (Math.abs(this.lane - hazard.lane) < this.vehicle.halfWidth + hazard.width) {
        this.crashed.add(index);
        if (this.immune > 0) continue;
        // In the race a pothole or a tree costs speed, not a repair.
        this.speed = Math.min(this.speed, hazard.kind === 'tree' ? 3 : 7);
        this.slide = 0;
        this.boosting = false;
        this.recovery = 0.7;
        this.stunned = Math.max(this.stunned, hazard.kind === 'tree' ? 0.9 : 0.5);
        events.push('crash');
      }
    }

    if (!this.finished && (this.at - this.track.finish) * this.sign >= 0) {
      this.finished = true;
      events.push('finish');
    }
    return events;
  }
}
