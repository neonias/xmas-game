import { AnimationClip, AnimationMixer, Euler, Group, Mesh, Quaternion, type Object3D } from 'three';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import type { VehicleRig } from '../vehicles';
import type { World } from '../world';
import { Cow } from './cow';
import type { Racer } from './racer';
import { trackSign, type Track } from './tracks';

/** Things that move on a track and get in the way: they cost speed like a crash. */
export type ObstacleSpec =
  | { kind: 'cow'; at: number }
  | { kind: 'tractor'; from: number; to: number; speed: number };

type Moving = {
  object: Group;
  /** Where it is now: along the route, across it, and its half length and half width on the road. */
  at: number;
  lane: number;
  halfAlong: number;
  halfAcross: number;
  update(dt: number, time: number): void;
};

const euler = (x: number, y: number, z: number) => new Quaternion().setFromEuler(new Euler(x, y, z));

/** The neighbour sitting on his tractor: his idle clip with the legs bent onto the seat and hands on the wheel. */
class SeatedNeighbor extends Group {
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

/**
 * The track's moving obstacles. A cow wanders back and forth across the road; the neighbour's tractor
 * crawls along one lane, and players have to get round it.
 */
export class Obstacles {
  readonly group = new Group();
  private readonly moving: Moving[] = [];
  private readonly sign: number;
  /** Racers who already bumped into an obstacle, so one touch counts once. */
  private readonly touching = new Map<Moving, Set<Racer>>();

  constructor(world: World, private readonly track: Track, cartoon: boolean, toon: (object: Object3D) => void) {
    this.sign = trackSign(track);
    for (const spec of track.obstacles ?? []) {
      const item = spec.kind === 'cow' ? this.cow(spec.at) : this.tractor(world, spec.from, spec.to, spec.speed);
      if (cartoon) toon(item.object);
      this.group.add(item.object);
      this.moving.push(item);
      this.touching.set(item, new Set());
    }
  }

  private cow(at: number): Moving {
    const cow = new Cow();
    const route = this.track.route;
    const reach = route.halfWidth(at) + 1.6;
    // Across the road and back at an amble, with a pause to graze on each verge.
    const walk = 1.1,
      graze = 2.5;
    const crossing = (2 * reach) / walk;
    const cycle = 2 * (crossing + graze);
    const item: Moving = {
      object: cow,
      at,
      lane: -reach,
      halfAlong: 0.5,
      halfAcross: 1.1,
      update: (_dt, time) => {
        const t = (time + crossing * 0.35) % cycle;
        let lane: number, heading: number, pace: number;
        if (t < crossing) {
          lane = -reach + walk * t;
          heading = 1;
          pace = 1;
        } else if (t < crossing + graze) {
          lane = reach;
          heading = 1;
          pace = 0;
        } else if (t < 2 * crossing + graze) {
          lane = reach - walk * (t - crossing - graze);
          heading = -1;
          pace = 1;
        } else {
          lane = -reach;
          heading = -1;
          pace = 0;
        }
        item.lane = lane;
        const point = route.coord(at, lane);
        cow.position.copy(point.position);
        // Walking towards +lane means facing the road's side vector.
        cow.rotation.y = point.yaw + (heading > 0 ? -Math.PI / 2 : Math.PI / 2);
        cow.animate(time, pace);
      },
    };
    return item;
  }

  private tractor(world: World, from: number, to: number, speed: number): Moving {
    const rig: VehicleRig = world.createVehicle('tractor');
    const holder = new Group();
    const body = new Group();
    holder.add(body);
    body.add(rig.root);
    const neighbor = new SeatedNeighbor(world.createNeighbor());
    neighbor.position.copy(rig.seat);
    body.add(neighbor);
    const route = this.track.route;
    // In the right-hand lane for the racers' direction of travel.
    const lane = -this.sign * 1.45;
    const item: Moving = {
      object: holder,
      at: from,
      lane,
      halfAlong: 1.9,
      halfAcross: 0.95,
      update: (dt, time) => {
        item.at = from + this.sign * ((Math.max(0, time) * speed) % Math.abs(to - from));
        const point = route.coord(item.at, lane, 0.041);
        holder.position.copy(point.position);
        holder.rotation.y = point.yaw + (this.sign < 0 ? Math.PI : 0);
        body.position.y = rig.animate(time, speed, 0);
        for (const wheel of rig.wheels) wheel.rotation.x += (speed * dt) / rig.wheelRadius;
        neighbor.pose(dt, time);
      },
    };
    return item;
  }

  /** Moves everything; racers that run into something are slowed and put behind it. */
  update(dt: number, time: number, racers: readonly Racer[], bump: (racer: Racer) => void) {
    for (const item of this.moving) {
      item.update(dt, time);
      const touching = this.touching.get(item)!;
      for (const racer of racers) {
        const kart = racer.kart;
        const along = Math.abs(kart.at - item.at) < item.halfAlong + 0.9;
        const across = Math.abs(kart.lane - item.lane) < item.halfAcross + racer.halfWidth;
        const hit = along && across && kart.height < 1.2;
        if (hit && !touching.has(racer)) {
          touching.add(racer);
          // Stop just short of it, so nobody drives through.
          if ((kart.at - item.at) * this.sign > -item.halfAlong - 0.9) kart.at = item.at - this.sign * (item.halfAlong + 1.0);
          bump(racer);
        } else if (!hit && Math.abs(kart.at - item.at) > item.halfAlong + 3) {
          touching.delete(racer);
        }
      }
    }
  }
}

