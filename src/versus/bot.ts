import { MathUtils } from 'three';
import { icePatches, RAMP_HALF_WIDTH, RAMP_LENGTH } from '../route';
import type { RacerInput } from './devices';
import type { Danger, RaceWorld } from './entities';
import type { Gate } from './obstacles';
import type { Racer } from './racer';
import type { Slot } from './loadout';

/** What the computer driver can find out about the race beyond the racers and the track. */
export interface BotSenses {
  /** Slicks, flowers and moving obstacles that would catch `racer`. */
  dangers(racer: Racer): Danger[];
  /** Traffic lights, and the race time they run on. */
  readonly gates: readonly Gate[];
  readonly gateTime: number;
  /** Weapon boxes and eggs still on the road. */
  boxes(): { at: number; lane: number }[];
  eggs(): { at: number; lane: number }[];
}

/** Seconds between two looks at the road: how quickly it reacts. */
const REACTION = 0.2;
/** How hard each kind of trouble counts when choosing where on the road to drive. */
const WEIGHT = { hard: 12, slick: 7, ice: 4 };
/** Rubber band: top speed when level with the player, and how much it changes per metre of lead. */
const PACE = 0.95;
const PACE_PER_METRE = 0.0011;
const PACE_MIN = 0.88;
const PACE_MAX = 1.0;

type Trouble = Danger & { weight: number };

/**
 * The computer opponent. Every frame it gives the race the same input a player's controller would, and
 * uses its weapons through the same loadout: it looks a little way down the road, picks the line that
 * misses hazards, slicks and obstacles and catches boxes and eggs, lines up for the jumps, stops at the
 * red light, burns nitro on clear stretches and throws at the player when the shot is good.
 * It drives well but not perfectly, and a gentle rubber band keeps the race close.
 */
export class BotDriver {
  input: RacerInput = { throttle: false, brake: false, steer: 0, nitro: false };
  private target: number;
  private look = 0;
  private wobble = 0;
  private wobbleTime = 0;
  private nitroOn = false;
  private nitroDelay = 1;
  private weaponWait = 2 + Math.random() * 2;
  private hold = false;
  private brake = false;
  private readonly baseTop: number;
  /** A sled bot in the mood to ride in the player's slipstream; it changes its mind every few seconds. */
  private drafty = false;
  private moodTime = 0;

  constructor(
    readonly racer: Racer,
    private readonly world: RaceWorld,
    private readonly senses: BotSenses,
  ) {
    // Its own copy, so the rubber band does not touch the shared vehicle stats.
    racer.kart.stats = { ...racer.kart.stats };
    this.baseTop = racer.kart.stats.topSpeed;
    this.target = racer.kart.lane;
  }

  private get kart() {
    return this.racer.kart;
  }

  private get rival(): Racer | undefined {
    return this.world.racers.find((other) => other !== this.racer);
  }

  /** Distance along the road from the bot to `at`, positive ahead. */
  private ahead(at: number) {
    return (at - this.kart.at) * this.kart.sign;
  }

  update(dt: number, racing: boolean) {
    const kart = this.kart;
    if (!racing || kart.finished) {
      this.input = { throttle: false, brake: false, steer: 0, nitro: false };
      return;
    }
    this.pace();
    this.look -= dt;
    if (this.look <= 0) {
      this.look = REACTION * (0.8 + Math.random() * 0.4);
      this.plan();
    }
    this.moodTime -= dt;
    if (this.moodTime <= 0) {
      this.moodTime = 3 + Math.random() * 4;
      this.drafty = !!this.racer.sled && Math.random() < 0.5;
    }
    this.wobbleTime -= dt;
    if (this.wobbleTime <= 0) {
      this.wobbleTime = 1.2 + Math.random() * 2;
      this.wobble = (Math.random() - 0.5) * 0.3;
    }
    this.steer();
    this.useWeapons(dt);
  }

  /** Slower when ahead of the player, a little quicker when behind. */
  private pace() {
    const rival = this.rival;
    const lead = rival && !rival.kart.finished ? this.kart.progress - rival.kart.progress : 0;
    const factor = MathUtils.clamp(PACE - lead * PACE_PER_METRE, PACE_MIN, PACE_MAX);
    this.kart.stats.topSpeed = this.baseTop * factor;
  }

  /** The edges of the road where the kart can be at `at`, in lane coordinates. */
  private limits(at: number) {
    const a = this.kart.clampLane(at, -50),
      b = this.kart.clampLane(at, 50);
    return [Math.min(a, b) + 0.12, Math.max(a, b) - 0.12] as const;
  }

  private troubles(): Trouble[] {
    const kart = this.kart;
    const list: Trouble[] = this.track.hazards.map((hazard) => ({
      at: hazard.at,
      lane: hazard.lane,
      halfAlong: 1.05,
      halfAcross: hazard.width,
      weight: WEIGHT.hard,
    }));
    for (const danger of this.senses.dangers(this.racer)) {
      // Slicks and flowers are short; obstacles are wider along the road.
      list.push({ ...danger, weight: danger.halfAlong < 2 ? WEIGHT.slick : WEIGHT.hard });
    }
    if (kart.icy) {
      for (const patch of icePatches.get(this.track.route) ?? []) {
        list.push({ at: patch.at, lane: patch.lane, halfAlong: patch.length / 2, halfAcross: patch.halfWidth, weight: WEIGHT.ice });
      }
    }
    return list;
  }

  private get track() {
    return this.world.track;
  }

  /** Chooses the line to drive: the lane with the least trouble over the next stretch of road. */
  private plan() {
    const kart = this.kart;
    const speed = Math.max(kart.speed, 8);
    const reachAhead = MathUtils.clamp(speed * 1.7, 22, 50);
    // How fast the kart can really move across the road, with some margin.
    const lateral = Math.max(1.5, Math.min(7.7, speed * 0.43) * kart.stats.grip * (kart.slipping > 0 || kart.onIce ? 0.3 : 0.5));
    const laneIn = (target: number, distance: number) => {
      const reach = (lateral * Math.max(0, distance)) / speed;
      return kart.lane + MathUtils.clamp(target - kart.lane, -reach, reach);
    };
    const [low, high] = this.limits(kart.at + kart.sign * 10);
    const troubles = this.troubles().filter((t) => {
      const d = this.ahead(t.at);
      return d > -t.halfAlong && d < reachAhead;
    });
    const moats = this.track.route.moats
      .map((moat) => this.ahead(moat.at) - moat.gap / 2)
      .filter((d) => d > -1 && d < reachAhead + 15);
    const wantBox = !this.racer.loadout.hasBonus;
    const pickups = [
      ...(wantBox ? this.senses.boxes().map((box) => ({ ...box, value: 2.5 })) : []),
      ...this.senses.eggs().map((egg) => ({ ...egg, value: 2.2 })),
    ].filter((p) => {
      const d = this.ahead(p.at);
      return d > 1.5 && d < reachAhead;
    });
    const rival = this.rival;
    const half = this.racer.halfWidth;

    let best = this.target,
      bestCost = Infinity,
      bestBlocked = false;
    const count = 13;
    for (let i = 0; i < count; i++) {
      const lane = low + ((high - low) * i) / (count - 1);
      // Changing line costs a little, so it does not dither between two equal ones.
      let cost = Math.abs(lane - this.target) * 0.35 + Math.abs(lane) * 0.05;
      let blocked = false;
      for (const t of troubles) {
        const d = Math.max(0, this.ahead(t.at) - t.halfAlong);
        const there = laneIn(lane, d);
        const clear = Math.abs(there - t.lane) - (t.halfAcross + half + 0.3);
        if (clear < 0) {
          cost += t.weight * (1 + Math.min(2, -clear)) * (1.6 - d / reachAhead);
          if (t.weight === WEIGHT.hard && d < Math.max(6, speed * 0.45)) blocked = true;
        } else if (clear < 0.5) {
          cost += (0.5 - clear) * 2;
        }
      }
      for (const d of moats) {
        // Line up with the ramp well before its foot.
        const there = laneIn(lane, Math.max(0, d - RAMP_LENGTH));
        const off = Math.abs(there) - (RAMP_HALF_WIDTH - 0.35);
        if (off > 0) cost += 40 + off * 20;
      }
      for (const p of pickups) {
        const there = laneIn(lane, this.ahead(p.at));
        if (Math.abs(there - p.lane) < 0.55) cost -= p.value;
      }
      if (rival && !rival.kart.finished) {
        // Do not drive into the back of the player.
        const d = this.ahead(rival.kart.at);
        if (d > 0 && d < 9 && Math.abs(laneIn(lane, d) - rival.kart.lane) < half + rival.halfWidth + 0.2) cost += 2.5;
        // On a sled, now and then it tucks in behind for the slipstream (src/sledding/sled-tricks.ts).
        if (this.drafty && d > 2 && d < 10 && Math.abs(laneIn(lane, d) - rival.kart.lane) < 0.6) cost -= 3.2;
      }
      if (cost < bestCost) {
        bestCost = cost;
        best = lane;
        bestBlocked = blocked;
      }
    }
    this.target = best;
    this.brake = this.mustStop();
    this.hold = bestBlocked && kart.speed > 6;
    const clear = !bestBlocked && bestCost < 3 && moats.every((d) => d > 45 || d < 0);
    this.planNitro(clear);
  }

  /** A red light ahead it cannot get through in time. */
  private mustStop() {
    const kart = this.kart;
    for (const gate of this.senses.gates) {
      const d = this.ahead(gate.at);
      if (d < 0 || d > 60) continue;
      const time = this.senses.gateTime;
      const arrive = d / Math.max(kart.speed, 4);
      const stopping = (kart.speed * kart.speed) / (2 * 24) + 3;
      // Red now or by the time it gets there (with a little margin either side).
      const red = [0, 0.5, 1].some((k) => gate.red(time + arrive * k)) || gate.red(time + arrive + 0.4);
      if (red && d < stopping + 8) return true;
    }
    return false;
  }

  private planNitro(clear: boolean) {
    const kart = this.kart;
    if (this.nitroOn) {
      if (kart.nitroCharge < 0.05 || !clear || this.brake || kart.stunned > 0) this.nitroOn = false;
      return;
    }
    if (kart.nitroCharge < 0.97 || !clear || this.brake || kart.airborne) return;
    this.nitroDelay -= this.look;
    if (this.nitroDelay > 0) return;
    this.nitroDelay = 0.5 + Math.random() * 2.5;
    this.nitroOn = true;
  }

  private steer() {
    const kart = this.kart;
    const error = this.target + this.wobble - kart.lane;
    const steerSpeed = Math.max(0.5, Math.min(7.7, kart.speed * 0.43) * kart.stats.grip);
    // Wanted speed across the road, turned into a stick position (lane moves by -sign·steer·steerSpeed).
    const across = MathUtils.clamp(error * 3, -6, 6);
    const steer = Math.abs(error) < 0.04 ? 0 : MathUtils.clamp((-kart.sign * across) / steerSpeed, -1, 1);
    const stop = this.brake;
    this.input = {
      throttle: !stop && !this.hold,
      brake: stop,
      steer,
      nitro: this.nitroOn && !stop && !this.hold,
    };
  }

  // ---------------------------------------------------------------- Weapons

  private useWeapons(dt: number) {
    this.weaponWait -= dt;
    if (this.weaponWait > 0) return;
    this.weaponWait = 0.2;
    const loadout = this.racer.loadout;
    const slots = loadout.all;
    const choice = slots.findIndex((slot) => this.ready(slot) && this.wants(slot));
    if (choice < 0) return;
    if (loadout.active !== choice) {
      // Like a player cycling with W/Y: switching takes a moment.
      loadout.active = choice;
      this.weaponWait = 0.3;
      return;
    }
    if (loadout.fire(this.racer, this.world)) this.weaponWait = 2 + Math.random() * 2.5;
  }

  private ready(slot: Slot) {
    if (slot.kind === 'bonus') return slot.charges > 0;
    if (slot.kind === 'ability') return slot.wait <= 0 && !this.racer.loadout.running;
    return slot.wait <= 0;
  }

  /** Whether now is a good moment for this weapon or ability. */
  private wants(slot: Slot) {
    const kart = this.kart;
    const rival = this.rival;
    if (!rival || kart.airborne) return false;
    const gap = rival.kart.progress - kart.progress;
    const across = Math.abs(rival.kart.lane - kart.lane);
    const open = !rival.kart.finished && rival.kart.immune <= 0;
    const id = slot.kind === 'ability' ? slot.ability.id : slot.weapon.id;
    switch (id) {
      case 'snowball':
        return open && gap > 5 && gap < 40 && across < 0.6;
      case 'homing':
        return open && gap > 4 && gap < 110;
      case 'mega-nitro':
        return this.straight(40) || (gap > -15 && gap < 0);
      case 'dish-throw':
        return open && gap > 5 && gap < 45 && across < 1.5;
      case 'gavel-throw':
        return open && gap > 5 && gap < 80;
      case 'flower-seed':
        return open && ((gap > 10 && gap < 70) || (gap < -6 && gap > -45));
      case 'teleport':
        // The entry portal opens 18–32 m ahead and the exit 35 m past it.
        return !this.brake && this.straight(70);
      // The sleds' tricks (src/sledding/specials.ts).
      case 'sled-rocket':
        return !this.brake && !kart.airborne && (this.straight(35) || gap > 0) && Math.random() < 0.5;
      case 'sled-spin':
        return (Math.abs(gap) < 4 && across < 1.6) || (gap < 0 && gap > -10 && Math.random() < 0.15);
      case 'sled-bath':
        // Bubbles and soap for whoever is close behind.
        return open && gap < -2 && gap > -15 && across < 3;
      case 'sled-moo':
        return !this.brake && !kart.airborne && (this.straight(45) || gap > 0) && Math.random() < 0.5;
      case 'sled-granny':
        // Grandma goes after the one ahead; rarely after the one behind.
        return open && (gap > 3 || (gap < -8 && Math.random() < 0.01));
      case 'dog-tow':
      case 'muscle-push':
      case 'forklift':
      case 'ice-queen':
        return kart.speed > 8 && !this.brake && this.straight(65);
      default:
        // The sled course's presents (src/sledding/gift-items.ts) know when they are worth using.
        if (slot.kind !== 'ability' && slot.weapon.botWants) return open && slot.weapon.botWants(this.racer, rival, gap, across);
        // The vehicle's slick: dropped in front of a player close behind.
        return slot.kind === 'weapon' && slot.weapon.tier === 'slick' && open && gap < -3 && gap > -22 && across < 1.1;
    }
  }

  /** No jump or traffic light within `distance` metres. */
  private straight(distance: number) {
    const moats = this.track.route.moats.every((moat) => {
      const d = this.ahead(moat.at);
      return d < -5 || d > distance;
    });
    const gates = this.senses.gates.every((gate) => {
      const d = this.ahead(gate.at);
      return d < 0 || d > distance;
    });
    return moats && gates;
  }
}
