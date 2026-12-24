import { MathUtils } from 'three';
import type { DogId } from '../dogs';
import type { RacerInput } from '../versus/devices';
import { COURSE } from './sled-course';
import { SLED_PACE_REFERENCE, type SledDrive, type SledPhysics } from './sled-physics';

/**
 * The dog team's side of "Sánkovačka z kopca" (SANKOVACKA_PLAN.md, „Psy“): what happens to the sled from the
 * meadow on. It plugs into the sled's physics (`SledPhysics.drive`) and knows nothing of models or the HUD;
 * the team's look is ./dog-team.ts and the village around it ./dog-run.ts.
 *
 * - 'sled': the downhill, the sled is on its own.
 * - 'arriving': past the stream the sled slides out onto the meadow and stops at `stopAt`.
 * - 'hitching': held still while the rider catches and hitches four dogs (alternate ←/→ or tap ↑/A); after
 *   `AUTO_HITCH` seconds they hitch themselves.
 * - 'running': the team pulls. Its speed comes from the dogs, not the slope. „Hija!“ (↑/A) in rhythm speeds it
 *   up and spends stamina; without stamina the dogs only trot. Sausages, the church bells, Harry, a cat, the
 *   sausage cart and the twists act through the methods below.
 * - 'done': over the finish line the dogs flop down in the snow.
 */

export type TeamPhase = 'sled' | 'arriving' | 'hitching' | 'running' | 'done';

/** What the team does now and then, for the bubbles, sounds and HUD (./dog-run.ts empties the list). */
export type TeamEvent =
  | 'arrive'
  | 'caught'
  | 'go'
  | 'hija'
  | 'hija-rhythm'
  | 'tired'
  | 'rested'
  | 'too-tired'
  | 'swerve';

export type Personality = {
  /** The team's name in Slovak. */
  team: string;
  /** Cruising speed, m/s, with no „Hija!“. */
  cruise: number;
  /** How fast „Hija!“ wears them out (1 = normal). */
  drain: number;
  /** Stamina never drops below this (Ela's old-timers never give out). */
  floor: number;
  /** How hard the lead dog goes for a cat, and for the sausage cart. */
  cats: number;
  sniff: number;
  /** Penny's lot dart off after their own noses now and then. */
  swerves: boolean;
};

export const personalities: Record<DogId, Personality> = {
  raya: { team: 'Raya a tri haviare', cruise: 8.8, drain: 1, floor: 0, cats: 1.7, sniff: 1, swerves: false },
  ela: { team: 'Ela a traja dôchodcovia', cruise: 8.0, drain: 0.55, floor: 0.16, cats: 0.9, sniff: 0.8, swerves: false },
  penny: { team: 'Penny a trojčatá', cruise: 8.4, drain: 0.85, floor: 0, cats: 1, sniff: 1.35, swerves: true },
};

export const DOGS = 4;
/** Seconds of the hitching after which the dogs hitch themselves. */
export const AUTO_HITCH = 8;
/** The dogs need a moment to come running before any can be caught. */
export const DOGS_ARRIVE = 1.3;
/** Actions (a ← → swap or a tap) to catch one dog. */
const ACTIONS_PER_DOG = 3.5;
/** „Hija!“ presses this far apart are in rhythm. */
export const RHYTHM = [0.42, 0.95] as const;

export class TeamDrive implements SledDrive {
  phase: TeamPhase = 'sled';
  /** Dogs hitched so far, 0–4 (fractions while one is being caught). */
  hitched = 0;
  /** Seconds since the hitching started. */
  hitchTime = 0;
  /** 0–1: the dogs' strength. */
  stamina = 1;
  /** 0–1: how fired up „Hija!“ has them. */
  hype = 0;
  tired = false;
  /** Where on the meadow the sled stops (set by ./dog-run.ts as the sleds arrive). */
  stopAt: number = COURSE.hitch;
  /** Seconds left of: the church bells' panic, Harry's cheering, a sausage frenzy, a stop to sniff (or for a cat), the pug, the tangle. */
  bells = 0;
  harry = 0;
  frenzy = 0;
  stopped = 0;
  pug = 0;
  tangle = 0;
  /** Something the team is drawn to across the road: a lane and how hard (0 = nothing). */
  lure = { lane: 0, strength: 0 };
  /** Left-right swaps of the stick so far: resisting a lure, catching dogs. */
  wiggles = 0;
  sausages = 0;
  events: TeamEvent[] = [];
  /** The team's own weave across the road (Penny's swerves), −1…1. */
  swerve = 0;
  /** Last „Hija!“ was in rhythm (for the HUD). */
  rhythm = false;
  /** Seconds since the last „Hija!“. */
  sinceHija = 9;
  private clock = 0;
  private lastPress = -9;
  private wasThrottle = false;
  private lastSide = 0;
  private swerveTime = 0;
  private nextSwerve = 6 + Math.random() * 5;
  private botWait = 0.5;
  private tooTiredSaid = -9;

  constructor(
    readonly lead: DogId,
    readonly bot: boolean,
  ) {}

  get personality() {
    return personalities[this.lead];
  }

  /** The team is out on the road (pulling or finished). */
  get hitchedUp() {
    return this.phase === 'running' || this.phase === 'done';
  }

  control(dt: number, input: RacerInput, sled: SledPhysics): RacerInput {
    this.clock += dt;
    this.sinceHija += dt;
    for (const key of ['bells', 'harry', 'frenzy', 'stopped', 'pug', 'tangle'] as const) this[key] = Math.max(0, this[key] - dt);
    // Stick swaps count for catching dogs and for holding the line against a lure.
    const side = Math.abs(input.steer) > 0.5 ? Math.sign(input.steer) : 0;
    let swapped = false;
    if (side !== 0 && side !== this.lastSide) {
      swapped = this.lastSide !== 0;
      this.lastSide = side;
    }
    const tapped = input.throttle && !this.wasThrottle;
    this.wasThrottle = input.throttle;
    const neutral: RacerInput = { throttle: false, brake: false, steer: 0, nitro: false };

    switch (this.phase) {
      case 'sled':
        if (sled.at > COURSE.streamOut + 5 && sled.at < COURSE.streamBack - 8 && !sled.airborne) {
          this.phase = 'arriving';
          this.events.push('arrive');
        }
        return input;
      case 'arriving':
        if (sled.at >= this.stopAt - 0.3 && sled.speed < 0.8) {
          this.phase = 'hitching';
          this.hitchTime = 0;
        }
        return { ...input, throttle: false, brake: false };
      case 'hitching': {
        sled.held = Math.max(sled.held, 0.1);
        this.hitchTime += dt;
        if (this.hitchTime < DOGS_ARRIVE) return neutral;
        let actions = 0;
        if (this.bot) {
          this.botWait -= dt;
          if (this.botWait <= 0) {
            this.botWait = 0.24 + Math.random() * 0.22;
            actions = 1;
          }
        } else {
          if (swapped) actions++;
          if (tapped) actions++;
        }
        const before = Math.floor(this.hitched);
        this.hitched = Math.min(DOGS, this.hitched + actions / ACTIONS_PER_DOG + (dt * DOGS) / (AUTO_HITCH - DOGS_ARRIVE));
        if (Math.floor(this.hitched) > before && this.hitched < DOGS) this.events.push('caught');
        if (this.hitched >= DOGS) {
          this.phase = 'running';
          sled.held = 0;
          this.hype = 0.6;
          this.events.push('go');
        }
        return neutral;
      }
      case 'running':
      case 'done':
        break;
    }
    if (sled.finished) {
      this.phase = 'done';
      return neutral;
    }

    // „Hija!“: ↑ / A in rhythm (the computer keeps its own beat).
    if (this.bot) {
      this.botWait -= dt;
      const keen = !this.tired && this.bells === 0 && this.stopped === 0 && (this.stamina > 0.55 || (this.stamina > 0.3 && this.hype < 0.45) || this.harry > 0);
      if (keen && this.botWait <= 0) {
        this.botWait = 0.55 + Math.random() * 0.2;
        this.hija();
      }
      // Resisting a lure: it swaps the stick, not always in time.
      if (this.lure.strength > 0 && Math.random() < dt * 2.6) this.wiggles++;
    } else {
      if (tapped) this.hija();
      if (swapped) this.wiggles++;
    }

    // The team tires, recovers, and calms down.
    const p = this.personality;
    this.hype = Math.max(0, this.hype - 0.36 * dt);
    if (!this.tired) {
      this.stamina -= 0.05 * this.hype * p.drain * dt * (this.harry > 0 ? 0 : 1);
      if (this.hype < 0.15) this.stamina += 0.055 * dt;
    } else {
      this.stamina += 0.1 * dt;
    }
    this.stamina = MathUtils.clamp(this.stamina, p.floor, 1);
    if (!this.tired && this.stamina <= 0.001) {
      this.tired = true;
      this.hype = 0;
      this.events.push('tired');
    } else if (this.tired && this.stamina >= 0.4) {
      this.tired = false;
      this.events.push('rested');
    }

    // Penny's lot dart off after a smell now and then.
    if (p.swerves && this.bells === 0) {
      this.nextSwerve -= dt;
      if (this.nextSwerve <= 0) {
        this.nextSwerve = 5 + Math.random() * 5;
        this.swerveTime = 0.9;
        this.swerve = Math.random() < 0.5 ? -1 : 1;
        this.events.push('swerve');
      }
    }
    this.swerveTime = Math.max(0, this.swerveTime - dt);
    if (this.swerveTime === 0) this.swerve = 0;

    // Steering: the dogs turn the sled, a little late (the rubber is in ./dog-team.ts); panic, tangles and lures get in the way.
    let steer = input.steer;
    if (this.bells > 0) steer = steer * 0.45 + Math.sin(this.clock * 6.3) * 0.4;
    if (this.tangle > 0) steer *= 0.3;
    steer += this.swerve * 0.8;
    if (this.lure.strength > 0) {
      const toward = Math.sign(this.lure.lane - sled.lane) * sled.sign;
      steer -= toward * this.lure.strength;
    }
    return { throttle: false, brake: input.brake, steer: MathUtils.clamp(steer, -1, 1), nitro: false };
  }

  pull(dt: number, sled: SledPhysics): number | undefined {
    void dt;
    const v = sled.speed;
    switch (this.phase) {
      case 'sled':
        return undefined;
      case 'arriving': {
        // Heels in the snow to stop on the spot; if too slow to get there, a few kicks.
        const distance = (this.stopAt - sled.at) * sled.sign;
        if (distance <= 0) return -Math.min(14, v * 8);
        const easy = Math.sqrt(2 * 2.4 * distance);
        if (v > easy) return -Math.min(10, (v * v) / (2 * Math.max(distance, 0.25)));
        return Math.min(1.8, (Math.min(easy, 6) - v) * 2);
      }
      case 'hitching':
        return -v * 20;
      case 'done':
        return -Math.min(5, 1.5 + v * 0.4);
      case 'running':
        break;
    }
    const stats = sled.design.stats;
    const pace = sled.stats.topSpeed / SLED_PACE_REFERENCE;
    let target = this.personality.cruise * (1 + 0.02 * (stats.speed - 4)) * pace;
    target *= 1 + 0.55 * this.hype;
    if (this.tired) target *= 0.6;
    if (this.frenzy > 0) target *= 1.2;
    if (this.pug > 0) target *= 0.74;
    if (this.bells > 0) target *= 1.9;
    // A slide (brake + steer, ./sled-drift.ts) only scrubs a little off the dogs' pace.
    if (sled.rawInput.brake) target *= sled.drift.active ? 0.9 : 0.55;
    if (this.tangle > 0) target = Math.min(target, 3);
    if (this.stopped > 0) target = 0;
    // The heavier the sled, the harder the dogs work to get it going.
    // A heavier sled is harder to get going, but the team still hauls it nearly as well.
    const muscle = (1.15 - 0.02 * stats.weight) * (1 + 0.03 * (stats.acceleration - 3));
    if (target > v) return Math.min(3.4 * muscle, (target - v) * 0.9 * muscle);
    return Math.max(-7, (target - v) * 1.6);
  }

  /** „Hija!“: fires the dogs up, at a cost in stamina; in rhythm it does more for less. */
  hija() {
    if (this.phase !== 'running') return;
    if (this.tired) {
      if (this.clock - this.tooTiredSaid > 2.5) {
        this.tooTiredSaid = this.clock;
        this.events.push('too-tired');
      }
      return;
    }
    const interval = this.clock - this.lastPress;
    this.lastPress = this.clock;
    this.sinceHija = 0;
    this.rhythm = interval >= RHYTHM[0] && interval <= RHYTHM[1];
    let gain = this.rhythm ? 0.3 : interval < RHYTHM[0] ? 0.1 : 0.22;
    let cost = interval < RHYTHM[0] ? 0.05 : 0.034;
    if (this.harry > 0) {
      gain *= 2;
      cost = 0;
    }
    this.hype = Math.min(1, this.hype + gain);
    this.stamina -= cost * this.personality.drain;
    this.events.push(this.rhythm ? 'hija-rhythm' : 'hija');
  }

  /** The dogs ate a sausage off the road. */
  eat() {
    this.sausages++;
    this.stamina = Math.min(1, this.stamina + 0.45);
    this.frenzy = 2.5;
  }
}
