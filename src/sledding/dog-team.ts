import {
  Box3,
  Color,
  CylinderGeometry,
  Group,
  MathUtils,
  Mesh,
  MeshStandardMaterial,
  Vector3,
  type Material,
  type Object3D,
} from 'three';
import { box, sidecar } from '../art';
import { createDog, type DogId } from '../dogs';
import { RAMP_HEIGHT, RAMP_LENGTH, rampProgress } from '../route';
import type { Racer } from '../versus/racer';
import { DOGS, DOGS_ARRIVE, type TeamDrive } from './dog-drive';
import type { SledRiderRig } from './sled-rider';

/**
 * The four dogs of one sled (SANKOVACKA_PLAN.md, „Psy“): a family dog in the lead (Raya, Ela or Penny, their
 * own models) beside a village dog, and two more village dogs in the wheel pair; in harness two by two on a
 * gangline tied to the sled's `hitch`. They come running onto the meadow, mill round the sled until caught,
 * then run in their places. The team swings ahead of the sled (the sled follows it, a little late), leaps the
 * stream, pants with its tongue out when tired and flops down in the snow at the finish.
 */

type Pose = (time: number, stance: number, bark?: number, stride?: number, leap?: number) => void;
type Dog = {
  holder: Group;
  pose: Pose;
  /** Seconds of the run cycle. */
  time: number;
  /** Where it was last frame, for its heading. */
  last: Vector3;
  yaw: number;
  /** Its place in harness: metres ahead of the sled's front, and across the gangline. */
  ahead: number;
  across: number;
  /** Where it mills about before it is caught. */
  wander: number;
};

/** Village dogs: coat tints and sizes, so each team's three look like neither each other nor the lead. */
const villageCoats = [
  [0xb07a45, 1.0],
  [0x5b5148, 0.94],
  [0xe2d2b4, 1.05],
  [0x8a6a50, 0.97],
  [0x3d3a37, 1.02],
  [0xc9a36e, 0.92],
] as const;
const PUG_COAT = 0xd8b98a;
/** Heights of the dogs (to the top of the head), metres. */
const LEAD_HEIGHT = 0.72;
const VILLAGE_HEIGHT = 0.66;
const PUG_HEIGHT = 0.4;
/** Harness: the wheel pair runs this far ahead of the sled's front, the lead pair this far. */
const WHEEL = 1.35;
const LEAD = 2.6;
const ACROSS = 0.34;
const up = new Vector3(0, 1, 0);

/** Scales a dog so it is `height` tall and tints it (its materials are copied first). */
function fit(root: Object3D, height: number, tint?: number) {
  root.updateMatrixWorld(true);
  const size = new Box3().setFromObject(root).getSize(new Vector3());
  if (size.y > 0.01) root.scale.multiplyScalar(height / size.y);
  if (tint === undefined) return;
  root.traverse((node) => {
    if (!(node instanceof Mesh)) return;
    const recolor = (material: Material) => {
      const copy = material.clone() as MeshStandardMaterial;
      if ('color' in copy && copy.color) copy.color.lerp(new Color(tint), 0.55);
      return copy;
    };
    node.material = Array.isArray(node.material) ? node.material.map(recolor) : recolor(node.material);
  });
}

/** A dog: one of the family dogs' models, or Raya's drawing if the models are not loaded (yet). */
function makeDog(id: DogId, cartoon: boolean, height: number, tint?: number) {
  const holder = new Group();
  const model = createDog(id, cartoon);
  let pose: Pose;
  if (model) {
    holder.add(model.root);
    // Measured standing (a new model dog lies down).
    model.pose(0, 1);
    fit(model.root, height, tint);
    pose = (time, stance, bark = 0, stride = 0, leap = 0) => model.pose(time, stance, bark, stride, leap);
  } else {
    const drawn = sidecar(new Vector3(), new Vector3());
    drawn.dog.removeFromParent();
    drawn.dog.position.set(0, 0, 0);
    holder.add(drawn.dog);
    drawn.dogPose(0, 1);
    fit(drawn.dog, height, tint);
    pose = drawn.dogPose;
  }
  holder.traverse((node) => {
    if (node instanceof Mesh) {
      node.castShadow = true;
      node.frustumCulled = false;
    }
  });
  return { holder, pose };
}

/** A line (towline, tug line) as a thin cylinder stretched between two points each frame. */
class Line {
  readonly mesh: Mesh;
  constructor(parent: Group, material: Material, radius: number) {
    this.mesh = new Mesh(new CylinderGeometry(radius, radius, 1, 5), material);
    this.mesh.visible = false;
    parent.add(this.mesh);
  }
  set(a: Vector3, b: Vector3) {
    const span = b.clone().sub(a);
    const length = span.length();
    this.mesh.visible = length > 0.02;
    if (!this.mesh.visible) return;
    this.mesh.position.copy(a).addScaledVector(span, 0.5);
    this.mesh.quaternion.setFromUnitVectors(up, span.divideScalar(length));
    this.mesh.scale.set(1, length, 1);
  }
}

export class DogTeam {
  readonly group = new Group();
  private readonly dogs: Dog[] = [];
  private readonly pug: Dog;
  private readonly gangline: Line[];
  private readonly tugs: Line[];
  private readonly neckline: Line;
  /** The lane the team runs in, swinging ahead of the sled's; and how fast the sled's lane moves. */
  private teamLane = 0;
  private wheelLane = 0;
  private laneSpeed = 0;
  private lastLane = 0;
  private arrived = false;
  private bark = 0;
  /** Seconds since the dogs were sent for. */
  private since = 0;

  constructor(
    private readonly racer: Racer,
    readonly drive: TeamDrive,
    cartoon: boolean,
    color: number,
    /** Where on the map the dogs come running from. */
    private readonly from: Vector3,
    villageIndex: number,
  ) {
    const strap = new MeshStandardMaterial({ color, roughness: 0.7 });
    const rope = new MeshStandardMaterial({ color: 0x2f3b4c, roughness: 0.9 });
    const others: DogId[] = (['raya', 'ela', 'penny'] as const).filter((id) => id !== drive.lead);
    const slots = [
      { ahead: LEAD, across: ACROSS },
      { ahead: LEAD, across: -ACROSS },
      { ahead: WHEEL, across: ACROSS },
      { ahead: WHEEL, across: -ACROSS },
    ];
    for (let i = 0; i < DOGS; i++) {
      const [coat, size] = villageCoats[(villageIndex * 3 + i) % villageCoats.length];
      const made = i === 0 ? makeDog(drive.lead, cartoon, LEAD_HEIGHT) : makeDog(others[i % 2], cartoon, VILLAGE_HEIGHT * size, coat);
      this.dogs.push(this.harness(made, slots[i], strap, i === 0));
    }
    this.pug = this.harness(makeDog('penny', cartoon, PUG_HEIGHT, PUG_COAT), slots[3], strap, false);
    this.pug.holder.visible = false;
    this.gangline = [new Line(this.group, rope, 0.016), new Line(this.group, rope, 0.016)];
    this.tugs = this.dogs.map(() => new Line(this.group, rope, 0.011));
    this.neckline = new Line(this.group, rope, 0.009);
    this.group.visible = false;
  }

  /** Puts the dog in its harness (a strap round the chest in the player's colour) and into the team. */
  private harness(made: ReturnType<typeof makeDog>, slot: { ahead: number; across: number }, strap: MeshStandardMaterial, lead: boolean): Dog {
    const { holder, pose } = made;
    const band = new Group();
    const height = holder.children[0] ? new Box3().setFromObject(holder).getSize(new Vector3()).y : 0.6;
    box(band, strap, 0, height * 0.58, height * 0.12, height * 0.34, height * 0.07, height * 0.36);
    if (lead) box(band, 0xffd34d, 0, height * 0.64, height * 0.3, height * 0.1, height * 0.1, height * 0.04);
    holder.add(band);
    this.group.add(holder);
    return { holder, pose, time: Math.random() * 3, last: new Vector3(), yaw: 0, ahead: slot.ahead, across: slot.across, wander: Math.random() * Math.PI * 2 };
  }

  /** The lead dog, for speech bubbles. */
  get leader(): Object3D {
    return this.dogs[0].holder;
  }

  /** Where the lead dog is on the road: distance along it and lane. */
  get leadSpot() {
    const kart = this.racer.kart;
    return { at: kart.at + kart.sign * (this.front + LEAD), lane: this.teamLane };
  }

  private get front() {
    return (this.racer.sled?.length ?? 1) / 2;
  }

  /** A bark from the lead (for „Hija!“, a cat, a sausage). */
  woof() {
    this.bark = 0.5;
  }

  update(dt: number, clock: number) {
    const drive = this.drive;
    const kart = this.racer.kart;
    const route = kart.route;
    if (drive.phase === 'sled') return;
    this.group.visible = true;
    this.since += dt;
    this.bark = Math.max(0, this.bark - dt);

    // The team swings ahead of the sled: it runs where the sled is heading, the sled catches up.
    const lane = kart.lane;
    this.laneSpeed = MathUtils.damp(this.laneSpeed, (lane - this.lastLane) / Math.max(dt, 1e-3), 6, dt);
    this.lastLane = lane;
    const limit = route.halfWidth(kart.at) - 0.5;
    if (!this.arrived) this.teamLane = this.wheelLane = lane;
    this.arrived = true;
    this.teamLane = MathUtils.damp(this.teamLane, MathUtils.clamp(lane + this.laneSpeed * 0.55, -limit, limit), 5, dt);
    this.wheelLane = MathUtils.damp(this.wheelLane, (this.teamLane + lane) / 2, 7, dt);

    const caught = Math.floor(drive.hitched);
    const running = drive.hitchedUp;
    const speed = running ? kart.speed : 0;
    const done = drive.phase === 'done';
    const pugOn = drive.pug > 0;
    this.pug.holder.visible = pugOn;
    this.dogs[3].holder.visible = !pugOn;

    const hitchPoint = this.racer.rig.vehicle.root.localToWorld((this.racer.rig as SledRiderRig).sled.hitch.clone());
    const team = [...this.dogs.slice(0, 3), pugOn ? this.pug : this.dogs[3]];
    for (const [i, dog] of team.entries()) {
      const inHarness = running || i < caught;
      const at = kart.at + kart.sign * (this.front + dog.ahead);
      const dogLane = (dog.ahead === LEAD ? this.teamLane : this.wheelLane) + dog.across * kart.sign;
      const slot = route.coord(at, dogLane, this.jumpHeight(at));
      let target = slot.position;
      let stride = speed > 0.4 ? 1 : 0;
      let leap = this.leap(at);
      if (!inHarness) {
        // Running in from the village, then milling round the sled until caught.
        const centre = route.coord(kart.at + kart.sign * 1.2, lane).position;
        dog.wander += dt * (0.9 + i * 0.13);
        const mill = centre.clone().add(new Vector3(Math.cos(dog.wander) * (2.2 + i * 0.35), 0, Math.sin(dog.wander) * (2.2 + i * 0.35)));
        mill.y = route.terrainHeight(mill.z);
        const t = MathUtils.smoothstep(this.since, 0, DOGS_ARRIVE + i * 0.15);
        target = this.from.clone().lerp(mill, t);
        target.y = route.terrainHeight(target.z);
        stride = 1;
        leap = 0;
      } else if (drive.tangle > 0) {
        // „Psie klbko“: the dogs run round and round in a heap.
        const centre = route.coord(kart.at + kart.sign * (this.front + 2), this.teamLane).position;
        const angle = clock * 5 + (i * Math.PI) / 2;
        target = centre.add(new Vector3(Math.cos(angle) * 0.8, 0, Math.sin(angle) * 0.8));
        stride = 1;
      }
      // In harness the dogs are where their slot is; loose ones run there.
      const position = dog.holder.position;
      if (inHarness && drive.tangle === 0) position.copy(target);
      else position.lerp(target, 1 - Math.exp(-dt * (inHarness ? 8 : 6)));
      const moved = position.clone().sub(dog.last);
      moved.y = 0;
      if (moved.lengthSq() > 1e-6 && (stride > 0 || !inHarness)) dog.yaw = MathUtils.lerp(dog.yaw, dog.yaw + wrap(Math.atan2(moved.x, moved.z) - dog.yaw), 1 - Math.exp(-dt * 12));
      else if (inHarness) dog.yaw = MathUtils.lerp(dog.yaw, dog.yaw + wrap(slot.yaw + (kart.sign < 0 ? Math.PI : 0) - dog.yaw), 1 - Math.exp(-dt * 6));
      dog.last.copy(position);
      dog.holder.rotation.y = dog.yaw;
      const moving = !inHarness || stride > 0;
      dog.time += dt * (moving ? MathUtils.clamp((inHarness ? speed : 7) / 6.5, 0.7, 2) : 1);
      // Tired dogs pant with their tongues out; the lead barks at „Hija!“.
      const pant = drive.tired || done ? 0.45 + Math.sin(clock * 14 + i) * 0.25 : 0;
      const bark = i === 0 ? Math.max(pant, this.bark > 0 ? Math.sin((this.bark / 0.5) * Math.PI) : 0) : pant;
      // Over the finish line they flop down in the snow once the sled stops.
      const lying = done && kart.speed < 1.2;
      dog.pose(dog.time, lying ? 0 : 1, bark, moving && !lying ? stride : 0, leap);
    }

    // The lines: sled → between the wheel pair → between the lead pair, a tug line to each hitched dog.
    const wheelMid = route.coord(kart.at + kart.sign * (this.front + WHEEL - 0.45), this.wheelLane, this.jumpHeight(kart.at + kart.sign * (this.front + WHEEL)) + 0.3).position;
    const leadMid = route.coord(kart.at + kart.sign * (this.front + LEAD - 0.45), this.teamLane, this.jumpHeight(kart.at + kart.sign * (this.front + LEAD)) + 0.32).position;
    const anyone = running || caught > 0;
    this.gangline[0].mesh.visible = this.gangline[1].mesh.visible = anyone;
    if (anyone) {
      this.gangline[0].set(hitchPoint, wheelMid);
      if (running || caught > 0) this.gangline[1].set(wheelMid, leadMid);
    }
    for (const [i, tug] of this.tugs.entries()) {
      const dog = team[i];
      const inHarness = running || i < caught;
      tug.mesh.visible = inHarness;
      if (inHarness) tug.set(dog.holder.position.clone().add(new Vector3(0, 0.34, -0.15)), i < 2 ? leadMid : wheelMid);
    }
    const leadOn = running || caught >= 2;
    this.neckline.mesh.visible = leadOn;
    if (leadOn) this.neckline.set(team[0].holder.position.clone().add(new Vector3(0, 0.42, 0.2)), team[1].holder.position.clone().add(new Vector3(0, 0.42, 0.2)));
  }

  /** How high a dog at `at` is: up the ramp and over the stream. */
  private jumpHeight(at: number) {
    const route = this.racer.kart.route;
    const sign = this.racer.kart.sign;
    for (const moat of route.moats) {
      const progress = rampProgress(moat, at, sign);
      if (progress > 0 && progress <= 1) return progress * RAMP_HEIGHT;
      // From the lip over the water to a metre or two past the far bank.
      const flight = (progress - 1) * RAMP_LENGTH;
      const span = moat.gap + 2.5;
      if (flight > 0 && flight < span) {
        const t = flight / span;
        return RAMP_HEIGHT * (1 - t) + Math.sin(t * Math.PI) * 1.1;
      }
    }
    return 0;
  }

  private leap(at: number) {
    const route = this.racer.kart.route;
    const sign = this.racer.kart.sign;
    for (const moat of route.moats) {
      const flight = (rampProgress(moat, at, sign) - 1) * RAMP_LENGTH;
      const span = moat.gap + 2.5;
      if (flight > 0 && flight < span) return 0.25 + (flight / span) * 0.5;
    }
    return 0;
  }

  dispose() {
    this.group.removeFromParent();
  }
}

const wrap = (angle: number) => Math.atan2(Math.sin(angle), Math.cos(angle));
