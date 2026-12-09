import { MathUtils } from 'three';
import { RAMP_LENGTH, type Moat } from './route';

export const MOAT_INTRO = 3.35;
const fightStart = MOAT_INTRO + 0.45;
export const FIGHT_HEALTH = 4;
export const MOAT_FIGHT_SETBACK = RAMP_LENGTH + 6.6;

const attacks = [
  { kind: 'leap', name: 'Skok vpred', windup: 0.9, strike: 0.54, rest: 1.32, height: 0.8, dodge: 0.44, reach: 1.66 },
  { kind: 'bite', name: 'Uhryznutie', windup: 0.75, strike: 0.33, rest: 1.2, height: 0, dodge: 0.28, reach: 1.45 },
  { kind: 'slide', name: 'Rozbeh a šmyk', windup: 1.03, strike: 0.62, rest: 1.43, height: 0, dodge: 0.32, reach: 1.74 },
] as const;
const contact = 0.64;
const initialPlayerX = -2.55;
const arenaLeft = -4.55;
const arenaRight = 0.97;
const crocodileIdleX = 0.53;
const bodyClearance = 1.3;
const barkTimes = [1.32, 1.95, 2.6, 3.24];
const swingDuration = 0.51;
const jumpDuration = 0.9;

type MoatEvent = 'bark' | 'hit' | 'splash';
type Outcome = 'win' | 'loss' | 'rescue';

export class MoatEncounter {
  time = 0;
  outcome: Outcome | null = null;
  resultTime = 0;
  playerHealth = FIGHT_HEALTH;
  crocodileHealth = FIGHT_HEALTH;
  playerHit = 0;
  crocodileHit = 0;
  playerX = initialPlayerX;
  playerPace = 0;
  playerStride = 0;
  private swingTime = swingDuration;
  private jumpTime = jumpDuration;
  private attackIndex = 0;
  private attackTime = 0;
  private attackTarget = initialPlayerX;

  constructor(readonly moat: Moat, readonly dog: boolean) {}

  get attack() {
    return attacks[this.attackIndex];
  }

  get windup() {
    return Math.min(1, this.attackTime / this.attack.windup);
  }

  get strike() {
    return MathUtils.clamp((this.attackTime - this.attack.windup) / this.attack.strike, 0, 1);
  }

  get recovery() {
    return Math.max(0, (this.attackTime - this.attack.windup - this.attack.strike) / this.attack.rest);
  }

  get active() {
    return !this.dog && this.time >= fightStart && !this.outcome;
  }

  get announceFight() {
    return this.active && this.time < fightStart + 0.85;
  }

  get jumpCue() {
    const timeUntilHit = this.attack.windup + this.attack.strike * contact - this.attackTime;
    return timeUntilHit <= 0.42 && this.strike < 1;
  }

  get swing() {
    return Math.min(1, this.swingTime / swingDuration);
  }

  get jumpHeight() {
    const t = Math.min(1, this.jumpTime / jumpDuration);
    return 4.4 * t * (1 - t);
  }

  get crocodileX() {
    if (this.dog) {
      return MathUtils.lerp(2.4, -0.36, MathUtils.smoothstep(this.time, 0.35, 1.8)) +
        3.05 * MathUtils.smoothstep(this.time, 2.08, 4.35);
    }
    const recoil = this.attack.kind === 'slide' ? Math.sin(Math.PI * this.windup) * 0.88 : 0;
    const advance = MathUtils.smoothstep(this.strike, 0, contact);
    const recover = MathUtils.smoothstep(this.recovery, 0.73, 1);
    const target = Math.min(crocodileIdleX, this.attackTarget + bodyClearance);
    return MathUtils.lerp(crocodileIdleX + recoil, target, advance * (1 - recover));
  }

  get readyToHit() {
    return this.crocodileX - this.playerX <= 2.04;
  }

  jump() {
    if (this.active && this.jumpTime >= jumpDuration) this.jumpTime = 0;
  }

  swingBlade() {
    if (!this.active || this.swingTime < swingDuration) return false;
    this.swingTime = 0;
    return true;
  }

  step(dt: number, direction: number): MoatEvent[] {
    const events: MoatEvent[] = [];
    const previous = this.time;
    this.time += dt;
    if (previous < 0.42 && this.time >= 0.42) events.push('splash');
    if (this.outcome) {
      const was = this.resultTime;
      this.resultTime += dt;
      this.swingTime += dt;
      this.jumpTime += dt;
      this.playerHit = Math.max(0, this.playerHit - dt);
      this.crocodileHit = Math.max(0, this.crocodileHit - dt);
      this.playerPace = MathUtils.damp(this.playerPace, 0, 14, dt);
      if (this.outcome === 'win' && was < 1.77 && this.resultTime >= 1.77) events.push('splash');
      return events;
    }
    if (this.dog) {
      for (const bark of barkTimes) {
        if (previous < bark && this.time >= bark) events.push('bark');
      }
      if (previous < 3.6 && this.time >= 3.6) events.push('splash');
      if (this.time >= 5.65) this.outcome = 'rescue';
      return events;
    }
    if (!this.active) return events;

    const position = this.playerX;
    const movingSpeed = this.swingTime < swingDuration ? 1.65 : 3.05;
    const limit = Math.min(arenaRight, this.crocodileX - bodyClearance);
    const next = MathUtils.clamp(position + direction * movingSpeed * dt, arenaLeft, limit);
    const playerStep = next - position;
    this.playerX = next;
    this.playerPace = MathUtils.damp(this.playerPace, Math.min(1, Math.abs(playerStep) / (dt * movingSpeed)), 16, dt);
    this.playerStride += playerStep * 5.2;
    if (!this.jumpCue && this.windup < 1) this.attackTarget = next;

    this.jumpTime += dt;
    const oldSwing = this.swingTime;
    this.swingTime += dt;
    this.playerHit = Math.max(0, this.playerHit - dt);
    this.crocodileHit = Math.max(0, this.crocodileHit - dt);

    const oldStrike = this.strike;
    this.attackTime += dt;
    if (oldSwing < 0.25 && this.swingTime >= 0.25 && this.readyToHit) {
      this.crocodileHealth--;
      this.crocodileHit = 0.33;
      events.push('hit');
      if (!this.crocodileHealth) {
        this.outcome = 'win';
        return events;
      }
    }
    if (oldStrike < contact && this.strike >= contact && this.jumpHeight < this.attack.dodge
      && this.crocodileX - next <= this.attack.reach) {
      this.playerHealth--;
      this.playerHit = 0.42;
      events.push('hit');
      if (!this.playerHealth) {
        this.outcome = 'loss';
        return events;
      }
    }
    if (this.recovery >= 1) {
      this.attackTime = 0;
      this.attackIndex = (this.attackIndex + 1) % attacks.length;
    }
    return events;
  }

  get crocodileHeight() {
    if (this.dog) {
      return -0.92 * (1 - MathUtils.smoothstep(this.time, 0.44, 1.49))
        - 0.95 * MathUtils.smoothstep(this.time, 3.47, 4.55);
    }
    const rise = MathUtils.smoothstep(this.time, 0.47, 1.96);
    const leap = this.attack.height * Math.sin(Math.PI * this.strike)
      * (1 - MathUtils.smoothstep(this.resultTime, 0, 0.48));
    return -0.92 * (1 - rise) + leap
      - 1.06 * MathUtils.smoothstep(this.resultTime, 1.58, 2.22) * Number(this.outcome === 'win');
  }
}
