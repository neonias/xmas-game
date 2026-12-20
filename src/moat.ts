import { MathUtils } from 'three';
import type { DriverId } from './driver-options';
import { RAMP_LENGTH, type Moat } from './route';

export const MOAT_INTRO = 3.35;
const fightStart = MOAT_INTRO + 0.45;
export const PLAYER_HEALTH = 6;
export const CROCODILE_HEALTH = 8;
export const MOAT_FIGHT_SETBACK = RAMP_LENGTH + 6.6;
/** Successful hits that unlock the ultimate. */
export const ULT_CHARGE = 2;

/**
 * Each attack has its own answer. `dodge` is the jump height that clears it (Infinity: jumping does not
 * help), `reach` how far from the crocodile's centre it still lands, `parry` whether a swing into it in
 * flight knocks the crocodile back.
 */
type Attack = {
  kind: 'leap' | 'bite' | 'slide';
  name: string;
  answer: string;
  windup: number;
  strike: number;
  rest: number;
  height: number;
  dodge: number;
  reach: number;
  parry: boolean;
};
const attacks: Attack[] = [
  { kind: 'leap', name: 'Skok vpred', answer: 'Sekni do neho!', windup: 0.9, strike: 0.54, rest: 1.32, height: 0.8, dodge: Infinity, reach: 1.66, parry: true },
  { kind: 'bite', name: 'Uhryznutie', answer: 'Ustúp!', windup: 0.75, strike: 0.33, rest: 1.2, height: 0, dodge: Infinity, reach: 1.95, parry: false },
  { kind: 'slide', name: 'Švih chvostom', answer: 'Skoč!', windup: 1.03, strike: 0.62, rest: 1.43, height: 0, dodge: 0.32, reach: 2.6, parry: false },
];
/** The angry crocodile follows a bite with a quick second one. */
const secondBite: Attack = { ...attacks[1], name: 'Ešte raz!', windup: 0.42, rest: 1.05 };
const contact = 0.64;
const cueLead = 0.42;
const initialPlayerX = -2.55;
const arenaLeft = -4.55;
const arenaRight = 2.4;
const crocodileIdleX = 0.53;
const bodyClearance = 1.3;
/**
 * The sidecar dog's scene: it jumps out and runs at the crocodile, barking, until the crocodile growls at
 * it; it cowers, runs back into the sidecar and asks the driver for help. Then the usual fight begins.
 */
export const DOG = {
  barks: [1.4, 1.95],
  growl: 2.45,
  whine: 2.7,
  /** Back in the sidecar. */
  seated: 4.15,
  speakFrom: 4.3,
  speakTo: 6.3,
  handoff: 6.5,
} as const;
const swingDuration = 0.51;
const jumpDuration = 0.9;
/** At this health or less the crocodile is faster and bites twice. */
const angryHealth = 3;

export type UltKind = 'rifle' | 'ice' | 'forklift' | 'muscle' | 'hammer' | 'plant' | 'pikachu';
type Ult = {
  kind: UltKind;
  name: string;
  line: string;
  /** Seconds the player cannot move or swing. */
  busy: number;
  /** Instant knock-out: the fight ends when it starts and the finisher plays as the result. */
  finisher?: boolean;
  /** One line for the briefing before the fight. */
  description: string;
};
export const ults: Record<DriverId, Ult> = {
  janko: { kind: 'rifle', name: 'Vzduchovka', line: 'Teraz ťa mám!', busy: 1.6, description: 'tri výstrely, každý uberie život' },
  mato: {
    kind: 'ice', name: 'Ľadová kráľovná', line: 'Ľadová kráľovná je tu! ❄️', busy: 1.5,
    description: 'premena na Elzu, krokodíl zamrzne a 8 s hádžeš ľad na diaľku',
  },
  zdenka: {
    kind: 'forklift', name: 'Vysokozdvižný vozík', line: 'Vozíííík! Nalož ho!', busy: 0, finisher: true,
    description: 'vozík odvezie krokodíla do rieky, koniec boja',
  },
  mirka: {
    kind: 'muscle', name: 'Svalová sila', line: 'Teraz uvidíš! 💪', busy: 0.6,
    description: 'narastú ti svaly a prvý úder pošle krokodíla do rieky',
  },
  patrik: {
    kind: 'hammer', name: 'Kladivo z neba', line: 'Zhyň, v mene Slovenskej republiky!', busy: 0, finisher: true,
    description: 'obrie kladivo krokodíla zloží, koniec boja',
  },
  luky: {
    kind: 'plant', name: 'Semienko', line: 'Kvetinka, chyť si ho! 🌱', busy: 0, finisher: true,
    description: 'kvet krokodíla chytí a hodí do rieky, koniec boja',
  },
  janka: {
    kind: 'pikachu', name: 'Pikachu', line: 'Pikachu, pomôž mi! ⚡', busy: 0, finisher: true,
    description: 'Pikachu ho zloží bleskom, koniec boja',
  },
};

/** When each ultimate lands, in seconds from its start. */
export const ULT_TIMING = {
  rifleShots: [0.5, 0.85, 1.2],
  iceHit: 1.1,
  iceFreeze: 3.2,
  /** Mato is Elza from `elzaStart` to `elzaEnd`; meanwhile E throws ice. */
  elzaStart: 0.3,
  elzaEnd: 8,
  hammerHit: 1.45,
  muscleTime: 8,
  forkliftScoop: 1.9,
  forkliftDrop: 3.9,
  plantGrab: 1.85,
  plantRelease: 2.35,
  plantSplash: 3.2,
  pikachuZap: 1.95,
} as const;
/** How long each result plays before the ride goes on. */
const resultLength: Partial<Record<UltKind, number>> = { forklift: 4.9, plant: 4.1, pikachu: 6.5, hammer: 3.8, muscle: 2.4 };
/** When Mirka's punch sends the crocodile into the river: the splash, from off screen. */
export const MUSCLE_SPLASH = 1.25;

type MoatEvent = 'bark' | 'growl' | 'whine' | 'hit' | 'splash' | 'shot' | 'zap' | 'freeze' | 'thud' | 'ult';
/** 'handoff': the dog has given up and asks the driver to fight. */
type Outcome = 'win' | 'loss' | 'handoff';

export class MoatEncounter {
  time = 0;
  outcome: Outcome | null = null;
  resultTime = 0;
  playerHealth = PLAYER_HEALTH;
  crocodileHealth = CROCODILE_HEALTH;
  playerHit = 0;
  crocodileHit = 0;
  playerX = initialPlayerX;
  playerPace = 0;
  playerStride = 0;
  /** Hits toward the ultimate, up to ULT_CHARGE. */
  charge = 0;
  /** The ultimate in play, or the finisher that ended the fight. */
  ultKind: UltKind | null = null;
  ultTime = 0;
  /** Seconds left of Mirka's muscles. */
  buff = 0;
  /** Seconds left frozen in ice. */
  frozen = 0;
  /** When the Santa hat was knocked off, or null. */
  hatOffAt: number | null = null;
  /** When the crocodile turned angry, or null. */
  angryAt: number | null = null;
  /** Shove away from the player, added to the attack's own position; it eases back. */
  knock = 0;
  /** Height kept from an interrupted leap; it falls back. */
  lift = 0;
  crocodilePace = 0;
  private stun = 0;
  private swingTime = swingDuration;
  private jumpTime = jumpDuration;
  private current: Attack = attacks[0];
  private attackTime = 0;
  private attackTarget = initialPlayerX;

  /** The player has read the briefing; the fight waits for it. */
  ready = false;

  /**
   * `dog`: the sidecar dog's scene, which ends in a handoff. `withDog`: the dog sits in the sidecar during
   * the fight. `startAt` skips the start of the intro, e.g. the crocodile rising after the dog's scene.
   */
  constructor(
    readonly moat: Moat,
    readonly dog: boolean,
    readonly driver: DriverId = 'janko',
    readonly withDog = false,
    startAt = 0,
  ) {
    this.time = startAt;
  }

  /** The briefing is up and the fight waits for the player. */
  get briefing() {
    return !this.dog && !this.ready && !this.outcome && this.time >= fightStart - 0.06;
  }

  /** How hard the crocodile is growling at the dog, 0–1. */
  get growl() {
    if (!this.dog) return 0;
    return Math.sin(Math.PI * MathUtils.clamp((this.time - DOG.growl + 0.2) / 0.85, 0, 1));
  }

  get ult() {
    return ults[this.driver];
  }

  get attack() {
    return this.current;
  }

  get angry() {
    return this.angryAt !== null;
  }

  private get pace() {
    return this.angry ? 0.8 : 1;
  }

  get windup() {
    return Math.min(1, this.attackTime / (this.attack.windup * this.pace));
  }

  get strike() {
    return MathUtils.clamp((this.attackTime - this.attack.windup * this.pace) / this.attack.strike, 0, 1);
  }

  get recovery() {
    return Math.max(0, (this.attackTime - this.attack.windup * this.pace - this.attack.strike)
      / (this.attack.rest * this.pace));
  }

  get active() {
    return !this.dog && this.time >= fightStart && !this.outcome;
  }

  get announceFight() {
    return this.active && this.time < fightStart + 0.85;
  }

  /** Mato is Elza now. */
  get elza() {
    return this.ultKind === 'ice' && this.ultTime >= ULT_TIMING.elzaStart && this.ultTime < ULT_TIMING.elzaEnd;
  }

  /** Seconds since the last swing started. */
  get swingElapsed() {
    return this.swingTime;
  }

  /** The player is in the middle of the ultimate's animation. */
  get ultBusy() {
    return this.ultKind !== null && this.ultTime < this.ult.busy;
  }

  /** The instant knock-out that ended the fight, if any. */
  get finisher(): UltKind | null {
    if (this.outcome !== 'win' || !this.ultKind) return null;
    return this.ult.finisher || this.flung ? this.ultKind : null;
  }

  /** Mirka punched it into the river. */
  flung = false;

  get ultReady() {
    return this.active && this.charge >= ULT_CHARGE && this.ultKind === null;
  }

  /** The crocodile is not attacking: dazed, frozen or hit by an ultimate. */
  get dazed() {
    return this.stun > 0 || this.frozen > 0 || this.ultBusy;
  }

  /** The moment to answer the attack. */
  get dangerCue() {
    if (this.dazed) return false;
    const timeUntilHit = this.attack.windup * this.pace + this.attack.strike * contact - this.attackTime;
    return timeUntilHit <= cueLead && this.strike < 1;
  }

  get swing() {
    return Math.min(1, this.swingTime / swingDuration);
  }

  get jumpHeight() {
    const t = Math.min(1, this.jumpTime / jumpDuration);
    return 4.4 * t * (1 - t);
  }

  /** Where the current attack puts the crocodile, without the shove. */
  private get attackX() {
    const recoil = this.attack.kind === 'slide' ? Math.sin(Math.PI * this.windup) * 0.88 : 0;
    const advance = MathUtils.smoothstep(this.strike, 0, contact);
    const recover = MathUtils.smoothstep(this.recovery, 0.73, 1);
    const target = Math.min(crocodileIdleX, this.attackTarget + bodyClearance);
    return MathUtils.lerp(crocodileIdleX + recoil, target, advance * (1 - recover));
  }

  get crocodileX() {
    if (this.dog) {
      // It comes out at the dog and snaps forward as it growls; it does not go back.
      return MathUtils.lerp(2.4, -0.36, MathUtils.smoothstep(this.time, 0.35, 1.8)) - 0.4 * this.growl;
    }
    return this.attackX + this.knock;
  }

  get readyToHit() {
    return this.crocodileX - this.playerX <= 2.04;
  }

  /** The fight is over and its result has played. */
  get done() {
    if (this.outcome === 'handoff') return true;
    if (this.outcome !== 'win') return false;
    return this.resultTime > ((this.finisher && resultLength[this.finisher]) || 2.26);
  }

  jump() {
    if (this.active && !this.ultBusy && this.jumpTime >= jumpDuration) this.jumpTime = 0;
  }

  swingBlade() {
    if (!this.active || this.ultBusy || this.swingTime < swingDuration) return false;
    this.swingTime = 0;
    return true;
  }

  /** Starts the character's ultimate once it is charged. */
  useUlt() {
    if (!this.ultReady) return false;
    this.charge = 0;
    this.ultKind = this.ult.kind;
    this.ultTime = 0;
    this.swingTime = swingDuration;
    if (this.ult.finisher) {
      this.outcome = 'win';
      this.resultTime = 0;
    }
    return true;
  }

  private nextAttack() {
    this.attackTime = 0;
    if (this.angry && this.current.kind === 'bite' && this.current !== secondBite) {
      this.current = secondBite;
      return;
    }
    const options = attacks.filter((attack) => attack.kind !== this.current.kind);
    this.current = options[Math.floor(Math.random() * options.length)];
  }

  /** Damages the crocodile; returns true if that ended the fight. */
  private wound(amount: number, shove: number, daze: number, events: MoatEvent[]) {
    this.crocodileHealth = Math.max(0, this.crocodileHealth - amount);
    this.crocodileHit = 0.33;
    this.knock += shove;
    this.stun = Math.max(this.stun, daze);
    this.hatOffAt ??= this.time;
    if (this.angryAt === null && this.crocodileHealth <= angryHealth) this.angryAt = this.time;
    events.push('hit');
    if (this.crocodileHealth) return false;
    this.outcome = 'win';
    this.resultTime = 0;
    return true;
  }

  /** Breaks off the attack in progress, keeping the crocodile where it is now. */
  private interrupt(daze: number) {
    const x = this.crocodileX;
    const height = this.crocodileHeight;
    this.nextAttack();
    this.attackTarget = this.playerX;
    this.knock = x - this.attackX;
    this.lift = height - this.baseHeight;
    this.stun = Math.max(this.stun, daze);
  }

  step(dt: number, direction: number): MoatEvent[] {
    const events: MoatEvent[] = [];
    const previous = this.time;
    this.time += dt;
    // The fight holds just before it starts until the player has read the briefing.
    if (!this.dog && !this.ready) this.time = Math.min(this.time, fightStart - 0.05);
    if (previous < 0.42 && this.time >= 0.42) events.push('splash');
    if (this.outcome) {
      const was = this.resultTime;
      this.resultTime += dt;
      this.swingTime += dt;
      this.jumpTime += dt;
      this.playerHit = Math.max(0, this.playerHit - dt);
      this.crocodileHit = Math.max(0, this.crocodileHit - dt);
      this.playerPace = MathUtils.damp(this.playerPace, 0, 14, dt);
      this.lift = MathUtils.damp(this.lift, 0, 9, dt);
      const at = (t: number) => was < t && this.resultTime >= t;
      if (this.outcome === 'win') this.finisherEvents(at, events);
      return events;
    }
    if (this.dog) {
      const at = (t: number) => previous < t && this.time >= t;
      for (const bark of DOG.barks) if (at(bark)) events.push('bark');
      if (at(DOG.growl - 0.15)) events.push('growl');
      if (at(DOG.whine)) events.push('whine');
      if (this.time >= DOG.handoff) this.outcome = 'handoff';
      return events;
    }
    if (!this.active) return events;

    if (this.ultKind) {
      const was = this.ultTime;
      this.ultTime += dt;
      if (this.ultEvents((t) => was < t && this.ultTime >= t, events)) return events;
    }
    this.buff = Math.max(0, this.buff - dt);

    const position = this.playerX;
    const movingSpeed = this.ultBusy ? 0 : this.swingTime < swingDuration ? 1.65 : 3.05;
    const limit = Math.min(arenaRight, this.crocodileX - bodyClearance);
    const next = MathUtils.clamp(position + direction * movingSpeed * dt, arenaLeft, Math.max(arenaLeft, limit));
    const playerStep = next - position;
    this.playerX = next;
    this.playerPace = MathUtils.damp(this.playerPace, Math.min(1, Math.abs(playerStep) / (dt * 3.05)), 16, dt);
    this.playerStride += playerStep * 5.2;
    if (!this.dangerCue && this.windup < 1) this.attackTarget = next;

    this.jumpTime += dt;
    const oldSwing = this.swingTime;
    this.swingTime += dt;
    this.playerHit = Math.max(0, this.playerHit - dt);
    this.crocodileHit = Math.max(0, this.crocodileHit - dt);
    const beforeX = this.crocodileX;

    const oldStrike = this.strike;
    if (this.dazed) {
      this.stun = Math.max(0, this.stun - dt);
      this.frozen = Math.max(0, this.frozen - dt);
    } else {
      this.attackTime += dt;
      this.knock = MathUtils.damp(this.knock, 0, 3.2, dt);
    }
    this.lift = MathUtils.damp(this.lift, 0, 9, dt);

    if (oldSwing < 0.25 && this.swingTime >= 0.25 && this.elza) {
      // Elza throws ice: it reaches from anywhere.
      events.push('freeze');
      if (this.wound(1, 0.45, 0, events)) return events;
    } else if (oldSwing < 0.25 && this.swingTime >= 0.25) {
      const strong = this.buff > 0;
      const inFlight = this.attack.parry && this.strike > 0 && this.strike < contact;
      if (strong && (this.readyToHit || (inFlight && this.crocodileX - this.playerX <= 2.3))) {
        // Mirka's punch sends it flying into the river.
        this.flung = true;
        this.knockOut(events, 'thud');
        this.outcome = 'win';
        this.resultTime = 0;
        return events;
      }
      if (inFlight && this.crocodileX - this.playerX <= 2.3) {
        // Swung into the leap: it is knocked back mid-air.
        this.interrupt(0.9);
        this.charge = Math.min(ULT_CHARGE, this.charge + 1);
        if (this.wound(1, 0.9, 0.9, events)) return events;
      } else if (this.readyToHit) {
        this.charge = Math.min(ULT_CHARGE, this.charge + 1);
        if (this.wound(1, 0.45, 0, events)) return events;
      }
    }
    if (!this.dazed && oldStrike < contact && this.strike >= contact && this.jumpHeight < this.attack.dodge
      && this.crocodileX - next <= this.attack.reach) {
      this.playerHealth--;
      this.playerHit = 0.42;
      this.playerX = Math.max(arenaLeft, this.playerX - 0.4);
      events.push('hit');
      if (!this.playerHealth) {
        this.outcome = 'loss';
        return events;
      }
    }
    if (this.recovery >= 1) this.nextAttack();
    this.crocodilePace = MathUtils.damp(this.crocodilePace,
      Math.min(1, Math.abs(this.crocodileX - beforeX) / (dt * 2.5)), 10, dt);
    return events;
  }

  /** Effects of a non-finishing ultimate; returns true if it won the fight. */
  private ultEvents(at: (t: number) => boolean, events: MoatEvent[]) {
    const T = ULT_TIMING;
    if (at(0.001)) events.push('ult');
    switch (this.ultKind) {
      case 'rifle':
        for (const shot of T.rifleShots) {
          if (at(shot - 0.12)) events.push('shot');
          if (at(shot) && this.wound(1, 0.3, 0.5, events)) return true;
        }
        if (at(0.05)) this.interrupt(1.5);
        break;
      case 'ice':
        if (at(0.05)) this.interrupt(T.iceHit + 0.5);
        if (at(T.iceHit)) {
          events.push('freeze');
          this.frozen = T.iceFreeze;
          if (this.wound(2, 0, 0, events)) return true;
        }
        break;
      case 'muscle':
        if (at(0.05)) {
          this.interrupt(0.8);
          this.buff = T.muscleTime;
        }
        break;
    }
    // The ultimate is spent once its animation is over and the ice has melted.
    const length = this.ultKind === 'ice' ? T.elzaEnd
      : this.ultKind === 'muscle' ? T.muscleTime : this.ult.busy + 0.6;
    if (this.ultTime >= length && this.buff <= 0) this.ultKind = null;
    return false;
  }

  private finisherEvents(at: (t: number) => boolean, events: MoatEvent[]) {
    const T = ULT_TIMING;
    switch (this.ultKind) {
      case 'forklift':
        if (at(0.001)) events.push('ult');
        if (at(T.forkliftScoop)) this.knockOut(events, 'thud');
        if (at(T.forkliftDrop)) events.push('splash');
        break;
      case 'plant':
        if (at(0.001)) events.push('ult');
        if (at(T.plantGrab)) this.knockOut(events, 'hit');
        if (at(T.plantSplash)) events.push('splash');
        break;
      case 'hammer':
        if (at(0.001)) events.push('ult');
        if (at(T.hammerHit)) this.knockOut(events, 'thud');
        break;
      case 'muscle':
        if (at(MUSCLE_SPLASH)) events.push('splash');
        break;
      case 'pikachu':
        if (at(0.001)) events.push('ult');
        if (at(T.pikachuZap - 0.25)) events.push('zap');
        if (at(T.pikachuZap)) this.knockOut(events, 'hit');
        break;
      default:
        if (at(1.77)) events.push('splash');
    }
  }

  private knockOut(events: MoatEvent[], sound: MoatEvent) {
    this.crocodileHealth = 0;
    this.crocodileHit = 0.33;
    this.hatOffAt ??= this.time;
    events.push(sound);
  }

  /** The crocodile's height without the leftover of an interrupted leap. */
  private get baseHeight() {
    if (this.dog) return -0.92 * (1 - MathUtils.smoothstep(this.time, 0.44, 1.49));
    const rise = MathUtils.smoothstep(this.time, 0.47, 1.96);
    const leap = this.attack.height * Math.sin(Math.PI * this.strike)
      * (1 - MathUtils.smoothstep(this.resultTime, 0, 0.48));
    const sink = this.outcome === 'win' && !this.finisher
      ? 1.06 * MathUtils.smoothstep(this.resultTime, 1.58, 2.22) : 0;
    return -0.92 * (1 - rise) + leap - sink;
  }

  get crocodileHeight() {
    return this.baseHeight + this.lift;
  }
}
