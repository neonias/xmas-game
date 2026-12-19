import {
  AnimationClip,
  AnimationMixer,
  BoxGeometry,
  Euler,
  Group,
  MathUtils,
  Mesh,
  MeshStandardMaterial,
  Quaternion,
  Vector3,
  type Object3D,
} from 'three';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { sidecar } from '../art';
import type { VehicleRig } from '../vehicles';
import type { World } from '../world';
import { Cow } from './cow';
import type { Danger, RaceWorld } from './entities';
import type { Racer } from './racer';
import { trackSign, type Track } from './tracks';
import {
  benchGranny,
  cone,
  excavation,
  goose,
  hayBale,
  kennel,
  policeman,
  postwoman,
  roadWorker,
  slipper,
  trafficLight,
} from './village-folk';

/**
 * Things by and on the road that come alive during a race. A cow and the neighbour's tractor get in the
 * way like a crash; a yard dog chases racers for fun; an old lady on her bench throws a slipper at anyone
 * speeding past; geese by the nursery school scatter in a cloud of feathers.
 */
export type ObstacleSpec =
  /** Grazes on the verge on `side` and steps into the lane of the racer `waitsFor` (player index) as they come. */
  | { kind: 'cow'; at: number; side: 1 | -1; waitsFor: 0 | 1 }
  | { kind: 'tractor'; from: number; to: number; speed: number }
  /** `side` 1 is the left of the road for the racers, −1 the right. */
  | { kind: 'dog'; at: number; side: 1 | -1 }
  | { kind: 'granny'; at: number; side: 1 | -1 }
  | { kind: 'geese'; at: number }
  /**
   * A tractor parked on the verge (`side`) at `from` sets off when player `waitsFor` passes `startAt`, and
   * drives to `to`, weaving and losing bales of straw.
   */
  | { kind: 'hay'; from: number; to: number; startAt: number; waitsFor: 0 | 1; side: 1 | -1 }
  /** The postwoman sets off on her bicycle from `from` when the leading racer passes `startAt`, and rides to `to`. */
  | { kind: 'postwoman'; from: number; to: number; startAt: number }
  /**
   * Roadworks: half the road dug up for `length` metres around `at` (on `side`), traffic on the other half
   * by a light; whoever drives in on red is stopped by the policeman.
   */
  | { kind: 'roadworks'; at: number; length: number; side: 1 | -1 };

type Context = {
  world: RaceWorld;
  racers: readonly Racer[];
  bump: (racer: Racer) => void;
};

interface Feature {
  object: Group;
  update(dt: number, time: number, context: Context): void;
}

const euler = (x: number, y: number, z: number) => new Quaternion().setFromEuler(new Euler(x, y, z));
const yAxis = new Vector3(0, 1, 0);

/** A villager (the neighbour, the mayor) sitting on a tractor: the idle clip with legs bent onto the seat and hands on the wheel. */
class SeatedVillager extends Group {
  private readonly mixer: AnimationMixer;
  private readonly bones: Record<string, Object3D>;

  constructor({ scene, animations }: GLTF) {
    super();
    this.add(scene);
    scene.traverse((part) => {
      if (part instanceof Mesh) part.castShadow = true;
    });
    this.mixer = new AnimationMixer(scene);
    const idle = AnimationClip.findByName(animations, 'Idle');
    if (idle) this.mixer.clipAction(idle).play();
    const names = ['Hips', 'Spine', 'Head'];
    for (const side of ['Left', 'Right']) names.push(`${side}UpperLeg`, `${side}LowerLeg`, `${side}Foot`, `${side}UpperArm`, `${side}LowerArm`);
    this.bones = Object.fromEntries(names.map((name) => [name, scene.getObjectByName(name)!]).filter(([, bone]) => bone));
  }

  pose(dt: number, time: number) {
    this.mixer.update(dt);
    const b = this.bones;
    b.Hips?.position.set(0, 0.775, -0.205);
    b.Spine?.quaternion.copy(euler(0.08, 0, 0));
    b.Head?.quaternion.copy(euler(-0.05, Math.sin(time * 0.4) * 0.35, 0));
    for (const [side, s] of [['Left', 1], ['Right', -1]] as const) {
      b[`${side}UpperLeg`]?.quaternion.copy(euler(-1.45, 0, s * 0.12));
      b[`${side}LowerLeg`]?.quaternion.copy(euler(1.5, 0, 0));
      b[`${side}Foot`]?.quaternion.copy(euler(-0.1, 0, 0));
      b[`${side}UpperArm`]?.quaternion.copy(euler(-0.95, 0, -s * 0.25));
      b[`${side}LowerArm`]?.quaternion.copy(euler(-0.55, 0, s * 0.2));
    }
  }
}

/** Something on the road that racers run into: they are slowed and put just behind it. */
class Blocker implements Feature {
  at = 0;
  lane = 0;
  /** The race's racers, for movers that react to them. */
  racers: readonly Racer[] = [];
  world: RaceWorld | null = null;
  private readonly touching = new Set<Racer>();

  constructor(
    readonly object: Group,
    private readonly sign: number,
    readonly halfAlong: number,
    readonly halfAcross: number,
    private readonly move: (dt: number, time: number, self: Blocker) => void,
  ) {}

  update(dt: number, time: number, { racers, world, bump }: Context) {
    this.racers = racers;
    this.world = world;
    this.move(dt, time, this);
    for (const racer of racers) {
      const kart = racer.kart;
      const along = Math.abs(kart.at - this.at) < this.halfAlong + 0.9;
      const across = Math.abs(kart.lane - this.lane) < this.halfAcross + racer.halfWidth;
      const hit = along && across && kart.height < 1.2;
      if (hit && !this.touching.has(racer)) {
        this.touching.add(racer);
        if ((kart.at - this.at) * this.sign > -this.halfAlong - 0.9) kart.at = this.at - this.sign * (this.halfAlong + 1.0);
        bump(racer);
      } else if (!hit && Math.abs(kart.at - this.at) > this.halfAlong + 3) {
        this.touching.delete(racer);
      }
    }
  }
}

/** A traffic light across the whole road at `at`: crossing it while `red(time)` gets a racer stopped. */
export type Gate = { at: number; red(time: number): boolean };

/** Ahead of the racer (positive) or behind, along the track. */
const ahead = (racer: Racer, at: number) => (at - racer.kart.at) * racer.kart.sign;

export class Obstacles {
  readonly group = new Group();
  private readonly features: Feature[] = [];
  private readonly sign: number;
  /** What the computer driver can see: everything that stops a racer, and the traffic lights. */
  private readonly blockers: Blocker[] = [];
  private readonly loose: (() => Danger[])[] = [];
  readonly gates: Gate[] = [];
  /** Race time of the last update, which the lights run on. */
  time = 0;

  constructor(world: World, private readonly track: Track, cartoon: boolean, toon: (object: Object3D) => void) {
    this.sign = trackSign(track);
    for (const spec of track.obstacles ?? []) {
      const feature =
        spec.kind === 'cow'
          ? this.cow(spec.at, spec.side, spec.waitsFor)
          : spec.kind === 'tractor'
            ? this.tractor(world, spec.from, spec.to, spec.speed)
            : spec.kind === 'dog'
              ? this.dog(spec.at, spec.side)
              : spec.kind === 'granny'
                ? this.granny(spec.at, spec.side)
                : spec.kind === 'hay'
                  ? this.hay(world, spec)
                  : spec.kind === 'postwoman'
                    ? this.postwoman(spec)
                    : spec.kind === 'roadworks'
                      ? this.roadworks(spec)
                      : this.geese(spec.at);
      if (cartoon) toon(feature.object);
      this.group.add(feature.object);
      this.features.push(feature);
    }
  }

  private blocker(...args: ConstructorParameters<typeof Blocker>) {
    const blocker = new Blocker(...args);
    this.blockers.push(blocker);
    return blocker;
  }

  /** Where moving obstacles stand right now, as patches of road to keep out of. */
  dangers(): Danger[] {
    return [
      ...this.blockers.map((b) => ({ at: b.at, lane: b.lane, halfAlong: b.halfAlong + 0.9, halfAcross: b.halfAcross })),
      ...this.loose.flatMap((list) => list()),
    ];
  }

  update(dt: number, time: number, racers: readonly Racer[], world: RaceWorld, bump: (racer: Racer) => void) {
    this.time = time;
    const context = { world, racers, bump };
    for (const feature of this.features) feature.update(dt, time, context);
  }

  /** A cow that waits on the verge for one racer and walks into their lane as they come; then back to graze. */
  private cow(at: number, side: 1 | -1, waitsFor: 0 | 1): Feature {
    const cow = new Cow();
    const route = this.track.route;
    const halfWidth = route.halfWidth(at);
    const verge = side * this.sign * (halfWidth + 1.6);
    const walk = 1.9;
    let state: 'grazing' | 'entering' | 'standing' | 'leaving' = 'grazing';
    let lane = verge;
    let target = verge;
    let done = false;
    return this.blocker(cow, this.sign, 0.5, 1.1, (dt, time, self) => {
      const racer = self.racers[waitsFor];
      if (racer) {
        const distance = ahead(racer, at);
        if (state === 'grazing' && !done && distance < 55 && distance > 8) {
          // Into the lane the racer is in now, leaving room to get by on one side.
          target = MathUtils.clamp(racer.kart.lane, -halfWidth + 1.2, halfWidth - 1.2);
          state = 'entering';
          done = true;
          self.world?.announce('cow');
        }
        if ((state === 'entering' || state === 'standing') && distance < -6) {
          state = 'leaving';
          target = verge;
        }
      }
      const goal = state === 'grazing' ? verge : target;
      const step = MathUtils.clamp(goal - lane, -walk * dt, walk * dt);
      lane += step;
      const moving = Math.abs(step) > 1e-4;
      if (state === 'entering' && !moving) state = 'standing';
      if (state === 'leaving' && !moving) state = 'grazing';
      self.at = at;
      self.lane = lane;
      const point = route.coord(at, lane);
      cow.position.copy(point.position);
      // Facing the way she walks, otherwise towards the middle of the road.
      const towards = moving ? Math.sign(step) : -Math.sign(verge);
      // The road's side vector (+lane) points at yaw + π/2.
      cow.rotation.y = point.yaw + (towards > 0 ? Math.PI / 2 : -Math.PI / 2);
      cow.animate(time, moving ? 1 : 0);
    });
  }

  private tractor(world: World, from: number, to: number, speed: number): Feature {
    const rig: VehicleRig = world.createVehicle('tractor');
    const holder = new Group();
    const body = new Group();
    holder.add(body);
    body.add(rig.root);
    const neighbor = new SeatedVillager(world.createNeighbor());
    neighbor.position.copy(rig.seat);
    body.add(neighbor);
    const route = this.track.route;
    // In the right-hand lane for the racers' direction of travel.
    const lane = -this.sign * 1.45;
    return this.blocker(holder, this.sign, 1.9, 0.95, (dt, time, self) => {
      self.at = from + this.sign * ((Math.max(0, time) * speed) % Math.abs(to - from));
      self.lane = lane;
      const point = route.coord(self.at, lane, 0.041);
      holder.position.copy(point.position);
      holder.rotation.y = point.yaw + (this.sign < 0 ? Math.PI : 0);
      body.position.y = rig.animate(time, speed, 0);
      for (const wheel of rig.wheels) wheel.rotation.x += (speed * dt) / rig.wheelRadius;
      neighbor.pose(dt, time);
    });
  }

  /** A dog dashes out of its yard, runs barking beside a passing racer, and trots home again. */
  private dog(at: number, side: 1 | -1): Feature {
    const route = this.track.route;
    const group = new Group();
    const { dog, dogPose } = sidecar(new Vector3(), new Vector3());
    dog.removeFromParent();
    dog.position.set(0, 0, 0);
    dog.scale.setScalar(2.1);
    dog.traverse((node) => {
      if (node instanceof Mesh) node.castShadow = true;
    });
    group.add(dog);
    const yardLane = side * this.sign * (route.halfWidth(at) + 6);
    const yard = route.coord(at, yardLane).position;
    const house = kennel();
    house.position.copy(route.coord(at - this.sign * 2.5, side * this.sign * (route.halfWidth(at) + 7.5)).position);
    house.rotation.y = route.coord(at).yaw + (side * this.sign > 0 ? -Math.PI / 2 : Math.PI / 2);
    const kennelGroup = new Group();
    kennelGroup.add(house);
    group.add(kennelGroup);
    dog.position.copy(yard);
    let chasing: Racer | null = null;
    let chaseTime = 0;
    let barkClock = 0;
    let rest = 0;
    const chased = new Set<Racer>();
    const goal = new Vector3();
    return {
      object: group,
      update: (dt, time, { racers, world }) => {
        if (!chasing && rest <= 0) {
          chasing = racers.find((racer) => !chased.has(racer) && ahead(racer, at) < 26 && ahead(racer, at) > 4) ?? null;
          if (chasing) {
            chased.add(chasing);
            chaseTime = 0;
            barkClock = 0;
            world.announce('dog');
          }
        }
        for (const racer of chased) if (ahead(racer, at) < -60 || ahead(racer, at) > 80) chased.delete(racer);
        rest = Math.max(0, rest - dt);
        let maxSpeed = 7;
        if (chasing) {
          chaseTime += dt;
          // Beside the racer, on the side of the yard.
          const kart = chasing.kart;
          const lane = kart.lane + Math.sign(yardLane) * (chasing.halfWidth + 1.2);
          goal.copy(route.coord(kart.at + kart.sign * 0.6, lane).position);
          maxSpeed = 30;
          barkClock -= dt;
          if (barkClock <= 0) {
            barkClock = 1.1;
            world.sound('bark', chasing);
          }
          if (chaseTime > 4.5 || ahead(chasing, at) < -70) {
            chasing = null;
            rest = 2;
          }
        } else {
          goal.copy(yard);
        }
        const step = goal.clone().sub(dog.position);
        step.y = 0;
        const distance = step.length();
        const move = Math.min(distance, maxSpeed * dt);
        if (distance > 0.05) {
          dog.position.addScaledVector(step.normalize(), move);
          const yaw = Math.atan2(step.x, step.z);
          dog.quaternion.slerp(new Quaternion().setFromAxisAngle(yAxis, yaw), 1 - Math.exp(-dt * 10));
        }
        dog.position.y = route.terrainHeight(dog.position.z) + (chasing ? Math.abs(Math.sin(time * 14)) * 0.08 : 0);
        const running = move / Math.max(dt, 1e-4) > 1 ? 1 : 0;
        dogPose(time, 1, chasing ? Math.max(0, Math.sin(time * 9)) : 0, running);
      },
    };
  }

  /** An old lady on a bench by the road: anyone racing past too fast gets told off and a slipper thrown at them. */
  private granny(at: number, side: 1 | -1): Feature {
    const route = this.track.route;
    const bench = benchGranny();
    const lane = side * this.sign * (route.halfWidth(at) + 1.7);
    const point = route.coord(at, lane);
    bench.group.position.copy(point.position);
    // She faces the road.
    bench.group.rotation.y = point.yaw + (side * this.sign > 0 ? -Math.PI / 2 : Math.PI / 2);
    const group = new Group();
    group.add(bench.group);
    const speaker = new Group();
    speaker.position.set(0.25, 1.25, 0);
    bench.group.add(speaker);
    const scolded = new Set<Racer>();
    const flights: { target: Racer; mesh: Group; from: Vector3; time: number }[] = [];
    let raise = 0;
    return {
      object: group,
      update: (dt, _time, { racers, world }) => {
        raise = Math.max(0, raise - dt * 2.5);
        for (const racer of racers) {
          const distance = ahead(racer, at);
          if (distance < -50 || distance > 70) scolded.delete(racer);
          // Over 60 km/h as they come by: a shout and a slipper.
          if (!scolded.has(racer) && distance < 12 && distance > 2 && racer.kart.speed > 16.5) {
            scolded.add(racer);
            raise = 1;
            world.sayAt(speaker, 'Pomaly, ty šaľený!', 2.4, 0.45);
            world.sound('throw', racer);
            const mesh = slipper();
            const from = bench.group.localToWorld(bench.hand.clone());
            mesh.position.copy(from);
            group.add(mesh);
            flights.push({ target: racer, mesh, from, time: 0 });
          }
        }
        bench.raise(raise);
        for (let i = flights.length - 1; i >= 0; i--) {
          const flight = flights[i];
          flight.time += dt;
          const t = Math.min(1, flight.time / 0.55);
          const target = flight.target.rig.group.localToWorld(new Vector3(0, 1.3, 0));
          flight.mesh.position.lerpVectors(flight.from, target, t);
          flight.mesh.position.y += Math.sin(Math.PI * t) * 1.4;
          flight.mesh.rotation.x += dt * 16;
          if (t >= 1) {
            if (flight.target.hit(0.9)) world.sound('hit', flight.target);
            flight.mesh.removeFromParent();
            flights.splice(i, 1);
          }
        }
      },
    };
  }

  /**
   * The mayor on his tractor, a little ahead of the leading racer, weaving from side to side; a bale of
   * straw falls off the trailer at each swing, alternately left and right, and rolls back down the hill.
   */
  /** The postwoman cycles slowly down the middle of the road; she waves at anyone who gets by, and running into her scatters the post. */
  private postwoman(spec: Extract<ObstacleSpec, { kind: 'postwoman' }>): Feature {
    const { from, to, startAt } = spec;
    const route = this.track.route;
    const sign = this.sign;
    const rider = postwoman();
    const group = new Group();
    group.add(rider.group);
    const speaker = new Group();
    speaker.position.set(0, 1.85, 0);
    rider.group.add(speaker);
    const letters = new Group();
    group.add(letters);
    const flying: { mesh: Mesh; velocity: Vector3; spin: number; age: number }[] = [];
    const speed = 5.5;
    let state: 'waiting' | 'riding' | 'done' = 'waiting';
    let ride = 0;
    let wave = 0;
    const greeted = new Set<Racer>();
    const blocker = this.blocker(rider.group, sign, 0.9, 0.35, (dt, time, self) => {
      const leader = self.racers.reduce<Racer | null>((best, racer) => (!best || racer.kart.progress > best.kart.progress ? racer : best), null);
      if (state === 'waiting' && leader && (leader.kart.at - startAt) * sign >= 0) state = 'riding';
      if (state === 'riding') {
        ride += dt;
        self.at = from + sign * speed * ride;
        if ((self.at - to) * sign >= 0) state = 'done';
      } else if (state === 'waiting') self.at = from;
      // She keeps to the middle, wobbling a little; at the end she pulls in to the verge.
      self.lane = state === 'done' ? -sign * (route.halfWidth(self.at) + 1.2) : Math.sin(ride * 1.3) * 0.25;
      const point = route.coord(self.at, self.lane, 0.02);
      rider.group.position.copy(point.position);
      rider.group.rotation.y = point.yaw + (sign < 0 ? Math.PI : 0);
      rider.group.rotation.z = Math.sin(ride * 1.3) * 0.05;
      wave = Math.max(0, wave - dt * 0.7);
      rider.animate(time, state === 'riding' ? speed : 0, wave);
    });
    const scatter = (racer: Racer, world: RaceWorld) => {
      world.screen(racer, 'letters', 1.6);
      world.sayAt(speaker, 'Jéj, moje listy!', 2, 0.1);
      const paper = new MeshStandardMaterial({ color: 0xf8f5ea, side: 2 });
      for (let i = 0; i < 14; i++) {
        const mesh = new Mesh(new BoxGeometry(0.22, 0.005, 0.15), paper);
        mesh.position.copy(rider.group.position).add(new Vector3(0, 1.1, 0));
        letters.add(mesh);
        flying.push({
          mesh,
          velocity: new Vector3((Math.random() - 0.5) * 5, 2 + Math.random() * 3, (Math.random() - 0.5) * 5),
          spin: (Math.random() - 0.5) * 12,
          age: 0,
        });
      }
    };
    return {
      object: group,
      update: (dt, time, context) => {
        blocker.update(dt, time, {
          ...context,
          bump: (racer) => {
            context.bump(racer);
            scatter(racer, context.world);
          },
        });
        for (const racer of context.racers) {
          const behind = ahead(racer, blocker.at);
          if (state === 'riding' && !greeted.has(racer) && behind < -1 && behind > -4) {
            greeted.add(racer);
            wave = 1.6;
            context.world.sayAt(speaker, 'Dobrý deň!', 1.6, 0.1);
          }
        }
        for (let i = flying.length - 1; i >= 0; i--) {
          const letter = flying[i];
          letter.age += dt;
          letter.velocity.y -= 4 * dt;
          letter.velocity.multiplyScalar(1 - dt * 0.8);
          letter.mesh.position.addScaledVector(letter.velocity, dt);
          letter.mesh.rotation.x += letter.spin * dt;
          letter.mesh.rotation.z += letter.spin * 0.6 * dt;
          const floor = route.terrainHeight(letter.mesh.position.z) + 0.03;
          if (letter.mesh.position.y < floor) {
            letter.mesh.position.y = floor;
            letter.velocity.set(0, 0, 0);
            letter.spin = 0;
          }
          if (letter.age > 8) {
            letter.mesh.removeFromParent();
            flying.splice(i, 1);
          }
        }
      },
    };
  }

  /** Half the road dug up, one-way traffic by a light; driving in on red gets you stopped by the policeman. */
  private roadworks(spec: Extract<ObstacleSpec, { kind: 'roadworks' }>): Feature {
    const { at, length, side } = spec;
    const route = this.track.route;
    const sign = this.sign;
    const group = new Group();
    const half = route.halfWidth(at);
    // Lane side of the dug half for the racers' direction.
    const dug = side * sign;
    const pitLane = (dug * half) / 2;
    const pitPoint = route.coord(at, pitLane, 0.03);
    const pit = excavation(length - 1.5, half - 0.2);
    pit.position.copy(pitPoint.position);
    pit.rotation.y = pitPoint.yaw;
    group.add(pit);
    for (let d = -length / 2; d <= length / 2 + 0.01; d += 1.75) {
      const marker = cone();
      marker.position.copy(route.coord(at + d, dug * 0.15).position);
      group.add(marker);
    }
    for (const end of [-1, 1]) {
      for (let k = 0; k < 3; k++) {
        const marker = cone();
        marker.position.copy(route.coord(at + end * (length / 2 + 0.6), dug * (0.6 + k * 0.9)).position);
        group.add(marker);
      }
    }
    // Light and worker at the entrance, the policeman just past it, all on the open side's verge.
    const entry = at - sign * (length / 2 + 2.5);
    const verge = -dug * (half + 1.3);
    const place = (object: Object3D, distance: number, lane: number) => {
      const point = route.coord(distance, lane);
      object.position.copy(point.position);
      object.rotation.y = point.yaw + (sign < 0 ? 0 : Math.PI) + dug * sign * 0.6;
      group.add(object);
    };
    const light = trafficLight();
    place(light.group, entry, verge);
    const worker = roadWorker();
    place(worker.group, entry - sign * 1.5, verge - dug * 0.9);
    const officer = policeman();
    place(officer.group, entry + sign * 4, verge - dug * 0.4);
    const speaker = new Group();
    speaker.position.set(0, 1.85, 0);
    officer.group.add(speaker);
    // Green 4.5 s, red 3.5 s.
    const green = 4.5,
      red = 3.5;
    const pitBlocker = this.blocker(new Group(), sign, length / 2, half / 2, (_dt, _time, self) => {
      self.at = at;
      self.lane = pitLane;
    });
    this.gates.push({ at: entry, red: (time) => time % (green + red) >= green });
    const passed = new Map<Racer, number>();
    let raise = 0;
    return {
      object: group,
      update: (dt, time, context) => {
        const stop = time % (green + red) >= green;
        light.set(stop);
        worker.set(stop);
        raise = Math.max(0, raise - dt * 0.6);
        officer.raise(raise);
        pitBlocker.update(dt, time, context);
        for (const racer of context.racers) {
          const kart = racer.kart;
          const before = passed.get(racer) ?? kart.at;
          passed.set(racer, kart.at);
          // Into the one-way stretch on red: the policeman stops you.
          const crossed = (before - entry) * sign < 0 && (kart.at - entry) * sign >= 0;
          if (crossed && stop && kart.height < 1) {
            kart.speed = 0;
            kart.bump();
            kart.stunned = Math.max(kart.stunned, 1.4);
            raise = 1.5;
            context.world.sayAt(speaker, 'Stoj! Na červenú sa nejde!', 2.4, 0.1);
            context.world.sound('whistle', racer);
            context.world.announce('roadworks');
            racer.crashes++;
          }
        }
      },
    };
  }

  /** When the last hay tractor set off, so two never pull out at the same moment. */
  private hayStart = -Infinity;

  private hay(world: World, spec: Extract<ObstacleSpec, { kind: 'hay' }>): Feature {
    const { from, to, startAt, waitsFor, side } = spec;
    const route = this.track.route;
    const sign = this.sign;
    const rig: VehicleRig = world.createVehicle('tractor');
    const holder = new Group();
    const body = new Group();
    holder.add(body);
    body.add(rig.root);
    const mayor = new SeatedVillager(world.createMayor());
    mayor.position.copy(rig.seat);
    body.add(mayor);
    // Straw stacked on the trailer.
    if (rig.carrier) {
      rig.carrier.visible = true;
      for (const [x, y] of [[0, 0.95], [0, 1.75]]) {
        const bale = hayBale();
        bale.position.set(x, y, -2.35);
        rig.carrier.add(bale);
      }
    }
    const group = new Group();
    group.add(holder);
    const balesGroup = new Group();
    group.add(balesGroup);
    const speed = 7.5;
    const weave = 1.1;
    // Each tractor weaves about its own side of the road, so two of them do not run into each other.
    const bias = side * sign * 0.7;
    const parked = side * sign * (route.halfWidth(from) + 2.4);
    let state: 'waiting' | 'driving' | 'leaving' | 'gone' = 'waiting';
    let drive = 0;
    let leave = 0;
    let nextDrop = 0.6;
    let dropSide = 1;
    const bales: { mesh: Group; at: number; lane: number; height: number; fall: number; roll: number; drift: number; age: number; hit: Set<Racer> }[] = [];
    this.loose.push(() =>
      bales.filter((bale) => bale.age < 13.4).map((bale) => ({ at: bale.at, lane: bale.lane, halfAlong: 1.3, halfAcross: 0.55 })),
    );
    const tractor = this.blocker(holder, sign, 1.9, 0.95, (dt, time, self) => {
      const racer = self.racers[waitsFor];
      if (state === 'waiting' && racer && (racer.kart.at - startAt) * sign >= 0 && time - this.hayStart > 2.5) {
        state = 'driving';
        this.hayStart = time;
      }
      if (state === 'driving') {
        drive += dt;
        self.at = from + sign * speed * drive;
        if ((self.at - to) * sign >= 0) state = 'leaving';
      } else if (state === 'leaving') {
        // Off the road into the field beside it, and stop there.
        leave = Math.min(1, leave + dt / 2.2);
        self.at = to + sign * 12 * Math.sin((leave * Math.PI) / 2);
        if (leave >= 1) state = 'gone';
      } else if (state === 'waiting') {
        self.at = from;
      }
      // Pull out from the verge over the first two seconds, then weave.
      const pull = MathUtils.smoothstep(drive, 0, 2);
      const sway = MathUtils.lerp(parked, bias + Math.sin(drive * 1.9) * weave, pull);
      // Off to its own side of the road, into the field.
      const verge = side * sign * (route.halfWidth(self.at) + 4);
      self.lane =
        state === 'leaving' || state === 'gone'
          ? MathUtils.lerp(bias, verge, MathUtils.smoothstep(leave, 0, 1))
          : state === 'waiting'
            ? parked
            : sway;
      const point = route.coord(self.at, self.lane, 0.041);
      holder.position.copy(point.position);
      const heading =
        state === 'driving' ? (Math.cos(drive * 1.9) * weave * 1.9 * pull) / speed : state === 'leaving' ? -0.5 * sign : 0;
      holder.rotation.y = point.yaw + (sign < 0 ? Math.PI : 0) + heading * sign;
      const moving = state === 'driving' || (state === 'leaving' && leave < 1);
      body.position.y = rig.animate(time, moving ? speed : 0, 0);
      for (const wheel of rig.wheels) wheel.rotation.x += ((moving ? speed : 0) * dt) / rig.wheelRadius;
      mayor.pose(dt, time);
      // A bale at each swing, off the side the trailer swings out to.
      if (state === 'driving') {
        if (pull > 0.9) nextDrop -= dt;
        if (nextDrop <= 0) {
          nextDrop = Math.PI / 1.9;
          const mesh = hayBale();
          balesGroup.add(mesh);
          bales.push({
            mesh,
            at: self.at - sign * 3.2,
            lane: self.lane + dropSide * 0.9,
            height: 1.1,
            fall: 0,
            roll: 0,
            drift: dropSide * 0.5,
            age: 0,
            hit: new Set(),
          });
          dropSide = -dropSide;
        }
      }
    });
    return {
      object: group,
      update: (dt, time, context) => {
        tractor.update(dt, time, context);
        for (let i = bales.length - 1; i >= 0; i--) {
          const bale = bales[i];
          bale.age += dt;
          // Drop to the road, bounce once, then roll back down towards the racers.
          bale.fall -= 14 * dt;
          bale.height += bale.fall * dt;
          if (bale.height <= 0) {
            bale.height = 0;
            bale.fall = bale.fall < -3 ? -bale.fall * 0.3 : 0;
          }
          const rolling = Math.min(1, bale.age / 0.6) * 6.5;
          bale.at -= sign * rolling * dt;
          bale.lane += bale.drift * dt;
          bale.roll += (rolling * dt) / 0.45;
          const point = route.coord(bale.at, bale.lane, bale.height + 0.45);
          bale.mesh.position.copy(point.position);
          bale.mesh.rotation.set(0, point.yaw, 0);
          bale.mesh.rotateX(-bale.roll * sign);
          for (const racer of context.racers) {
            const kart = racer.kart;
            if (bale.hit.has(racer) || kart.height > 1.1) continue;
            if (Math.abs(kart.at - bale.at) < 1.3 && Math.abs(kart.lane - bale.lane) < racer.halfWidth + 0.55) {
              bale.hit.add(racer);
              context.bump(racer);
              bale.age = Math.max(bale.age, 13.4);
            }
          }
          // Off the road or rolled far enough: fade away.
          const offRoad = Math.abs(bale.lane) > route.halfWidth(bale.at) + 3;
          const fade = 1 - MathUtils.smoothstep(bale.age, 13.4, 14);
          bale.mesh.scale.setScalar(Math.max(0.001, fade));
          if (bale.age >= 14 || offRoad) {
            bale.mesh.removeFromParent();
            bales.splice(i, 1);
          }
        }
      },
    };
  }

  /** Geese grazing on the road by the nursery school; driving into them sends them flapping off in a cloud of feathers. */
  private geese(at: number): Feature {
    const route = this.track.route;
    const group = new Group();
    const flock = Array.from({ length: 6 }, (_, i) => {
      const bird = goose();
      group.add(bird.group);
      return {
        ...bird,
        at: at + (i - 2.5) * 1.6 + Math.sin(i * 7.3) * 0.8,
        lane: Math.sin(i * 3.1) * 2.2,
        phase: i * 1.37,
        fly: new Vector3(),
      };
    });
    let scatter = -1;
    let cooldown = 0;
    const lift = new Vector3();
    return {
      object: group,
      update: (dt, time, { racers, world }) => {
        cooldown = Math.max(0, cooldown - dt);
        if (scatter < 0 && cooldown === 0) {
          for (const racer of racers) {
            const kart = racer.kart;
            const hit = flock.some(
              (bird) => Math.abs(kart.at - bird.at) < 1.3 && Math.abs(kart.lane - bird.lane) < racer.halfWidth + 0.5 && kart.height < 1,
            );
            if (hit) {
              scatter = 0;
              kart.speed *= 0.8;
              racer.rig.shake = 0.3;
              world.screen(racer, 'feathers', 1.4);
              world.sound('honk', racer);
              for (const bird of flock) {
                const away = Math.sign(bird.lane - kart.lane) || 1;
                bird.fly.set(away * (2 + Math.random() * 2), 3 + Math.random() * 2, (Math.random() - 0.5) * 3);
              }
              break;
            }
          }
        }
        for (const bird of flock) {
          const wander = Math.sin(time * 0.3 + bird.phase) * 0.8;
          const home = route.coord(bird.at, bird.lane + wander);
          if (scatter >= 0) {
            // Up and away for two seconds, then glide back down to the grass.
            const t = scatter;
            const out = Math.min(t, 1.8);
            const back = MathUtils.smoothstep(t, 2.4, 5);
            lift.copy(bird.fly).multiplyScalar(out * (1 - back));
            lift.y = Math.max(0, bird.fly.y * out - 1.6 * out * out) * (1 - back);
            bird.group.position.copy(home.position).add(lift);
            bird.flap(time + bird.phase, 1 - back * 0.8);
            bird.body.rotation.x = 0;
          } else {
            bird.group.position.copy(home.position);
            bird.flap(time, 0);
            bird.peck(time, bird.phase);
          }
          bird.group.rotation.y = home.yaw + bird.phase * 2;
        }
        if (scatter >= 0) {
          scatter += dt;
          if (scatter > 5) {
            scatter = -1;
            cooldown = 4;
          }
        }
      },
    };
  }
}
