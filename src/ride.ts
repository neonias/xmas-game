import { MathUtils } from 'three';
import { EggRace } from './egg-race';
import { vehicles, type VehicleSpec } from './vehicle-specs';
import {
  type Leg,
  type Moat,
  direction,
  fuelStation,
  fuelTurnout,
  hippoSpot,
  mayorSpot,
  iceAt,
  type IcePatch,
  legPlan,
  neighborStop,
  sisterStop,
  pizzaCoins,
  pizzaRoute,
  RAMP_HALF_WIDTH,
  RAMP_HEIGHT,
  rampProgress,
  TREE_FALL_DISTANCE,
} from './route';

export type Upgrade = 'helmet' | 'sidecar';
type EggPickup = { elapsed: number; clean: boolean };
export type Checkpoint =
  | { phase: 'outbound' | 'delivery' | 'pizza-home' | 'choose'; upgrade: null }
  | { phase: 'eggs' | 'neighbor' | 'cake' | 'neighbor-return' | 'gift' | 'revealed'; upgrade: Upgrade }
  | { phase: 'eggs-return'; upgrade: Upgrade; pickup: EggPickup; race?: boolean };
/** Seconds the scooter stays put while the driver finds the handbrake. */
export const HANDBRAKE_HOLD = 2.2;
export type DriveInput = { throttle: boolean; brake: boolean; nitro: boolean; steer: number };
export type Tool = 'wrench' | 'tape';
export type Damage = 'wheel' | 'glass';
export const repairTools: Record<Damage, Tool> = { wheel: 'wrench', glass: 'tape' };
export type Repair = {
  damage: Damage;
  progress: number;
  fromAt: number;
  fromLane: number;
  fromFacing: number;
};
export type RideEvent =
  | 'coin'
  | 'hit'
  | 'egg-lost'
  | 'splash'
  | 'jump'
  | 'arrived'
  | 'timeout'
  | 'bark'
  | 'fuel-low'
  | 'fuel-empty'
  | 'ice'
  | 'hippo'
  | 'handbrake'
  | 'mayor-out'
  | 'mayor-hit'
  | 'mayor-miss'
  | 'repaired';
export const PRICE = 10;
/** What the bus driver asks for a canister of fuel. */
export const FUEL_PRICE = 2;
export const STARTING_EGGS = 5;
export const REQUIRED_EGGS = 3;
type TimedLeg = Exclude<Leg, 'outbound' | 'neighbor'>;
export const RIDE_LIMITS: Record<TimedLeg, number> = { delivery: 40, eggs: 45, 'eggs-return': 45 };
const DOG_FALL_REACTION_DISTANCE = TREE_FALL_DISTANCE - 5;
const SAVE_KEY = 'xmas-scooter.checkpoint';

export function loadCheckpoint(): Checkpoint | null {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return null;
    const save = JSON.parse(raw);
    if (save?.version !== 1 && save?.version !== 2 && save?.version !== 3) return null;
    const { phase, upgrade, pickup } = save;
    if (phase === 'outbound' || phase === 'delivery' || phase === 'pizza-home' || phase === 'choose') {
      return upgrade === null ? { phase, upgrade } : null;
    }
    if (upgrade !== 'helmet' && upgrade !== 'sidecar') return null;
    if (phase === 'eggs-return') {
      if (
        typeof pickup?.elapsed !== 'number' ||
        !(pickup.elapsed > 0 && pickup.elapsed <= RIDE_LIMITS.eggs) ||
        typeof pickup.clean !== 'boolean'
      )
        return null;
      return {
        phase, upgrade, pickup: { elapsed: pickup.elapsed, clean: pickup.clean },
        ...(typeof save.race === 'boolean' ? { race: save.race } : {}),
      };
    }
    if (phase === 'gift' && save.version === 1) return { phase: 'neighbor', upgrade };
    if (phase === 'gift' && save.version === 2) return { phase: 'neighbor-return', upgrade };
    if (
      phase === 'eggs' ||
      phase === 'neighbor' ||
      phase === 'cake' ||
      phase === 'neighbor-return' ||
      phase === 'gift' ||
      phase === 'revealed'
    )
      return { phase, upgrade };
    return null;
  } catch {
    return null;
  }
}

export function saveCheckpoint(checkpoint: Checkpoint) {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify({ version: 3, ...checkpoint }));
  } catch {
    // A blocked browser storage setting still permits play in this tab.
  }
}

const WALK_SPEED = 2.45;
const WALK_WIDTH = 13;
const MOUNT_DISTANCE = 1.55;
const STEP_DURATION = 0.42;
const FUEL_WARNING = 0.3;

type FootMode = 'dismounting' | 'walking' | 'mounting';
type MountResult = 'dismounted' | 'mounting' | 'moving' | 'unsafe' | 'too-far' | 'busy' | 'damaged';
type FuelAction = 'take' | 'fill';
export type OnFoot = {
  mode: FootMode;
  at: number;
  lane: number;
  facing: number;
  pace: number;
  stride: number;
  transition: number;
  fromAt: number;
  fromLane: number;
  fromFacing: number;
};

export class Ride {
  readonly data;
  readonly sign;
  upgrade: Upgrade | null;
  at: number;
  lane = 0;
  speed = 0;
  height = 0;
  lift = 0;
  steer = 0;
  slope = 0;
  readonly timeLimit: number | null;
  readonly race: EggRace | null;
  elapsed = 0;
  recovery = 0;
  airborne = false;
  splashMoat: Moat | null = null;
  nitroCharge = 1;
  boosting = false;
  foot: OnFoot | null = null;
  damage: Damage | null = null;
  repair: Repair | null = null;
  glassPatched = false;
  eggs: number;
  carryingFuel = false;
  streetReturning = false;
  /** Ice patches exist only in the Christmas theme. */
  icy = false;
  /** The vehicle's size and repair spots. Switching vehicles mid-ride swaps it. */
  vehicle: VehicleSpec = vehicles.scooter;
  onIce = false;
  /** Sideways slide in metres per second, relative to the rider. */
  slide = 0;
  private readonly iceVisits = new Set<IcePatch>();
  private greetedHippo = false;
  /** The mayor waits in his bush on this ride. */
  mayorAhead = false;
  private mayorState: 'hidden' | 'out' | 'done' = 'hidden';
  /** The handbrake is still on: the first try to ride off goes nowhere. */
  handbrakeOn = false;
  private handbrakeHold = 0;
  private fuelFillAt: number | null = null;
  readonly collected = new Set<string>();
  /** Coins already paid out on this ride (the fuel). */
  spent = 0;
  private readonly impacts = new Set<number>();
  private readonly warnedTrees = new Set<number>();
  private splashes = 0;
  constructor(
    readonly leg: Leg,
    upgrade: Upgrade | null,
    racing = false,
  ) {
    this.data = legPlan[leg];
    this.upgrade = upgrade;
    this.timeLimit = leg === 'outbound' || leg === 'neighbor' ? null : RIDE_LIMITS[leg];
    this.sign = direction(leg);
    this.at = this.data.start;
    this.eggs = leg === 'eggs-return' ? STARTING_EGGS : 0;
    this.race = leg === 'eggs-return' && racing ? new EggRace() : null;
    if (leg === 'neighbor') {
      this.lane = -1.6;
      this.foot = {
        mode: 'walking',
        at: 18.5,
        lane: -4.1,
        facing: Math.PI / 2,
        pace: 0,
        stride: 0,
        transition: 1,
        fromAt: 18.5,
        fromLane: -4.1,
        fromFacing: Math.PI / 2,
      };
    }
  }
  get time() {
    return Math.max(0, (this.timeLimit ?? 0) - this.elapsed);
  }
  get clean() {
    return this.impacts.size === 0 && this.splashes === 0;
  }
  get progress() {
    if (this.leg === 'neighbor' && this.foot) {
      const { lane } = this.foot;
      const span = neighborStop.lane - sisterStop.lane;
      return MathUtils.clamp(
        (this.streetReturning ? neighborStop.lane - lane : lane - sisterStop.lane) / span,
        0,
        1,
      );
    }
    return MathUtils.clamp((this.at - this.data.start) / (this.data.finish - this.data.start), 0, 1);
  }

  startStreetReturn() {
    if (this.leg !== 'neighbor' || !this.foot) return;
    this.streetReturning = true;
    this.foot.at = neighborStop.at + 0.55;
    this.foot.lane = neighborStop.lane - 1.15;
    this.foot.facing = -Math.PI / 2;
    this.foot.pace = 0;
  }
  get scooterDistance() {
    if (!this.foot) return 0;
    const { route } = this.data;
    const parked = route.coord(this.at, this.lane).position;
    const person = route.coord(this.foot.at, this.foot.lane).position;
    return parked.distanceTo(person);
  }

  get needsFuel() {
    return this.leg === 'outbound' && this.fuelFillAt === null;
  }

  get fuel() {
    if (this.leg !== 'outbound') return 1;
    if (this.fuelFillAt !== null) return Math.max(0, 1 - (this.at - this.fuelFillAt) / 600);
    return Math.max(0, (fuelStation.reserveEnd - this.at) / (fuelStation.reserveEnd - this.data.start));
  }

  get lowFuel() {
    return this.needsFuel && this.fuel <= FUEL_WARNING;
  }

  get fuelAction(): FuelAction | null {
    const foot = this.foot;
    if (!this.needsFuel || this.repair || foot?.mode !== 'walking') return null;
    if (this.carryingFuel) return this.atMountDistance ? 'fill' : null;
    // The accessible side is the driveway in front of the pump.
    return Math.hypot(foot.at - fuelStation.at, foot.lane - (fuelStation.lane + 0.85)) <= 1.65
      ? 'take'
      : null;
  }

  /** Coins in the pocket: collected minus spent. */
  get coins() {
    return this.collected.size - this.spent;
  }

  /** Stopped by the bus while still out of fuel: its driver offers to sell some. */
  get fuelOffer() {
    if (!this.needsFuel || this.carryingFuel || this.leg !== 'outbound') return false;
    const at = this.foot?.mode === 'walking' ? this.foot.at : this.at;
    return Math.abs(at - fuelStation.at) < 22 && (this.foot !== null || this.speed < 2.5);
  }

  /** Takes the canister (paying for it) or fills up. 'broke': the canister costs more than the player has. */
  useFuelAction(): FuelAction | 'broke' | null {
    const action = this.fuelAction;
    if (action === 'take' && this.coins < FUEL_PRICE) return 'broke';
    if (action === 'take') {
      this.carryingFuel = true;
      this.spent += FUEL_PRICE;
    }
    if (action === 'fill') {
      this.carryingFuel = false;
      this.fuelFillAt = this.at;
    }
    return action;
  }

  get atRepairDistance() {
    return this.foot?.mode === 'walking' && this.scooterDistance <= MOUNT_DISTANCE + 0.3;
  }

  get atMountDistance() {
    return this.foot?.mode === 'walking' && this.scooterDistance <= MOUNT_DISTANCE;
  }

  startRepair(tool: Tool | null) {
    const foot = this.foot;
    if (this.repair) return 'busy';
    if (!this.damage) return 'undamaged';
    if (!foot || foot.mode !== 'walking') return 'dismount';
    if (!this.atRepairDistance) return 'too-far';
    if (!tool) return 'select-tool';
    if (tool !== repairTools[this.damage]) return 'wrong-tool';
    this.repair = {
      damage: this.damage,
      progress: 0,
      fromAt: foot.at,
      fromLane: foot.lane,
      fromFacing: foot.facing,
    };
    return 'started';
  }

  private repairScooter(dt: number, repair: Repair, foot: OnFoot) {
    repair.progress = Math.min(1, repair.progress + dt / (repair.damage === 'wheel' ? 2 : 2.45));
    const approach = MathUtils.smoothstep(repair.progress, 0, 0.22);
    foot.at = MathUtils.lerp(repair.fromAt, this.at + this.sign * this.vehicle.repair.ahead, approach);
    foot.lane = MathUtils.lerp(repair.fromLane, this.lane - this.sign * this.vehicle.repair.right, approach);
    const turn = Math.PI / 2 - repair.fromFacing;
    foot.facing = repair.fromFacing + Math.atan2(Math.sin(turn), Math.cos(turn)) * approach;
    foot.stride += dt * 13;
    foot.pace = Math.sin(approach * Math.PI) * 0.78;
    if (repair.progress < 1) return false;
    if (repair.damage === 'glass') this.glassPatched = true;
    this.repair = null;
    this.damage = null;
    return true;
  }

  toggleMount(): MountResult {
    if (this.leg === 'neighbor') return 'busy';
    const foot = this.foot;
    if (foot) {
      if (this.repair || foot.mode !== 'walking') return 'busy';
      if (!this.atMountDistance) return 'too-far';
      if (this.damage) return 'damaged';
      foot.mode = 'mounting';
      foot.transition = 0;
      foot.fromAt = foot.at;
      foot.fromLane = foot.lane;
      foot.fromFacing = foot.facing;
      return 'mounting';
    }
    if (this.airborne || this.height > 0.08) return 'unsafe';
    if (this.speed > 0.35) return 'moving';
    this.speed = 0;
    this.steer = this.slide = 0;
    this.onIce = false;
    this.boosting = false;
    this.foot = {
      mode: 'dismounting',
      at: this.at,
      lane: this.lane,
      facing: 0,
      pace: 0,
      stride: 0,
      transition: 0,
      fromAt: this.at,
      fromLane: this.lane,
      fromFacing: 0,
    };
    return 'dismounted';
  }

  private walk(dt: number, input: DriveInput, foot: OnFoot) {
    const { route } = this.data;
    if (foot.mode !== 'walking') {
      foot.transition = Math.min(1, foot.transition + dt / STEP_DURATION);
      const step = MathUtils.smoothstep(foot.transition, 0, 1);
      const gettingOff = foot.mode === 'dismounting';
      foot.at = MathUtils.lerp(foot.fromAt, this.at, step);
      foot.lane = MathUtils.lerp(foot.fromLane, this.lane - (gettingOff ? this.sign * this.vehicle.dismount : 0), step);
      foot.facing = MathUtils.lerp(foot.fromFacing, gettingOff ? -Math.PI / 2 : 0, step);
      foot.stride += dt * 13;
      foot.pace = Math.sin(step * Math.PI) * 0.85;
      if (foot.transition === 1) {
        if (gettingOff) foot.mode = 'walking';
        else this.foot = null;
      }
      return;
    }

    const advance = Number(input.throttle) - Number(input.brake);
    const crossing = this.leg === 'neighbor';
    const heading = this.streetReturning ? -1 : 1;
    const forward = crossing ? input.steer * heading : advance;
    const across = crossing ? advance * heading : -input.steer;
    const inputLength = Math.hypot(forward, across);
    const distance = inputLength ? (WALK_SPEED * dt) / inputLength : 0;
    let ahead = MathUtils.clamp(
      foot.at + this.sign * forward * distance,
      crossing ? 10 : 0,
      crossing ? 28 : route.length,
    );
    // The ramps have no footbridge across the water. Stay on the current bank.
    for (const moat of route.moats) {
      const near = moat.at - moat.gap / 2 - 0.23;
      const far = moat.at + moat.gap / 2 + 0.23;
      if (foot.at <= near && ahead > near) ahead = near;
      if (foot.at >= far && ahead < far) ahead = far;
      if (foot.at > near && foot.at < far) {
        ahead = foot.at <= moat.at ? Math.min(ahead, foot.at) : Math.max(ahead, foot.at);
      }
    }
    const lane = MathUtils.clamp(
      foot.lane + this.sign * across * distance,
      crossing ? -4.7 : -WALK_WIDTH,
      crossing ? 6.05 : WALK_WIDTH,
    );
    const moved = Math.hypot(ahead - foot.at, lane - foot.lane);
    foot.at = ahead;
    foot.lane = lane;
    foot.stride += moved * 5.3;
    foot.pace = MathUtils.damp(foot.pace, moved > 1e-5 ? 1 : 0, 15, dt);
    if (inputLength) {
      const difference = Math.atan2(across, forward) - foot.facing;
      foot.facing += Math.atan2(Math.sin(difference), Math.cos(difference)) * (1 - Math.exp(-13 * dt));
      foot.facing = Math.atan2(Math.sin(foot.facing), Math.cos(foot.facing));
    }
  }

  step(dt: number, input: DriveInput): RideEvent[] {
    const events: RideEvent[] = [];
    if (this.race) this.race.elapsed += dt;
    if (!this.repair) this.elapsed += dt;
    if (this.timeLimit !== null && this.time === 0) return ['timeout'];
    this.recovery = Math.max(0, this.recovery - dt);
    if (this.foot) {
      if (this.repair) {
        if (this.repairScooter(dt, this.repair, this.foot)) events.push('repaired');
      } else {
        this.walk(dt, input, this.foot);
        const destination = this.streetReturning ? sisterStop : neighborStop;
        if (
          this.leg === 'neighbor' &&
          Math.hypot(this.foot.at - destination.at, this.foot.lane - destination.lane) < 1.65
        )
          events.push('arrived');
      }
      return events;
    }
    if (this.damage) return events;
    this.steer = MathUtils.damp(this.steer, input.steer, 8, dt);
    const fuel = this.fuel;
    const wasLow = this.lowFuel;
    this.boosting = input.nitro && !input.brake && this.nitroCharge > 0 && !wasLow;
    if (this.boosting) this.nitroCharge = Math.max(0, this.nitroCharge - dt / 2.4);
    else if (!input.nitro) this.nitroCharge = Math.min(1, this.nitroCharge + dt / 6);

    if (this.handbrakeOn && (input.throttle || this.boosting) && this.speed < 0.5) {
      this.handbrakeOn = false;
      this.handbrakeHold = HANDBRAKE_HOLD;
      events.push('handbrake');
    }
    if (this.handbrakeHold > 0) {
      this.handbrakeHold = Math.max(0, this.handbrakeHold - dt);
      this.boosting = false;
    }
    const throttle = (input.throttle || this.boosting) && this.handbrakeHold === 0;
    const patch =
      this.icy && !this.airborne && this.height < 0.05 ? iceAt(this.data.route, this.at, this.lane) : undefined;
    this.onIce = !!patch;
    const topSpeed = wasLow
      ? MathUtils.lerp(8, 24, MathUtils.smoothstep(fuel, 0.04, FUEL_WARNING))
      : (this.upgrade === 'sidecar' ? this.vehicle.sidecar.topSpeed : 25) + (this.boosting ? 7.5 : 0);
    const targetSpeed = input.brake ? 0 : throttle ? topSpeed : 0;
    const rate = (input.brake ? 27 : this.boosting ? 20 : throttle ? 12 : 4.4) * (patch ? 0.4 : 1);
    this.speed = fuel > 0 ? this.speed + MathUtils.clamp(targetSpeed - this.speed, -rate * dt, rate * dt) : 0;
    const previous = this.at;
    const previousLane = this.lane;
    this.at += this.sign * this.speed * dt;
    if (this.needsFuel && this.at >= fuelStation.reserveEnd) {
      this.at = fuelStation.reserveEnd;
      this.speed = 0;
      if (fuel > 0) events.push('fuel-empty');
    }
    if (!wasLow && this.lowFuel) events.push('fuel-low');
    const halfWidth = this.data.route.halfWidth(this.at);
    const rightMargin = this.upgrade === 'sidecar' ? this.vehicle.sidecar.rightMargin : this.vehicle.rightMargin;
    const steerSpeed = Math.min(7.7, this.speed * 0.43);
    if (patch) {
      if (!this.iceVisits.has(patch)) {
        // The tyres break loose and the scooter drifts to one side.
        this.iceVisits.add(patch);
        this.slide += patch.push * MathUtils.clamp(this.speed / 18, 0.35, 1.2) * 1.7;
        events.push('ice');
      }
      // Steering on ice turns into sideways momentum instead of a clean turn.
      this.slide -= this.steer * steerSpeed * 0.9 * dt;
      this.slide = MathUtils.damp(this.slide, 0, 0.6, dt);
    } else {
      this.slide = MathUtils.damp(this.slide, 0, 3.2, dt);
    }
    const grip = patch ? 0.28 : 1;
    const side =
      this.lane * this.sign - this.steer * steerSpeed * dt * (this.airborne ? 0.5 : grip) + this.slide * dt;
    const turnout = this.data.route === pizzaRoute && this.sign > 0 ? fuelTurnout(this.at) * 0.57 : 0;
    const low = -halfWidth - turnout + 0.42,
      high = halfWidth - rightMargin;
    if (side <= low || side >= high) this.slide = 0;
    this.lane = this.sign * MathUtils.clamp(side, low, high);

    let rampHeight = 0;
    let rampSlope = 0;
    for (const moat of this.data.route.moats) {
      const progress = rampProgress(moat, this.at, this.sign);
      const oldProgress = rampProgress(moat, previous, this.sign);
      if (Math.abs(this.lane) <= RAMP_HALF_WIDTH && progress > 0 && progress <= 1) {
        rampHeight = progress * RAMP_HEIGHT;
        rampSlope = 0.18;
      }
      if (!this.airborne && oldProgress <= 1 && progress >= 1 && progress > oldProgress && this.speed >= 11) {
        // Test the scooter's wheel line at the lip, before any steering past it.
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
        this.splashMoat = moat;
        this.at = moat.at - this.sign * (moat.gap / 2 + 11);
        this.lane = 0;
        this.speed = this.steer = this.height = this.lift = this.slope = this.slide = 0;
        this.airborne = this.boosting = false;
        this.recovery = 0.5;
        this.splashes++;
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
      this.slope = rampSlope + Math.atan(this.data.route.grade(this.at) * this.sign);
    }

    const playerHalfWidth = this.upgrade === 'sidecar' ? this.vehicle.sidecar.halfWidth : this.vehicle.halfWidth;
    const collisionLane = this.lane + (this.upgrade === 'sidecar' ? this.sign * this.vehicle.sidecar.offset : 0);
    for (const [index, hazard] of this.data.hazards.entries()) {
      if (this.upgrade === 'sidecar' && hazard.kind === 'tree' && !this.warnedTrees.has(index)) {
        const distance = (hazard.at - this.at) * this.sign;
        if (distance <= DOG_FALL_REACTION_DISTANCE && distance > 1.05) {
          this.warnedTrees.add(index);
          events.push('bark');
        }
      }
      if (this.impacts.has(index) || this.height > 0.3 || Math.abs(this.at - hazard.at) > 1.05) continue;
      if (Math.abs(collisionLane - hazard.lane) < playerHalfWidth + hazard.width) {
        this.damage = hazard.kind === 'tree' ? 'glass' : 'wheel';
        this.speed = this.steer = this.height = this.lift = this.slide = 0;
        this.airborne = this.boosting = false;
        this.at = hazard.at + this.sign * 1.6;
        this.recovery = 0.48;
        this.impacts.add(index);
        events.push('hit');
        if (this.eggs > 0) {
          this.eggs--;
          events.push('egg-lost');
        }
        return events;
      }
    }
    if (
      !this.greetedHippo &&
      this.upgrade === 'sidecar' &&
      (this.leg === 'eggs' || this.leg === 'eggs-return')
    ) {
      // Gabina crosses well ahead: about 2.7 s of travel away, at least 32 m, so she is long across
      // before the scooter reaches her crossing, even on nitro.
      const ahead = (hippoSpot.at - this.at) * this.sign;
      if (ahead < Math.max(32, this.speed * 2.7) && ahead > 6) {
        this.greetedHippo = true;
        events.push('hippo');
      }
    }
    if (this.mayorAhead && this.mayorState !== 'done') {
      const ahead = (mayorSpot.at - this.at) * this.sign;
      if (this.mayorState === 'hidden' && ahead < Math.max(30, this.speed * 1.8) && ahead > 5) {
        this.mayorState = 'out';
        events.push('mayor-out');
      } else if (this.mayorState === 'out' && ahead <= 0.4) {
        // He steps into the right half of the road; keep to the middle to get past him.
        this.mayorState = 'done';
        const width = this.upgrade === 'sidecar' ? this.vehicle.sidecar.halfWidth : this.vehicle.halfWidth;
        const hit = Math.abs(collisionLane - mayorSpot.roadLane) < width + 0.35 && this.height < 0.6;
        events.push(hit ? 'mayor-hit' : 'mayor-miss');
      }
    }
    if (this.leg === 'outbound') {
      for (const coin of pizzaCoins) {
        if (
          !this.collected.has(coin.id) &&
          Math.abs(coin.at - this.at) < 1.8 &&
          Math.abs(coin.lane - this.lane) < 1.18 &&
          this.height < 0.7
        ) {
          this.collected.add(coin.id);
          events.push('coin');
        }
      }
    }
    if ((this.at - this.data.finish) * this.sign >= 0) {
      this.at = this.data.finish;
      events.push('arrived');
    }
    return events;
  }
}
