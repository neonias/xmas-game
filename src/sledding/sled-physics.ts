import { MathUtils } from 'three';
import { iceAt, RAMP_HALF_WIDTH, RAMP_HEIGHT, rampProgress } from '../route';
import type { VehicleSpec } from '../vehicle-specs';
import type { RacerInput } from '../versus/devices';
import { KartPhysics, type KartEvent } from '../versus/kart';
import { BASE_STATS } from '../versus/profiles';
import type { Track } from '../versus/tracks';
import { SledDrift } from './sled-drift';
import type { SledDesign, SledStats } from './sleds/types';

const G = 9.81;
/** Air gravity in a jump, as for the karts. */
const AIR_GRAVITY = 12;
/** The bot's rubber band scales `stats.topSpeed`; the sled reads it relative to this. */
export const SLED_PACE_REFERENCE = BASE_STATS.topSpeed;
/** Below this speed a sled does not take off at the stream ramp, it slides over the lip into the water. */
const TAKEOFF_SPEED = 5;
export const ROCKET_TIME = 2;
export const SPIN_TIME = 0.9;
/** The Turbo Vaňa's bubble bath (the model's foam), the Kravský Expres's bell and the cow's push, the Vozík's merry rattle. */
export const BATH_TIME = 2;
export const MOO_TIME = 1.2;
export const COW_PUSH_TIME = 3;
export const GRANNY_TIME = 2.5;
/** The cow's push, m/s² (the rocket gives 7.5 for 2 s), up to this speed. */
const COW_PUSH = 5.6;
const COW_TOP = 24;

/** How a sled's 1–5 stats turn into physics. */
export type SledTuning = {
  /** Snow friction coefficient. */
  friction: number;
  /** Air drag: deceleration = drag · v². */
  drag: number;
  /** Kicking off with the legs: acceleration at a standstill and the speed where it stops helping. */
  pushAccel: number;
  pushTop: number;
  /** How fast the steering follows the stick (1/s). */
  steerRate: number;
  /** Sideways speed factor, like a vehicle's grip. */
  grip: number;
  /** Grip lost at high speed (a stiff sled): 0–1. */
  stiffness: number;
  /** A twitchy sled jumps sideways when the stick snaps over. */
  twitch: number;
  /** For collisions: the heavier pushes the lighter away. */
  mass: number;
};

export function sledTuning(stats: SledStats): SledTuning {
  return {
    friction: 0.028 - 0.003 * stats.speed,
    // A heavy sled carries its momentum: it loses less to the air.
    drag: (0.005 - 0.0006 * stats.speed) * (1.3 - 0.12 * stats.weight),
    pushAccel: 1.4 + 0.36 * stats.acceleration,
    pushTop: 5.3 + 0.3 * stats.acceleration,
    steerRate: 2.6 + 1.6 * stats.steering - 0.3 * stats.weight,
    grip: 0.6 + 0.11 * stats.steering,
    stiffness: Math.max(0, 3 - stats.steering) * 0.24,
    twitch: Math.max(0, stats.steering - 3) * 0.5,
    mass: 0.6 + 0.25 * stats.weight,
  };
}

/** A sled as a "vehicle" for the race: half its width hits hazards. */
export function sledSpec(design: SledDesign): VehicleSpec {
  const half = design.width / 2 + 0.06;
  return {
    name: design.name,
    halfWidth: half,
    rightMargin: half + 0.08,
    sidecar: { halfWidth: half, offset: 0, rightMargin: half + 0.08, topSpeed: 25 },
    repair: { ahead: 0.6, right: 0.5 },
    dismount: 0.8,
    damage: { wheel: '', glass: '' },
    parts: { wheel: '', glass: '' },
  };
}

export type SledEvent = KartEvent;

/** Something that takes the sled over from the rider: the dog team (./dog-team.ts). */
export interface SledDrive {
  /** First thing every step: sees the rider's input and gives what the sled steers with (it may also hold the sled). */
  control(dt: number, input: RacerInput, sled: SledPhysics): RacerInput;
  /** The pull along the road, m/s², in place of the slope, the legs and the heels; undefined leaves the sled to itself. */
  pull(dt: number, sled: SledPhysics): number | undefined;
}

/**
 * Sledding for "Sánkovačka z kopca". It stands in for `KartPhysics` in the race (same position, lane,
 * effects and events, so weapons, the bot, the HUD and the obstacles work unchanged), but the speed comes
 * from the real slope of the road: gravity along the grade, minus snow friction and air drag, minus the
 * heels in the snow when braking. On the flat the rider kicks off with the legs (throttle) up to a modest
 * speed. The sled's stats set friction, drag, kicking, steering and mass; its trick (B) runs through the
 * rocket / spin / bath / cow state below, which the specials in ./specials.ts switch on.
 */
export class SledPhysics extends KartPhysics {
  readonly tuning: SledTuning;
  /** 0–1: how hard the rider is kicking off with the legs now (for the pose). */
  pushing = 0;
  braking = false;
  /** Seconds left of the Sánkostroj's rocket. */
  rocket = 0;
  /** Seconds left of the Lopár's pirouette. */
  spin = 0;
  /** Seconds left of the Turbo Vaňa's bubble bath, for the animation. */
  bath = 0;
  /** Seconds left of the Kravský Expres's bell ringing for the cow, and of the cow pushing it. */
  moo = 0;
  cowPush = 0;
  /** Seconds left of the Vozík's merry rattle while grandma flies in. */
  granny = 0;
  /** Seconds left of being shoved aside (by the cow): slower. */
  scared = 0;
  /** Seconds left of being wet after a dip in the stream: slower. */
  wet = 0;
  splashes = 0;
  /** The rider's input as given, also before the start (the hill's false start reads it, ./hill-obstacles.ts). */
  rawInput: RacerInput = { throttle: false, brake: false, steer: 0, nitro: false };
  /** A somersault over the hill's hump, radians forward (./hill-obstacles.ts turns it, the rig shows it). */
  flip = 0;
  /** The jumps' tricks (./hill-tricks.ts): the „vrtuľa“ spin in radians, and how far the rider is stretched out as „Superman“ (0–1). */
  trickSpin = 0;
  superman = 0;
  /** The dog team, once it comes for the sled. */
  drive: SledDrive | null = null;
  /** Brake + steer: the slide and its mini-turbo (./sled-drift.ts). */
  readonly drift = new SledDrift();
  private lastInputSteer = 0;
  private wasAirborne = false;

  constructor(
    track: Track,
    readonly design: SledDesign,
    lane: number,
  ) {
    const tuning = sledTuning(design.stats);
    super(track, { topSpeed: SLED_PACE_REFERENCE, accel: 0, grip: tuning.grip, nitroPower: 0, hitResistance: 0 }, sledSpec(design), lane);
    this.tuning = tuning;
    this.mass = tuning.mass;
    this.bounce = 2.2;
    this.nitroCharge = 1;
  }

  /** 0–1 for the sled's `animate`: the rocket counts down 1→0, the spin runs 0→1, the others run 1→0. */
  get special() {
    switch (this.design.id) {
      case 'sankostroj':
        return this.rocket > 0 ? this.rocket / ROCKET_TIME : 0;
      case 'lopar':
        return this.spin > 0 ? 1 - this.spin / SPIN_TIME : 0;
      case 'vana':
        return this.bath > 0 ? this.bath / BATH_TIME : 0;
      case 'kravsky':
        // The bell rings for the cow, and keeps ringing while she pushes.
        return this.cowPush > 0 ? this.cowPush / COW_PUSH_TIME : this.moo > 0 ? this.moo / MOO_TIME : 0;
      case 'vozik':
        return this.granny > 0 ? this.granny / GRANNY_TIME : 0;
    }
  }

  /** The pirouette's angle now, radians (the race turns the sled and the rider by it). */
  get spinAngle() {
    return this.spin > 0 ? MathUtils.smootherstep(1 - this.spin / SPIN_TIME, 0, 1) * Math.PI * 2 : 0;
  }

  startRocket() {
    this.rocket = ROCKET_TIME;
    this.boosting = true;
  }

  startSpin() {
    this.spin = SPIN_TIME;
    this.speed *= 0.9;
    this.setImmune(SPIN_TIME);
    this.ghost = Math.max(this.ghost, SPIN_TIME);
  }

  /** Something big shoved this sled (the cow): it jumps aside (`push` m/s across, + to the left of the run) and is slower for `seconds`. */
  scare(seconds: number, push: number) {
    if (this.immune > 0) return false;
    this.scared = Math.max(this.scared, seconds);
    this.slide += push;
    this.speed *= 0.85;
    this.recovery = Math.max(this.recovery, 0.6);
    return true;
  }

  override step(dt: number, input: RacerInput, running: boolean): SledEvent[] {
    const events: SledEvent[] = [];
    const t = this.tuning;
    this.rawInput = input;
    if (this.drive) input = this.drive.control(dt, input, this);
    this.recovery = Math.max(0, this.recovery - dt);
    this.stunned = Math.max(0, this.stunned - dt);
    this.slipping = Math.max(0, this.slipping - dt);
    this.immune = Math.max(0, this.immune - dt);
    this.slickProof = Math.max(0, this.slickProof - dt);
    this.held = Math.max(0, this.held - dt);
    this.ghost = Math.max(0, this.ghost - dt);
    this.rocket = Math.max(0, this.rocket - dt);
    this.spin = Math.max(0, this.spin - dt);
    this.bath = Math.max(0, this.bath - dt);
    this.moo = Math.max(0, this.moo - dt);
    this.cowPush = Math.max(0, this.cowPush - dt);
    this.granny = Math.max(0, this.granny - dt);
    this.scared = Math.max(0, this.scared - dt);
    this.wet = Math.max(0, this.wet - dt);
    this.tickBoosts(dt);
    if (this.finished || !running || this.held > 0) {
      input = { throttle: false, brake: this.finished, steer: 0, nitro: false };
    }
    input = this.drift.update(dt, input, this, running);

    // Steering: a light sled snaps over (and jumps a little sideways), a heavy one turns slowly.
    this.steer = MathUtils.damp(this.steer, input.steer, t.steerRate, dt);
    if (t.twitch > 0 && !this.airborne && Math.sign(input.steer) !== Math.sign(this.lastInputSteer) && input.steer !== 0) {
      this.slide -= input.steer * this.sign * t.twitch * MathUtils.clamp(this.speed / 10, 0, 1) * 0.9;
    }
    this.lastInputSteer = input.steer;

    const patch = this.icy && !this.airborne && this.height < 0.05 ? iceAt(this.route, this.at, this.lane) : undefined;
    this.onIce = !!patch;
    const pace = this.stats.topSpeed / SLED_PACE_REFERENCE;
    const boost = this.boostMultiplier;
    const nitro = this.hasNitroBoost;
    this.boosting = this.rocket > 0 || this.cowPush > 0 || nitro;

    // Along the road: gravity on the slope, friction, drag, kicking, braking, tricks and troubles.
    let accel = 0;
    if (!this.airborne) {
      const rise = this.route.grade(this.at) * this.sign;
      accel -= (G * rise) / Math.sqrt(1 + rise * rise);
      if (this.speed > 0.02 || accel > 0) accel -= G * t.friction * (patch ? 0.35 : 1);
    }
    accel -= (t.drag / (pace * pace)) * this.speed * this.speed;
    const canPush = running && !this.finished && this.held === 0 && !this.airborne && this.spin === 0;
    const kick = canPush && input.throttle && !input.brake ? MathUtils.clamp(1 - this.speed / (t.pushTop * pace), 0, 1) : 0;
    this.pushing = MathUtils.damp(this.pushing, kick > 0.03 ? 1 : 0, 6, dt);
    accel += t.pushAccel * kick * (this.stunned > 0 ? 0.5 : 1) * (patch ? 0.4 : 1);
    this.braking = input.brake && !this.airborne && this.speed > 0.3;
    if (this.braking) accel -= patch ? 1.2 : 4.6;
    // Behind the dogs the team sets the pace instead.
    const pull = this.drive?.pull(dt, this);
    if (pull !== undefined) {
      accel = pull;
      this.pushing = 0;
      this.braking = false;
    }
    accel -= this.drift.drag;
    if (this.rocket > 0) accel += this.speed < 24 ? 7.5 : 0;
    // The cow pushes behind the dogs too: they have to run to keep ahead of her.
    if (this.cowPush > 0) accel += this.speed < COW_TOP ? COW_PUSH : 0;
    if (boost > 1) accel += Math.min(8, (boost - 1) * 40) * (this.speed < 26 ? 1 : 0);
    if (this.stunned > 0) accel -= 2.2;
    if (this.scared > 0) accel -= 1.4;
    if (this.wet > 0) accel -= 0.5;
    this.speed = Math.max(0, this.speed + accel * dt);
    if (this.held > 0 || (!running && !this.finished)) this.speed = 0;

    const previous = this.at;
    const previousLane = this.lane;
    this.at += this.sign * this.speed * dt;

    // Across the road, like the karts (the bot plans with the same formula and `stats.grip`).
    const grip = t.grip * (1 - t.stiffness * MathUtils.smoothstep(this.speed, 7, 14));
    this.stats.grip = grip;
    const halfWidth = this.route.halfWidth(this.at);
    const steerSpeed = Math.max(this.speed > 0.3 ? 0.9 : 0, Math.min(7.7, this.speed * 0.43)) * grip;
    const loose = !!patch || this.slipping > 0;
    if (patch && !this.iceVisits.has(patch)) {
      this.iceVisits.add(patch);
      this.slide += patch.push * MathUtils.clamp(this.speed / 14, 0.35, 1.3) * 2.1;
      events.push('ice');
    }
    if (loose) {
      this.slide -= this.steer * steerSpeed * 0.9 * dt;
      this.slide = MathUtils.damp(this.slide, 0, 0.6, dt);
    } else {
      this.slide = MathUtils.damp(this.slide, 0, 2.6, dt);
    }
    const sideGrip = loose ? 0.3 : 1;
    const side = this.lane * this.sign - this.steer * steerSpeed * dt * (this.airborne ? 0.4 : sideGrip) + this.slide * dt;
    const low = -halfWidth + 0.42,
      high = halfWidth - this.vehicle.rightMargin;
    if (side <= low || side >= high) {
      // Into the snow bank at the verge: it bites.
      if (Math.abs(this.slide) > 1.5) this.speed *= 0.97;
      this.slide = 0;
    }
    this.lane = this.sign * MathUtils.clamp(side, low, high);

    // The stream: the ramp throws the sled over it; too slow or beside the ramp it goes into the water.
    let rampHeight = 0;
    let rampSlope = 0;
    for (const moat of this.route.moats) {
      const progress = rampProgress(moat, this.at, this.sign);
      const oldProgress = rampProgress(moat, previous, this.sign);
      if (Math.abs(this.lane) <= RAMP_HALF_WIDTH && progress > 0 && progress <= 1) {
        rampHeight = progress * RAMP_HEIGHT;
        rampSlope = 0.18;
      }
      if (!this.airborne && oldProgress <= 1 && progress >= 1 && progress > oldProgress && this.speed >= TAKEOFF_SPEED) {
        const crossing = (1 - oldProgress) / (progress - oldProgress);
        const takeoffLane = previousLane + (this.lane - previousLane) * crossing;
        if (Math.abs(takeoffLane) <= RAMP_HALF_WIDTH) {
          this.airborne = true;
          this.height = RAMP_HEIGHT;
          this.lift = 4.8 + this.speed * 0.15;
          events.push('jump');
        }
      }
      if (Math.abs(this.at - moat.at) < moat.gap / 2 - 0.06 && (!this.airborne || this.height < 0.07)) {
        // A splash in the stream: the rider scrambles out on the far bank and carries on, wet and slow.
        this.at = moat.at + this.sign * (moat.gap / 2 + 1.2);
        this.lane = this.clampLane(this.at, this.lane * 0.5);
        this.speed = 1.5;
        this.height = this.lift = this.slope = this.slide = this.steer = 0;
        this.airborne = false;
        this.rocket = 0;
        this.cowPush = 0;
        this.boosting = false;
        this.recovery = 0.9;
        this.wet = 6;
        this.splashes++;
        events.push('splash');
        return events;
      }
    }
    if (this.airborne) {
      this.height += this.lift * dt;
      this.lift -= AIR_GRAVITY * dt;
      this.slope = MathUtils.clamp(this.lift / Math.max(this.speed, 7), -0.2, 0.25);
      if (this.height <= 0) {
        this.airborne = false;
        this.height = 0;
        this.slope = 0;
      }
    } else {
      this.height = rampHeight;
      this.slope = rampSlope + Math.atan(this.route.grade(this.at) * this.sign);
    }
    if (this.wasAirborne && !this.airborne) {
      // Landing in the snow: a thump and a little speed lost.
      this.recovery = Math.max(this.recovery, 0.35);
      this.speed *= 0.93;
      events.push('land');
    }
    this.wasAirborne = this.airborne;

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
        // A fallen tree stops any sled; a hidden hole in the snow only jolts the heavy ones.
        const heavy = this.design.stats.weight;
        this.speed = hazard.kind === 'tree' ? Math.min(this.speed, 1.5) : this.speed * (0.45 + heavy * 0.08);
        this.slide = 0;
        this.rocket = 0;
        this.cowPush = 0;
        this.boosting = false;
        this.recovery = 0.7;
        this.stunned = Math.max(this.stunned, hazard.kind === 'tree' ? 0.9 : 0.4);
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
