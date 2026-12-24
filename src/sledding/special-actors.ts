// The helpers some sleds' tricks call in (./specials.ts): the soap the Turbo Vaňa leaves on the road, the cow
// that comes galloping to push the Kravský Expres, and the pensioner on a broom who chases the Vozík's rival
// and pelts them with slippers. Each is an Entity of the race (src/versus/entities.ts), living in
// `world.effects` until it has done its bit.
import {
  CircleGeometry,
  Group,
  MathUtils,
  Mesh,
  MeshStandardMaterial,
  Object3D,
  SphereGeometry,
  Vector3,
} from 'three';
import { box, drum, grandmotherHead, grandmotherSweater, oval, rod } from '../art';
import { BroomGrandma } from '../skydive/grandma';
import { Cow } from '../versus/cow';
import type { Entity, RaceWorld } from '../versus/entities';
import type { Racer } from '../versus/racer';
import { slipper } from '../versus/village-folk';
import { Trap } from '../versus/weapons/projectiles';
import { COW_PUSH_TIME, SledPhysics } from './sled-physics';

const pick = <T>(items: readonly T[]) => items[Math.floor(Math.random() * items.length)];

/** Where on the road (`at`, `lane`, metres up) and facing down the run. */
function place(object: Object3D, world: RaceWorld, sign: number, at: number, lane: number, height = 0, pitch = true) {
  const route = world.track.route;
  const point = route.coord(at, lane, height);
  object.position.copy(point.position);
  object.rotation.order = 'YXZ';
  object.rotation.y = point.yaw + (sign < 0 ? Math.PI : 0);
  object.rotation.x = pitch ? -Math.atan(route.grade(at) * sign) : 0;
}

/** The shortest turn from angle `a` to `b`. */
function turn(a: number, b: number) {
  return Math.atan2(Math.sin(b - a), Math.cos(b - a));
}

// ---------------------------------------------------------------- Turbo Vaňa: the soap on the road

let soapParts: { foam: CircleGeometry; bubble: SphereGeometry; suds: MeshStandardMaterial; skin: MeshStandardMaterial } | undefined;

/** A patch of soapy water with a few bubbles on it, `halfWidth` × `halfLength`, long along local z. */
function soapPatch(halfWidth: number, halfLength: number) {
  soapParts ??= {
    foam: new CircleGeometry(1, 28),
    bubble: new SphereGeometry(1, 12, 8),
    suds: new MeshStandardMaterial({ color: 0xeaf6ff, roughness: 0.15, transparent: true, opacity: 0.72, depthWrite: false }),
    skin: new MeshStandardMaterial({ color: 0xf4fbff, emissive: 0x4a6a88, emissiveIntensity: 0.25, roughness: 0.05, metalness: 0.1, transparent: true, opacity: 0.55 }),
  };
  const group = new Group();
  const film = new Mesh(soapParts.foam, soapParts.suds);
  film.rotation.x = -Math.PI / 2;
  film.scale.set(halfWidth, halfLength, 1);
  film.position.y = 0.01;
  film.renderOrder = 1;
  group.add(film);
  for (let i = 0; i < 14; i++) {
    const bubble = new Mesh(soapParts.bubble, soapParts.skin);
    const r = 0.04 + Math.random() * 0.09;
    bubble.scale.setScalar(r);
    bubble.position.set((Math.random() * 2 - 1) * halfWidth * 0.8, r * 0.6, (Math.random() * 2 - 1) * halfLength * 0.85);
    group.add(bubble);
  }
  return group;
}

/**
 * The tub leaves a strip of soapy water behind it for a moment: a patch every few metres while the bath runs.
 * Each patch lies for `life` seconds; driving over it makes a rival slide (the slick's mechanics), and the
 * whole strip only takes their speed once — the next patches just keep them sliding.
 */
export class SoapTrail implements Entity {
  private time = 0;
  private lastAt: number | null = null;
  private patches = 0;
  private readonly caught = new Set<Racer>();

  constructor(
    private readonly owner: Racer,
    private readonly world: RaceWorld,
    private readonly seconds = 1.3,
    private readonly life = 4,
  ) {}

  update(dt: number) {
    this.time += dt;
    const kart = this.owner.kart;
    const sled = kart instanceof SledPhysics ? kart : null;
    const back = (sled?.design.length ?? 1.8) / 2 + 1.3;
    if (this.time <= this.seconds && this.patches < 9 && !kart.airborne) {
      const at = kart.at - kart.sign * back;
      if (this.lastAt === null || Math.abs(at - this.lastAt) >= 3) {
        this.lastAt = at;
        this.drop(at, kart.lane);
      }
    }
    return this.time <= this.seconds;
  }

  private drop(at: number, lane: number) {
    const { owner, world } = this;
    const halfWidth = 0.95,
      halfLength = 1.7;
    this.patches++;
    world.spawn(
      new Trap({
        owner,
        world,
        mesh: soapPatch(halfWidth, halfLength),
        at,
        lane,
        life: this.life,
        halfWidth,
        halfLength,
        trigger: (target) => {
          const kart = target.kart;
          if (this.caught.has(target)) {
            if (kart.immune > 0 || kart.airborne) return false;
            kart.slipping = Math.max(kart.slipping, 1);
            return true;
          }
          const push = Math.sign(kart.lane - lane || Math.random() - 0.5) || 1;
          if (!kart.applySlick(push)) return false;
          this.caught.add(target);
          target.slicked++;
          world.sound('splat', target);
          world.screen(target, 'bubbles', 1.2);
          world.say(target, pick(['Mydlo! Šmyk!', 'Kto tu vylial vaňu?!', 'Čistý ako nikdy!']), 1.4);
          return true;
        },
      }),
    );
  }

  dispose() {}
}

// ---------------------------------------------------------------- Kravský Expres: the cow that pushes

/**
 * Straka from the farm cooperative hears the bell: she gallops in from behind, catches up, lowers her head
 * and pushes the sled for `COW_PUSH_TIME` (the physics adds the push while `sled.cowPush` runs), knocking aside
 * any rival she runs into, then trots off the road.
 */
export class CowCharge implements Entity {
  private readonly cow = new Cow();
  private phase: 'coming' | 'pushing' | 'leaving' = 'coming';
  private time = 0;
  private stride = 0;
  private at: number;
  private lane: number;
  private speed: number;
  private height = 0;
  private nod = 0;
  private readonly shoved = new Set<Racer>();
  private readonly sign: number;
  private readonly side: number;

  constructor(
    private readonly owner: Racer,
    private readonly sled: SledPhysics,
    private readonly world: RaceWorld,
  ) {
    this.sign = sled.sign;
    this.at = sled.at - this.sign * 16;
    this.lane = sled.lane;
    this.speed = sled.speed + 8;
    this.side = Math.sign(sled.lane) || 1;
    this.cow.scale.setScalar(0.8);
    world.effects.add(this.cow);
    this.show(0);
  }

  /** The push is over (the trick's run ends here; she still trots away). */
  get done() {
    return this.phase === 'leaving';
  }

  /** Across from the sled's middle, towards the road's middle. */
  private get corner() {
    return -this.side * 0.75;
  }

  /** How far her middle is behind the sled's when her forehead touches its back. */
  private get contact() {
    return this.sled.design.length / 2 + 1.05;
  }

  update(dt: number) {
    const { sled, sign, world } = this;
    this.time += dt;
    if (this.phase === 'coming') {
      const gap = (sled.at - sign * this.contact - this.at) * sign;
      this.speed = sled.speed + MathUtils.clamp(gap * 2.4, 1.5, 15);
      this.at += sign * this.speed * dt;
      this.lane = MathUtils.damp(this.lane, sled.lane + this.corner, 5, dt);
      this.height = MathUtils.damp(this.height, 0, 6, dt);
      if (gap <= 0.25 || this.time > 2.6) {
        this.phase = 'pushing';
        this.time = 0;
        sled.cowPush = COW_PUSH_TIME;
        world.sayAt(this.cow, 'MÚÚÚÚ!', 1.6, 2.1);
        world.say(this.owner, pick(['Straka, tlač!', 'Hijó, kravička!', 'Mlieko na maslo, šups!']), 1.6);
        world.sound('honk', this.owner);
      }
    } else if (this.phase === 'pushing') {
      this.speed = sled.speed;
      this.at = sled.at - sign * this.contact;
      // At the sled's back corner, towards the middle of the road, so the camera still sees the sled.
      this.lane = sled.lane + this.corner;
      this.height = sled.height;
      if (sled.finished) sled.cowPush = 0;
      if (sled.cowPush <= 0 && this.time > 0.1) {
        this.phase = 'leaving';
        this.time = 0;
        if (Math.random() < 0.6) world.sayAt(this.cow, pick(['Múú. Stačilo.', 'Múú, idem na pašu.', 'Múúú! 👋']), 1.6, 2.1);
      }
    } else {
      // Off to the side of the road at a trot, and gone.
      this.speed = MathUtils.damp(this.speed, 3, 1.1, dt);
      this.at += sign * this.speed * dt;
      const verge = this.side * (world.track.route.halfWidth(this.at) + 2.5);
      this.lane = MathUtils.damp(this.lane, verge, 1.6, dt);
      this.height = MathUtils.damp(this.height, 0, 6, dt);
      if (this.time > 3.2) return false;
    }
    if (this.phase !== 'leaving') this.shove();
    this.show(dt);
    return true;
  }

  /** Rivals she runs into, or who sit right beside the sled she pushes, are knocked aside. */
  private shove() {
    const { sign, world } = this;
    const nose = this.phase === 'pushing' ? this.contact + this.sled.design.length / 2 + 0.6 : 1.6;
    for (const rival of world.racers) {
      if (rival === this.owner || this.shoved.has(rival)) continue;
      const other = rival.kart;
      if (!(other instanceof SledPhysics) || other.finished) continue;
      const along = (other.at - this.at) * sign;
      if (along < -1.6 || along > nose || Math.abs(other.lane - this.lane) > 1.6) continue;
      this.shoved.add(rival);
      const across = (other.lane - this.lane) * sign;
      const away = Math.sign(across) || (other.lane * sign > 0 ? 1 : -1);
      if (other.scare(2.5, away * 3.4)) {
        world.say(rival, pick(['Jój, krava!', 'Kto pustil kravu?!', 'Múúú… au!']), 1.4);
        world.screen(rival, 'flash', 0.25);
        world.sound('hit', rival);
        rival.rig.shake = Math.max(rival.rig.shake, 0.5);
      }
    }
  }

  private show(dt: number) {
    const cow = this.cow;
    const pace = this.phase === 'leaving' ? 0.6 + Math.min(1, this.speed / 8) * 0.4 : 1.35;
    this.stride += dt * (1.2 + this.speed * 0.11);
    this.nod = MathUtils.damp(this.nod, this.phase === 'pushing' ? 0.55 : 0, 6, dt);
    place(cow, this.world, this.sign, this.at, this.lane, this.height);
    // A gallop bounces; pushing, she digs in.
    cow.position.y += Math.abs(Math.sin(this.stride * 5)) * (this.phase === 'leaving' ? 0.04 : 0.12);
    cow.rotation.x += this.phase === 'pushing' ? 0.08 : 0;
    cow.animate(this.stride, pace, this.nod);
  }

  /** The race ends or the trick is cancelled: no more pushing, off she goes. */
  stop() {
    this.sled.cowPush = 0;
    if (this.phase !== 'leaving') {
      this.phase = 'leaving';
      this.time = 0;
    }
  }

  dispose() {
    this.cow.removeFromParent();
  }
}

// ---------------------------------------------------------------- Nákupný vozík: grandma on a broom

const skin = 0xc69b81;
const sleeve = 0xaaa79c;
const stocking = 0x6e6e66;

/** A pensioner on foot, in a headscarf, built to run (limbs on pivots) and throw slippers. Faces +z. */
class RunningGranny extends Group {
  private readonly body = new Group();
  private readonly legs: { thigh: Group; shin: Group; phase: number }[] = [];
  private readonly arms: { upper: Group; fore: Group; phase: number }[] = [];
  private readonly mouth: Mesh;
  private readonly scarfTail = new Group();
  readonly head: Group;
  /** Her right hand, and the slipper in it while she winds up. */
  readonly hand = new Object3D();
  readonly held = slipper();

  constructor() {
    super();
    this.add(this.body);
    const body = this.body;
    oval(body, grandmotherSweater(), 0, 1.105, 0.018, 0.235, 0.294, 0.167);
    // A long skirt and an apron.
    oval(body, 0x3f4a6b, 0, 0.8, 0, 0.25, 0.2, 0.2);
    box(body, 0xd9c9a8, 0, 0.78, 0.17, 0.26, 0.3, 0.04);
    drum(body, skin, 0, 1.4, 0, 0.05, 0.108);
    this.head = grandmotherHead(body);
    const scarf = new MeshStandardMaterial({ color: 0xb8342f, roughness: 0.8 });
    oval(this.head, scarf, 0, 0.05, -0.01, 0.112, 0.105, 0.108);
    oval(this.head, scarf, 0, -0.105, 0.04, 0.03, 0.025, 0.03);
    this.scarfTail.position.set(0, 0.02, -0.1);
    box(this.scarfTail, scarf, 0, -0.03, -0.08, 0.1, 0.02, 0.16);
    this.head.add(this.scarfTail);
    this.mouth = oval(this.head, 0x532c29, 0, -0.07, 0.11, 0.03, 0.01, 0.008);
    for (const side of [1, -1]) {
      const thigh = new Group();
      thigh.position.set(side * 0.1, 0.83, 0);
      body.add(thigh);
      rod(thigh, stocking, [0, 0, 0], [0, -0.4, 0.01], 0.07, true);
      const shin = new Group();
      shin.position.set(0, -0.4, 0.01);
      thigh.add(shin);
      rod(shin, stocking, [0, 0, 0], [0, -0.33, 0], 0.05, true);
      // Felt boots: the slippers are for throwing.
      oval(shin, 0x4a3b30, 0, -0.35, 0.05, 0.065, 0.055, 0.12);
      this.legs.push({ thigh, shin, phase: side > 0 ? 0 : Math.PI });
      const upper = new Group();
      upper.position.set(side * 0.18, 1.3, 0);
      body.add(upper);
      rod(upper, sleeve, [0, 0, 0], [side * 0.03, -0.24, 0], 0.065, true);
      const fore = new Group();
      fore.position.set(side * 0.03, -0.24, 0);
      upper.add(fore);
      rod(fore, sleeve, [0, 0, 0], [0, -0.21, 0.02], 0.055, true);
      oval(fore, skin, 0, -0.24, 0.025, 0.042, 0.042, 0.042);
      this.arms.push({ upper, fore, phase: side > 0 ? Math.PI : 0 });
      if (side < 0) {
        this.hand.position.set(0, -0.26, 0.04);
        fore.add(this.hand);
        this.held.position.copy(this.hand.position);
        this.held.rotation.x = Math.PI / 2;
        fore.add(this.held);
      }
    }
    this.scale.setScalar(0.95);
    this.traverse((part) => {
      if (part instanceof Mesh) part.castShadow = true;
    });
  }

  /**
   * `stride` radians of the running cycle, `run` 0 (standing) … 1 (sprinting), `windup` 0–1 of a throw with the
   * right arm (0 = none), `shout` 0–1.
   */
  pose(stride: number, run: number, windup: number, shout: number, time: number) {
    const body = this.body;
    body.rotation.x = 0.28 * run;
    body.position.y = Math.abs(Math.sin(stride)) * 0.07 * run;
    for (const leg of this.legs) {
      const s = Math.sin(stride + leg.phase);
      leg.thigh.rotation.x = -s * 1.0 * run - 0.15 * run;
      leg.shin.rotation.x = Math.max(0, Math.cos(stride + leg.phase)) * 1.4 * run + 0.1;
    }
    for (const [i, arm] of this.arms.entries()) {
      const s = Math.sin(stride + arm.phase);
      arm.upper.rotation.x = s * 0.9 * run;
      arm.fore.rotation.x = -1.2 * run - 0.2;
      if (i === 1 && windup > 0) {
        // Back over the shoulder, then a mighty swing forward.
        const angle = windup < 0.5 ? MathUtils.lerp(0, 2.7, windup / 0.5) : MathUtils.lerp(2.7, -1.1, (windup - 0.5) / 0.5);
        arm.upper.rotation.x = angle;
        arm.upper.rotation.z = -0.25;
        arm.fore.rotation.x = windup < 0.5 ? -0.9 : -0.2;
      } else {
        arm.upper.rotation.z = 0;
      }
    }
    this.held.visible = windup > 0 && windup < 0.62;
    this.mouth.scale.y = 0.01 + shout * (0.012 + Math.abs(Math.sin(time * 16)) * 0.02);
    this.head.rotation.x = -0.2 * run - shout * 0.1;
    this.scarfTail.rotation.x = Math.sin(time * 19) * 0.4 * run + 0.3 * run;
  }
}

type Flight = { mesh: Group; from: Vector3; time: number; miss: Vector3 | null };

const FLY_IN = 1.4;
const GET_OFF = 0.35;
const RUN = 4.6;
const GET_ON = 0.35;
const FLY_OFF = 1.8;
const THROW_EVERY = 0.85;

/**
 * „Babka na metle“: a pensioner flies in on her broom, lands by the road next to `target`, gets off and sprints
 * after them along the verge (unbelievably fast), throwing slippers — each hit slows them a little — then hops
 * back on the broom and flies away. Her broom trails after her, riderless, while she runs.
 */
export class GrannyRaid implements Entity {
  private readonly flyer = new BroomGrandma();
  private readonly runner = new RunningGranny();
  private readonly flights: Flight[] = [];
  private readonly sign: number;
  private time = 0;
  private stride = 0;
  private throwClock = 0.25;
  private windup = 0;
  private hits = 0;
  private cancelled = false;
  private cancelledAt: number | null = null;
  private announced = false;
  /** Her place beside the target: metres ahead of it, and the side of the road (±1). */
  private offset = 2.5;
  private readonly side: number;
  private yaw = 0;

  constructor(
    private readonly owner: Racer,
    readonly target: Racer,
    private readonly world: RaceWorld,
  ) {
    this.sign = target.kart.sign;
    this.side = Math.sign(target.kart.lane) || (Math.random() < 0.5 ? 1 : -1);
    this.flyer.rotation.order = 'YXZ';
    this.flyer.shout = 1;
    world.effects.add(this.flyer, this.runner);
    this.runner.visible = false;
    this.update(0);
  }

  /** She has got back on the broom (the trick's run ends; she still flies off). */
  get over() {
    return this.cancelled || this.time >= FLY_IN + GET_OFF + RUN;
  }

  private verge(at: number) {
    return this.side * (this.world.track.route.halfWidth(at) + 0.75);
  }

  update(dt: number) {
    const { world, sign, target } = this;
    this.time += dt;
    const t = this.time;
    const kart = target.kart;
    this.flyer.update(dt);
    const runStart = FLY_IN + GET_OFF;
    const runEnd = runStart + RUN;
    if (t < FLY_IN && !this.cancelled) {
      // Swooping down from behind and above onto the verge beside the target.
      const u = MathUtils.smoothstep(t / FLY_IN, 0, 1);
      const at = kart.at + sign * MathUtils.lerp(-20, this.offset, u);
      const lane = this.verge(at) * MathUtils.lerp(2.4, 1, u);
      place(this.flyer, world, sign, at, lane, MathUtils.lerp(9, 0.05, u) + Math.sin(u * Math.PI) * 1.5, false);
      this.flyer.rotation.x = 0.35 * (1 - u);
      if (!this.announced) {
        this.announced = true;
        world.sayAt(this.flyer, 'Uhnite, letím!', 1.3, 1.8);
      }
    } else if (t < runEnd + GET_ON && !this.cancelled) {
      // On foot: keeps up with the target, now a little ahead, now a little behind.
      const running = t >= runStart && t < runEnd;
      if (running) this.offset = 1.2 + 1.8 * Math.sin((t - runStart) * 1.4);
      const at = kart.at + sign * this.offset;
      const lane = this.verge(at);
      this.runner.visible = true;
      this.flyer.rider.visible = t >= runEnd;
      place(this.runner, world, sign, at, lane, 0, false);
      // The broom trails behind her like a dog.
      const broomAt = t >= runEnd ? at : at - sign * 1.6;
      place(this.flyer, world, sign, broomAt, lane + this.side * 0.9, t >= runEnd ? 0.05 : 0.35, false);
      this.flyer.rotation.x = 0;
      if (t >= runEnd) this.runner.visible = false;
      if (t >= runStart && t - dt < runStart) world.sayAt(this.runner, 'Ja som tu bola prvá!', 2.2, 1.9);
      // Turned towards the target while throwing.
      const forward = this.runner.rotation.y;
      const to = target.rig.group.getWorldPosition(new Vector3()).sub(this.runner.position);
      const aim = Math.atan2(to.x, to.z);
      this.yaw = MathUtils.damp(this.yaw, this.windup > 0 ? turn(forward, aim) * 0.7 : 0, 10, dt);
      this.runner.rotation.y = forward + this.yaw;
      this.stride += dt * (running ? 15 + kart.speed * 0.35 : 0);
      if (running) this.throwing(dt, t - runStart);
      this.runner.pose(this.stride, running ? 1 : 0.2, this.windup, running ? 0.6 : 0.2, t);
    } else {
      // Back on the broom and away, up and off to the side.
      this.runner.visible = false;
      this.flyer.rider.visible = true;
      const u = MathUtils.clamp((t - (this.cancelledAt ?? runEnd + GET_ON)) / FLY_OFF, 0, 1);
      const at = kart.at + sign * (this.offset + u * 14);
      place(this.flyer, world, sign, at, this.verge(at) * (1 + u * 2), 0.05 + u * u * 10, false);
      this.flyer.rotation.x = -0.4 * Math.min(1, u * 3);
      if (u >= 1 && this.flights.length === 0) return false;
    }
    this.fly(dt);
    return true;
  }

  private throwing(dt: number, running: number) {
    if (this.windup > 0) {
      this.windup += dt / 0.4;
      if (this.windup >= 0.62 && this.runner.held.visible) this.release();
      if (this.windup >= 1) this.windup = 0;
      return;
    }
    this.throwClock -= dt;
    if (this.throwClock <= 0 && running < RUN - 0.5) {
      this.throwClock = THROW_EVERY;
      this.windup = 0.001;
    }
  }

  private release() {
    const { world, target } = this;
    const mesh = slipper();
    const from = this.runner.hand.getWorldPosition(new Vector3());
    mesh.position.copy(from);
    world.effects.add(mesh);
    // Now and then she misses by a mile.
    const miss = Math.random() < 0.2 ? new Vector3(Math.random() - 0.5, 0, Math.random() - 0.5).setLength(1.8) : null;
    this.flights.push({ mesh, from, time: 0, miss });
    world.sound('throw', target);
    if (Math.random() < 0.45) {
      world.sayAt(this.runner, pick(['Ja som tu bola prvá!', 'Stoj, ty chuligán!', 'Však ja ťa naučím!', 'V mojich časoch sa sánkovalo pomaly!', 'Maslo bolo moje!']), 1.5, 1.9);
    }
  }

  /** The slippers in the air: an arc onto the target (or past it); a hit slows them a little. */
  private fly(dt: number) {
    const { world, target } = this;
    for (let i = this.flights.length - 1; i >= 0; i--) {
      const flight = this.flights[i];
      flight.time += dt;
      const u = Math.min(1, flight.time / 0.5);
      const end = target.rig.group.localToWorld(new Vector3(0, 1.1, 0));
      if (flight.miss) end.add(flight.miss).setY(end.y - 0.8);
      flight.mesh.position.lerpVectors(flight.from, end, u);
      flight.mesh.position.y += Math.sin(Math.PI * u) * 1.3;
      flight.mesh.rotation.x += dt * 18;
      if (u < 1) continue;
      flight.mesh.removeFromParent();
      this.flights.splice(i, 1);
      const kart = target.kart;
      if (flight.miss || this.cancelled || kart.finished || kart.immune > 0) continue;
      this.hits++;
      kart.speed *= 0.88;
      kart.stunned = Math.max(kart.stunned, 0.25);
      kart.recovery = Math.max(kart.recovery, 0.3);
      target.hitsTaken++;
      this.owner.hitsGiven++;
      target.rig.shake = Math.max(target.rig.shake, 0.45);
      world.screen(target, 'hit', 0.25);
      world.sound('hit', target);
      if (this.hits === 1 || Math.random() < 0.4) {
        world.say(target, this.hits === 1 ? 'Au! Papuča!' : pick(['Au! Papuča!', 'Babi, prestaňte!', 'Zase papuča!', 'Však idem, idem!']), 1.3);
      }
    }
  }

  /** The race ends or the trick is cancelled: she gets back on and flies off. */
  stop() {
    if (this.cancelled) return;
    this.cancelled = true;
    this.cancelledAt = this.time;
  }

  dispose() {
    for (const flight of this.flights) flight.mesh.removeFromParent();
    this.flyer.removeFromParent();
    this.runner.removeFromParent();
  }
}
