import { MathUtils, Vector3 } from 'three';
import type { RaceWorld } from '../versus/entities';
import type { Racer } from '../versus/racer';
import type { SnowPuffs } from './hill-art';
import { SledPhysics } from './sled-physics';
import { sledOf } from './specials';
import { awardStyle } from './style';
import './hill-jumps.css';

/**
 * Tricks in the air on the hill of "Sánkovačka z kopca": every jump on the way down (the kickers and the ice
 * run's kicker of ./hill-jumps.ts, the hump of ./hill-obstacles.ts, the ramp over the stream) shares them.
 *
 * In the air, on the arrows (a controller: the left stick):
 * - ↑ salto dopredu, ↓ salto dozadu (the sled and the rider turn over, `SledPhysics.flip`);
 * - ← / → vrtuľa, a 360° spin (`SledPhysics.trickSpin`);
 * - ↑ + ← / → „Superman“: the rider lets the legs fly out behind and stretches out, holding on (`SledPhysics.superman`).
 * Let go and a nearly finished turn finishes itself. Tricks in one jump add up; land with every turn finished,
 * the sled level and back on the sled, and it is a burst of speed and style points (`awardStyle`); land in the
 * middle of a trick and it is head first into the snow („Kde je hore?“) and a short daze.
 *
 * While a jump is near or in the air, the player's half of the screen shows what to press.
 */

const TAU = Math.PI * 2;
const PITCH_RATE = 8.5;
const YAW_RATE = 9.5;
/** A turn released within this much of whole finishes itself. */
const SNAP = 1.3;
/** How far off whole a turn may land and still count as clean (radians). */
const CLEAN_PITCH = 0.5;
const CLEAN_YAW = 0.6;
/** Superman: how fast the rider stretches out and back, and how long fully out counts as the trick. */
const STRETCH_RATE = 5;
const TUCK_RATE = 5.5;
const SUPERMAN_HOLD = 0.3;
/** Jumps shorter than this (the fork's moguls) are not for tricks. */
const MIN_AIR = 0.55;
const AIR_GRAVITY = 12;
/** How far ahead (m) the prompt appears before a jump. */
const HINT_AHEAD = 32;

const pick = <T>(list: readonly T[]) => list[Math.floor(Math.random() * list.length)];

type BotPlan = 'flip' | 'backflip' | 'spin' | 'superman' | null;

type Session = {
  sled: SledPhysics;
  splashes: number;
  /** Seconds fully stretched out as Superman, and whether it already counts. */
  stretched: number;
  superman: boolean;
  bot: BotPlan;
};

/** What a jump's tricks come to: the names, the points and whether it all landed. */
function score(sled: SledPhysics, superman: boolean, live = false) {
  // In the air only the turns done so far count; on landing the nearest whole turn (the rest is how far off it landed).
  const turns = (angle: number) => (live ? Math.sign(angle) * Math.floor((Math.abs(angle) + CLEAN_PITCH) / TAU) : Math.round(angle / TAU));
  const pitch = turns(sled.flip);
  const yaw = turns(sled.trickSpin);
  const names: string[] = [];
  let points = 0;
  const times = (n: number, one: string, two: string, many: string) => (n === 1 ? one : n === 2 ? two : many);
  if (pitch > 0) {
    names.push(times(pitch, 'Salto dopredu', 'Dvojité salto dopredu', `${pitch}× salto dopredu`));
    points += 25 * pitch + (pitch > 1 ? 10 : 0);
  } else if (pitch < 0) {
    names.push(times(-pitch, 'Salto dozadu', 'Dvojité salto dozadu', `${-pitch}× salto dozadu`));
    points += 30 * -pitch + (pitch < -1 ? 10 : 0);
  }
  if (yaw !== 0) {
    names.push(times(Math.abs(yaw), 'Vrtuľa', 'Dvojitá vrtuľa', `${Math.abs(yaw)}× vrtuľa`));
    points += 15 * Math.abs(yaw);
  }
  if (superman) {
    names.push('Superman');
    points += 20;
  }
  // A combo of different tricks in one jump is worth half as much again.
  if (names.length > 1) points = Math.round(points * 1.5);
  return { names, points, pitchOff: sled.flip - pitch * TAU, yawOff: sled.trickSpin - yaw * TAU };
}

/** The prompt in a player's half of the screen. */
class TrickPrompt {
  private readonly node: HTMLElement;
  private readonly title: HTMLElement;
  private readonly done: HTMLElement;
  private shown = '';

  constructor(half: HTMLElement, pad: boolean) {
    this.node = document.createElement('div');
    this.node.className = 'hj-tricks';
    this.node.hidden = true;
    this.title = document.createElement('div');
    this.title.className = 'hj-title';
    const list = document.createElement('div');
    list.className = 'hj-list';
    const rows: [string, string][] = [
      ['↑', 'salto dopredu'],
      ['↓', 'salto dozadu'],
      ['← / →', 'vrtuľa'],
      ['↑ + ← / →', '„Superman“'],
    ];
    for (const [keys, name] of rows) {
      const row = document.createElement('div');
      const key = document.createElement('b');
      key.textContent = keys;
      row.append(key, ` ${name}`);
      list.append(row);
    }
    if (pad) {
      const note = document.createElement('div');
      note.className = 'hj-pad';
      note.textContent = 'ľavá páčka';
      list.append(note);
    }
    this.done = document.createElement('div');
    this.done.className = 'hj-done';
    this.node.append(this.title, list, this.done);
    half.append(this.node);
  }

  /** `state`: null hides it; 'ready' before a jump; 'air' in the air (with the tricks so far), 'finish' when an unfinished trick is about to land. */
  show(state: 'ready' | 'air' | 'finish' | null, done = '') {
    const key = `${state}|${done}`;
    if (key === this.shown) return;
    this.shown = key;
    this.node.hidden = state === null;
    if (state === null) return;
    this.node.classList.toggle('hj-ready', state === 'ready');
    this.node.classList.toggle('hj-finish', state === 'finish');
    this.title.textContent = state === 'ready' ? 'Skok! Vo vzduchu triky:' : state === 'finish' ? 'Dokonči trik!' : 'Triky vo vzduchu!';
    this.done.textContent = done;
  }

  dispose() {
    this.node.remove();
  }
}

export class HillTricks {
  private readonly sessions = new Map<Racer, Session>();
  private readonly prompts = new Map<Racer, TrickPrompt | null>();
  /** Where the jumps are (route distance), for the prompt before them. */
  private readonly spots: number[] = [];

  constructor(
    private readonly world: RaceWorld,
    private readonly puffs: SnowPuffs,
    private readonly sign: number,
    /** The stretch of the route the tricks are for (the downhill run, before the dogs). */
    private readonly lo: number,
    private readonly hi: number,
  ) {}

  /** A jump at route distance `at`, for the prompt that comes before it. */
  addSpot(at: number) {
    this.spots.push(at);
  }

  private prompt(racer: Racer) {
    if (racer.isBot) return null;
    if (!this.prompts.has(racer)) {
      const half = document.querySelector<HTMLElement>(`.vs-hud .vs-half.vs-player-${racer.index}`);
      // The HUD may not be there yet in the first frame; try again next time.
      if (!half) return null;
      this.prompts.set(racer, new TrickPrompt(half, racer.device !== 'keyboard'));
    }
    return this.prompts.get(racer) ?? null;
  }

  update(dt: number) {
    for (const racer of this.world.racers) {
      const sled = sledOf(racer);
      if (!sled) continue;
      const session = this.sessions.get(racer);
      if (!session) {
        this.settle(sled, dt);
        if (this.canStart(sled)) this.start(racer, sled);
        else {
          this.prompt(racer)?.show(this.jumpAhead(sled) ? 'ready' : null);
          continue;
        }
      }
      const current = this.sessions.get(racer)!;
      if (sled.splashes !== current.splashes || !sled.airborne) {
        this.land(racer, current);
        continue;
      }
      this.fly(racer, current, dt);
    }
  }

  private inRun(sled: SledPhysics) {
    return sled.at >= this.lo && sled.at <= this.hi;
  }

  private jumpAhead(sled: SledPhysics) {
    if (!this.inRun(sled) || sled.speed < 4 || sled.finished) return false;
    return this.spots.some((at) => {
      const d = (at - sled.at) * this.sign;
      return d > 0 && d < HINT_AHEAD;
    });
  }

  private airTime(sled: SledPhysics) {
    const h = Math.max(0, sled.height);
    return (sled.lift + Math.sqrt(sled.lift * sled.lift + 2 * AIR_GRAVITY * h)) / AIR_GRAVITY;
  }

  private canStart(sled: SledPhysics) {
    return sled.airborne && this.inRun(sled) && sled.lift > 0 && this.airTime(sled) > MIN_AIR;
  }

  private start(racer: Racer, sled: SledPhysics) {
    // A leftover angle from the last landing is gone by now.
    sled.flip = sled.trickSpin = sled.superman = 0;
    let bot: BotPlan = null;
    if (racer.isBot) {
      // The computer tries something simple now and then, what the jump has time for.
      const air = this.airTime(sled);
      const options: BotPlan[] = [];
      if (air > 0.95) options.push('flip', 'flip', 'backflip');
      if (air > 0.85) options.push('spin');
      if (air > 0.8) options.push('superman');
      if (options.length && Math.random() < 0.6) bot = pick(options);
    }
    this.sessions.set(racer, { sled, splashes: sled.splashes, stretched: 0, superman: false, bot });
  }

  /** The input for the tricks: the player's arrows, or the computer's plan. */
  private controls(racer: Racer, session: Session) {
    const sled = session.sled;
    if (!racer.isBot) {
      const input = sled.rawInput;
      return { up: input.throttle, down: input.brake, steer: Math.abs(input.steer) > 0.5 ? Math.sign(input.steer) : 0 };
    }
    const go = (angle: number) => Math.abs(angle) < TAU - 0.45;
    switch (session.bot) {
      case 'flip':
        return { up: go(sled.flip), down: false, steer: 0 };
      case 'backflip':
        return { up: false, down: go(sled.flip), steer: 0 };
      case 'spin':
        return { up: false, down: false, steer: go(sled.trickSpin) ? 1 : 0 };
      case 'superman': {
        const hold = !session.superman;
        return { up: hold, down: false, steer: hold ? -1 : 0 };
      }
      default:
        return { up: false, down: false, steer: 0 };
    }
  }

  private fly(racer: Racer, session: Session, dt: number) {
    const sled = session.sled;
    const { up, down, steer } = this.controls(racer, session);
    const stretching = up && steer !== 0;
    // Superman first: stretched out, the sled does not turn.
    sled.superman = MathUtils.clamp(sled.superman + (stretching ? STRETCH_RATE : -TUCK_RATE) * dt, 0, 1);
    if (sled.superman > 0.9) {
      session.stretched += dt;
      if (session.stretched >= SUPERMAN_HOLD && !session.superman) {
        session.superman = true;
        if (!racer.isBot) this.world.sound('pickup', racer);
      }
    }
    const free = sled.superman < 0.05 && !stretching;
    const finish = (angle: number) => {
      const nearest = Math.round(angle / TAU) * TAU;
      const off = nearest - angle;
      return Math.abs(off) < SNAP ? MathUtils.clamp(off * 9, -6, 6) : 0;
    };
    let pitch = 0;
    if (free && up) pitch = PITCH_RATE;
    else if (free && down) pitch = -PITCH_RATE;
    else pitch = finish(sled.flip);
    sled.flip += pitch * dt;
    let yaw = 0;
    if (free && steer !== 0 && !up && !down) yaw = steer * YAW_RATE;
    else yaw = finish(sled.trickSpin);
    sled.trickSpin += yaw * dt;

    const prompt = this.prompt(racer);
    if (prompt) {
      const now = score(sled, session.superman, true);
      const whole = score(sled, session.superman);
      const unfinished = Math.abs(whole.pitchOff) > CLEAN_PITCH || Math.abs(whole.yawOff) > CLEAN_YAW || sled.superman > 0.35;
      const landing = sled.lift < 0 && this.airTime(sled) < 0.35;
      const done = now.names.length ? `${now.names.join(' + ')} · ${now.points} b.` : '';
      prompt.show(landing && unfinished ? 'finish' : 'air', done);
    }
  }

  private land(racer: Racer, session: Session) {
    this.sessions.delete(racer);
    this.prompt(racer)?.show(null);
    const sled = session.sled;
    if (sled.splashes !== session.splashes) {
      // Into the stream mid-trick: the splash says it all.
      sled.flip = sled.trickSpin = sled.superman = 0;
      return;
    }
    const result = score(sled, session.superman);
    sled.flip = result.pitchOff;
    sled.trickSpin = result.yawOff;
    const clean = Math.abs(result.pitchOff) < CLEAN_PITCH && Math.abs(result.yawOff) < CLEAN_YAW && sled.superman < 0.35;
    if (clean) {
      if (result.points > 0) {
        const count = result.names.length;
        sled.addBoost(1.1 + 0.03 * Math.min(3, count - 1 + Math.floor(result.points / 50)), 1.4 + 0.25 * count);
        sled.speed /= 0.93; // no thump on a clean landing
        this.world.sound('boost', racer);
        awardStyle(racer.index, result.points, result.names.join(' + '));
      }
      return;
    }
    // Landed in the middle of a trick: head first into the snow.
    const belly = sled.superman >= 0.35;
    sled.speed *= 0.35;
    sled.stunned = Math.max(sled.stunned, 1);
    sled.recovery = 1;
    sled.boosting = false;
    racer.rig.shake = 0.8;
    racer.crashes++;
    this.world.screen(racer, 'snow', 1.2);
    this.puffs.burst(this.world.track.route.coord(sled.at, sled.lane, 0.4).position, new Vector3(0, 2.5, 0), 26, 3, 0.09);
    this.world.sound('hit', racer);
    this.world.say(
      racer,
      belly
        ? pick(['Superman pristál na bruchu! 🦸', 'Lietať viem, pristávať nie.', 'Kde sú moje sane?!'])
        : pick(['Kde je hore? 🙃', 'Hlavou do snehu! ☃️', 'To nebolo saltíčko, to bol kotrmelec.', 'Svet sa točí… 😵']),
      1.8,
    );
  }

  /** After a landing the leftover angles and the stretch unwind. */
  private settle(sled: SledPhysics, dt: number) {
    if (sled.flip !== 0) {
      sled.flip = MathUtils.damp(sled.flip, 0, 7, dt);
      if (Math.abs(sled.flip) < 0.01) sled.flip = 0;
    }
    if (sled.trickSpin !== 0) {
      sled.trickSpin = MathUtils.damp(sled.trickSpin, 0, 7, dt);
      if (Math.abs(sled.trickSpin) < 0.01) sled.trickSpin = 0;
    }
    if (sled.superman !== 0) sled.superman = Math.max(0, sled.superman - TUCK_RATE * 1.5 * dt);
  }

  dispose() {
    for (const prompt of this.prompts.values()) prompt?.dispose();
    this.prompts.clear();
    for (const racer of this.world.racers) {
      const sled = sledOf(racer);
      if (sled) sled.flip = sled.trickSpin = sled.superman = 0;
    }
  }
}
