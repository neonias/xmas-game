import {
  AdditiveBlending, CircleGeometry, CylinderGeometry, Group, MathUtils,
  Mesh, MeshBasicMaterial, MeshStandardMaterial, OctahedronGeometry, type Object3D, SphereGeometry, Vector3,
  BoxGeometry,
} from 'three';
import { box, oval, rod } from './art';
import { setToon } from './cartoon-art';
import type { Driver } from './driver';
import { buildForklift } from './forklift';
import { ULT_TIMING as T, type MoatEncounter } from './moat';
import { Pikachu } from './pikachu';
import { elzaFor } from './versus/abilities/elza-model';
import { gavelMesh } from './versus/weapons/art';
import { flowerModel, seedMesh, type FlowerModel } from './versus/weapons/flower-art';

/** What the moat stage knows about the scene this frame, in its own space. */
export type UltScene = {
  encounter: MoatEncounter;
  dt: number;
  driver: Driver;
  crocodile: Object3D;
  ground: (x: number) => number;
  bank: Vector3;
  waterY: number;
  cartoon: boolean;
};

const forward = new Vector3(0, 0, 1);
const smooth = MathUtils.smoothstep;
const v = new Vector3();
const w = new Vector3();

export function rifle() {
  const gun = new Group();
  const wood = 0x7a4a24;
  const steel = 0x2b2e33;
  box(gun, wood, 0, -0.03, 0.06, 0.045, 0.09, 0.3).rotation.x = -0.12;
  box(gun, wood, 0, 0, 0.32, 0.04, 0.05, 0.3);
  rod(gun, steel, [0, 0.025, 0.2], [0, 0.025, 0.78], 0.012);
  box(gun, steel, 0, 0.05, 0.36, 0.02, 0.02, 0.06);
  box(gun, steel, 0, -0.04, 0.24, 0.012, 0.05, 0.02);
  return gun;
}

const boltSteps = 7;
const boltGeometry = new CylinderGeometry(1, 1, 1, 5);
const boltMaterial = new MeshBasicMaterial({ color: 0xfff7a0, toneMapped: false });
const up = new Vector3(0, 1, 0);

/** A lightning bolt: thin segments that zigzag() lays out afresh every few frames. */
export function bolt() {
  const group = new Group();
  for (let i = 0; i < boltSteps; i++) group.add(new Mesh(boltGeometry, boltMaterial));
  return group;
}

export function zigzag(bolt: Group, from: Vector3, to: Vector3) {
  const a = new Vector3().copy(from);
  const b = new Vector3();
  for (let i = 1; i <= boltSteps; i++) {
    b.lerpVectors(from, to, i / boltSteps);
    if (i < boltSteps) b.add(v.set(Math.random() - 0.5, (Math.random() - 0.5) * 1.6, Math.random() - 0.5).multiplyScalar(0.16));
    const segment = bolt.children[i - 1];
    const length = w.subVectors(b, a).length();
    segment.position.lerpVectors(a, b, 0.5);
    segment.quaternion.setFromUnitVectors(up, w.normalize());
    segment.scale.set(0.014, length, 0.014);
    a.copy(b);
  }
}

/** The ultimates of the moat fight, drawn over the stage: props, helpers and their effect on the crocodile. */
export class UltShow extends Group {
  private readonly rifle = rifle();
  private readonly flash = new Mesh(new SphereGeometry(0.06, 10, 8),
    new MeshBasicMaterial({ color: 0xffe27a, transparent: true, opacity: 0.9, blending: AdditiveBlending, depthWrite: false }));
  private readonly pellets: Mesh[] = [];
  private readonly shards: Mesh[] = [];
  private readonly puffs: Mesh[] = [];
  private readonly ice = new Mesh(new BoxGeometry(1, 1, 1), new MeshStandardMaterial({
    color: 0xc4ecff, emissive: 0x3a7fa8, emissiveIntensity: 0.35, roughness: 0.08, metalness: 0.1,
    transparent: true, opacity: 0.5, depthWrite: false,
  }));
  private readonly spike: Mesh;
  private readonly beam = new Mesh(new CylinderGeometry(1, 1, 1, 12, 1, true), new MeshBasicMaterial({
    color: 0xaee6ff, transparent: true, opacity: 0.75, blending: AdditiveBlending, depthWrite: false, toneMapped: false,
  }));
  private readonly hammer = gavelMesh();
  private readonly shadow = new Mesh(new CircleGeometry(1, 32),
    new MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.3, depthWrite: false }));
  private readonly stars = new Group();
  private readonly pikachu = new Pikachu();
  private readonly bolts: Group[] = [];
  private readonly glow = new Mesh(new SphereGeometry(1, 16, 12),
    new MeshBasicMaterial({ color: 0xfff27a, transparent: true, opacity: 0, blending: AdditiveBlending, depthWrite: false }));
  private readonly seed = seedMesh().group;
  private forklift?: { root: Group; mast: Object3D; carriage: Object3D; wheels: Object3D[]; radius: number; x: number };
  private flower?: FlowerModel;
  private elza: Driver | null = null;
  private hidDriver: Driver | null = null;
  private bulked: Driver | null = null;
  private boltTime = 0;
  private release?: Vector3;
  /** Where the crocodile stood when a finisher began. */
  private readonly start = new Vector3();
  private startSet = false;
  pan = 0;

  constructor() {
    super();
    this.flash.visible = false;
    for (let i = 0; i < 3; i++) {
      const pellet = new Mesh(new SphereGeometry(0.025, 8, 6), new MeshStandardMaterial({ color: 0xb8bcc2, metalness: 0.7, roughness: 0.3 }));
      this.pellets.push(pellet);
    }
    const shardMaterial = new MeshStandardMaterial({ color: 0xe6f8ff, emissive: 0x7cc8ff, emissiveIntensity: 0.8, roughness: 0.1 });
    for (let i = 0; i < 12; i++) this.shards.push(new Mesh(new OctahedronGeometry(0.08), shardMaterial));
    this.spike = new Mesh(new OctahedronGeometry(1), shardMaterial);
    this.spike.scale.set(0.11, 0.42, 0.11);
    const puffMaterial = new MeshBasicMaterial({ color: 0xdff4ff, transparent: true, opacity: 0.7, depthWrite: false });
    for (let i = 0; i < 9; i++) this.puffs.push(new Mesh(new SphereGeometry(1, 10, 8), puffMaterial));
    this.ice.renderOrder = 2;
    this.hammer.scale.setScalar(3);
    this.hammer.rotation.order = 'XYZ';
    this.shadow.rotation.x = -Math.PI / 2;
    for (let i = 0; i < 3; i++) {
      const star = oval(this.stars, 0xffe14d, 0, 0, 0, 0.05, 0.05, 0.02);
      star.position.set(Math.cos(i * 2.09) * 0.25, 0, Math.sin(i * 2.09) * 0.25);
    }
    for (let i = 0; i < 3; i++) this.bolts.push(bolt());
    this.add(this.spike, this.beam, this.rifle, this.flash, ...this.pellets, ...this.shards, ...this.puffs, this.ice, this.hammer, this.shadow,
      this.stars, this.pikachu, ...this.bolts, this.glow, this.seed);
    this.hideAll();
  }

  private hideAll() {
    for (const child of this.children) child.visible = false;
  }

  /** Puts everything back for the next fight or scene. */
  reset() {
    this.hideAll();
    this.restoreDriver();
    this.bulked?.bulk(0);
    this.bulked = null;
    this.startSet = false;
    this.release = undefined;
    this.pan = 0;
  }

  private restoreDriver() {
    if (this.hidDriver) this.hidDriver.visible = true;
    this.hidDriver = null;
    if (this.elza) this.elza.visible = false;
  }

  /** Call after the stage has placed the driver and the crocodile; it adjusts both for the ultimate. */
  update(scene: UltScene) {
    const { encounter } = scene;
    this.hideAll();
    this.pan = 0;
    const kind = encounter.ultKind;
    if (kind !== 'ice') this.restoreDriver();
    if (kind !== 'muscle' && this.bulked) {
      this.bulked.bulk(0);
      this.bulked = null;
    }
    if (!encounter.finisher) {
      this.startSet = false;
      this.release = undefined;
    }
    if (encounter.frozen > 0) this.drawIce(scene);
    if (encounter.finisher && !this.startSet) {
      this.start.copy(scene.crocodile.position);
      this.startSet = true;
    }
    switch (kind) {
      case 'rifle': return this.drawRifle(scene);
      case 'ice': return this.drawElza(scene);
      case 'hammer': return this.drawHammer(scene);
      case 'muscle': return this.drawMuscles(scene);
    }
    if (!encounter.finisher) return;
    if (kind === 'forklift') this.drawForklift(scene);
    else if (kind === 'plant') this.drawPlant(scene);
    else if (kind === 'pikachu') this.drawPikachu(scene);
  }

  /** The crocodile's head, roughly, in stage space. */
  private head(crocodile: Object3D, target = new Vector3()) {
    return target.copy(crocodile.position).add(v.set(-0.8, 0.45, 0));
  }

  /** A point in the driver's own space, in stage space. */
  private fromDriver(driver: Object3D, local: Vector3, target = new Vector3()) {
    return target.copy(local).applyQuaternion(driver.quaternion).add(driver.position);
  }

  private drawRifle({ encounter, driver, crocodile }: UltScene) {
    const t = encounter.ultTime;
    if (t > encounter.ult.busy + 0.15) return;
    const raise = smooth(t, 0, 0.3);
    driver.reach('right', new Vector3(-0.1, MathUtils.lerp(1.0, 1.3, raise), MathUtils.lerp(0.2, 0.08, raise)), forward);
    driver.reach('left', new Vector3(0.02, MathUtils.lerp(1.05, 1.33, raise), MathUtils.lerp(0.25, 0.42, raise)), forward);
    this.rifle.visible = true;
    this.fromDriver(driver, new Vector3(-0.06, MathUtils.lerp(1.0, 1.32, raise), 0.02), this.rifle.position);
    this.rifle.quaternion.copy(driver.quaternion);
    this.rifle.rotateX(-0.12 * (1 - raise) + 0.18);
    this.rifle.updateMatrixWorld(true);
    const muzzle = this.rifle.localToWorld(new Vector3(0, 0.025, 0.8));
    this.worldToLocal(muzzle);
    const target = this.head(crocodile);
    for (const [i, shot] of T.rifleShots.entries()) {
      const flight = (t - (shot - 0.12)) / 0.12;
      const pellet = this.pellets[i];
      pellet.visible = flight >= 0 && flight < 1;
      if (pellet.visible) pellet.position.lerpVectors(muzzle, target, flight);
      if (flight >= 0 && flight < 0.4) {
        this.flash.visible = true;
        this.flash.position.copy(muzzle);
        this.flash.scale.setScalar(1 + flight * 3);
      }
    }
  }

  private drawElza(scene: UltScene) {
    const { encounter, driver, dt } = scene;
    const t = encounter.ultTime;
    this.drawPuffs(driver.position, t, 0.1);
    this.drawPuffs(driver.position, t - (T.elzaEnd - 0.35), 0.1);
    const elza = encounter.elza ? (this.elza ??= elzaFor(this, scene.cartoon)) : null;
    if (!elza) {
      this.restoreDriver();
      return;
    }
    if (elza.parent !== this) this.add(elza);
    elza.visible = true;
    driver.visible = false;
    this.hidDriver = driver;
    elza.position.copy(driver.position);
    elza.rotation.copy(driver.rotation);
    // No blade: she fights with ice, so the swing itself is drawn below as a throw.
    elza.fightPose(dt, 0, 1, encounter.jumpHeight, encounter.playerHit / 0.42, false, encounter.playerPace, encounter.playerStride);
    const target = this.head(scene.crocodile).add(v.set(0.45, -0.1, 0));

    // The opening spell: both hands forward, a beam of ice and a stream of shards that freeze it.
    const cast = smooth(t, 0.45, 0.65) * (1 - smooth(t, 1.2, 1.5));
    if (cast > 0) {
      for (const side of [-1, 1]) {
        elza.reach(side < 0 ? 'right' : 'left', new Vector3(side * 0.1, 1.0 + cast * 0.28, 0.25 + cast * 0.38), forward);
      }
    }
    const hand = this.fromDriver(elza, new Vector3(0, 1.28, 0.68));
    const beam = smooth(t, 0.68, 0.78) * (1 - smooth(t, 1.05, 1.2));
    if (beam > 0) {
      this.beam.visible = true;
      this.beam.position.lerpVectors(hand, target, 0.5);
      this.beam.quaternion.setFromUnitVectors(up, w.subVectors(target, hand).normalize());
      const pulse = 1 + Math.sin(encounter.time * 50) * 0.2;
      this.beam.scale.set(0.07 * beam * pulse, hand.distanceTo(target), 0.07 * beam * pulse);
    }
    for (const [i, shard] of this.shards.entries()) {
      const flight = (t - 0.68 - i * 0.04) / 0.2;
      shard.visible = flight >= 0 && flight < 1;
      if (!shard.visible) continue;
      shard.position.lerpVectors(hand, target, flight);
      shard.position.y += Math.sin(i * 2.1) * 0.12 * Math.sin(Math.PI * flight);
      shard.position.z += Math.cos(i * 1.7) * 0.12 * Math.sin(Math.PI * flight);
      shard.rotation.set(flight * 9 + i, flight * 7, 0);
    }
    this.drawPuffs(target, t - T.iceHit, 0.2);

    // E: she throws an ice spike, which hits from anywhere (see MoatEncounter.step).
    const thrown = encounter.swingElapsed;
    if (thrown < 0.4) {
      const arm = Math.sin(Math.PI * Math.min(1, thrown / 0.3));
      elza.reach('right', new Vector3(-0.12, 1.05 + arm * 0.3, 0.1 + arm * 0.5), forward);
      const flight = (thrown - 0.08) / 0.17;
      if (flight >= 0 && flight < 1) {
        const from = this.fromDriver(elza, new Vector3(-0.12, 1.35, 0.6));
        this.spike.visible = true;
        this.spike.position.lerpVectors(from, target, flight);
        this.spike.quaternion.setFromUnitVectors(up, w.subVectors(target, from).normalize());
      }
      // Splinters where it lands.
      const burst = (thrown - 0.25) / 0.2;
      if (burst >= 0 && burst < 1) {
        for (const [i, shard] of this.shards.entries()) {
          const angle = i * 1.05;
          shard.visible = true;
          shard.position.copy(target).add(v.set(-Math.abs(Math.cos(angle)) * burst * 0.5,
            Math.sin(angle) * burst * 0.45 + burst * 0.2, Math.cos(angle * 1.3) * burst * 0.4));
          shard.scale.setScalar(1 - burst * 0.6);
          shard.rotation.set(burst * 8 + i, burst * 5, 0);
        }
      }
    }
    if (thrown >= 0.45) for (const shard of this.shards) shard.scale.setScalar(1);
  }

  private drawPuffs(at: Vector3, t: number, spread: number) {
    if (t < 0 || t > 0.6) return;
    const k = t / 0.6;
    for (const [i, puff] of this.puffs.entries()) {
      const angle = i * 2.4;
      puff.visible = true;
      puff.position.set(at.x + Math.cos(angle) * (spread + k * 0.45), at.y + 0.2 + (i % 3) * 0.45 + k * 0.3,
        at.z + Math.sin(angle) * (spread + k * 0.3));
      puff.scale.setScalar(0.12 + Math.sin(Math.PI * k) * 0.22);
    }
  }

  private drawIce({ encounter, crocodile }: UltScene) {
    const grow = smooth(T.iceFreeze - encounter.frozen, 0, 0.15);
    const melt = smooth(encounter.frozen, 0, 0.35);
    this.ice.visible = true;
    this.ice.position.copy(crocodile.position).add(v.set(0.05, 0.38, 0));
    this.ice.scale.set(2.5 * grow, 0.85 * grow * (0.6 + 0.4 * melt), 1.0 * grow);
    this.ice.material.opacity = 0.5 * melt;
  }

  /** Paťo's mallet from the sky: a knock-out, so it plays as the fight's result. */
  private drawHammer({ encounter, crocodile, driver }: UltScene) {
    const t = encounter.resultTime;
    const point = this.head(crocodile, w).add(v.set(0.1, 0, 0));
    const ground = crocodile.position.y;
    const raise = smooth(t, 0, 0.35) * (1 - smooth(t, 1.1, 1.4));
    if (raise > 0) {
      driver.reach('right', new Vector3(-0.2, 1.0 + raise * 0.75, 0.25), new Vector3(0, 1, 0));
      driver.reach('left', new Vector3(0.2, 1.0 + raise * 0.75, 0.25), new Vector3(0, 1, 0));
    }
    // A growing shadow, then the mallet drops face first onto the head.
    this.shadow.visible = t > 0.5 && t < 2.6;
    this.shadow.position.set(point.x, ground + 0.03, point.z);
    this.shadow.scale.setScalar(0.15 + 0.4 * smooth(t, 0.5, T.hammerHit));
    const fall = smooth(t, 1.0, T.hammerHit) ** 2;
    const leave = smooth(t, 2.2, 2.8);
    this.hammer.visible = t > 1.0 && t < 2.8;
    const impact = Math.max(0, 0.12 - Math.abs(t - T.hammerHit - 0.06)) * 2;
    this.hammer.position.set(point.x + 0.06, MathUtils.lerp(7, point.y + 0.62, fall) + leave * 3 + impact, point.z);
    this.hammer.rotation.set(0, 0, Math.PI / 2 - 0.5 * (1 - fall));
    this.hammer.scale.setScalar(3 * (1 - leave * 0.8));
    // The crocodile is flattened for good and sees stars.
    const squash = smooth(t, T.hammerHit, T.hammerHit + 0.05);
    crocodile.scale.set(1 + squash * 0.15, 1 - squash * 0.45, 1 + squash * 0.15);
    if (squash > 0.3) this.drawStars(crocodile, t);
  }

  private drawStars(crocodile: Object3D, t: number) {
    this.stars.visible = true;
    this.head(crocodile, this.stars.position).y += 0.15 + 0.3 * crocodile.scale.y;
    this.stars.rotation.y = t * 5;
  }

  private drawMuscles({ encounter, driver, crocodile }: UltScene) {
    const t = encounter.ultTime;
    const pump = smooth(t, 0, 0.6) * (t < 0.6 ? 1 : smooth(encounter.buff, 0, 0.5));
    driver.bulk(1.5 * pump * (1 + Math.sin(encounter.time * 9) * 0.05));
    this.bulked = driver;
    if (t < 0.6) {
      const flex = Math.sin(Math.PI * t / 0.6);
      driver.reach('right', new Vector3(-0.32, 1.1 + flex * 0.35, 0.1), new Vector3(0, 1, 0));
      driver.reach('left', new Vector3(0.32, 1.1 + flex * 0.35, 0.1), new Vector3(0, 1, 0));
    }
    if (encounter.finisher !== 'muscle') return;
    // One punch and it flies off screen towards the river; only the splash is heard.
    const r = encounter.resultTime;
    const punch = Math.sin(Math.PI * Math.min(1, r / 0.35));
    driver.reach('right', new Vector3(-0.15, 1.15, 0.25 + punch * 0.45), forward);
    crocodile.position.copy(this.start).add(v.set(r * 11, r * 4.5 - r * r * 1.2, -r * 0.6));
    crocodile.rotation.z = -r * 9;
    crocodile.visible = r < 1.1;
  }

  // ---------------------------------------------------------------- Finishers

  private drawForklift({ encounter, crocodile, driver, ground, bank, waterY }: UltScene) {
    const r = encounter.resultTime;
    if (!this.forklift) {
      const rig = buildForklift();
      if (rig.carrier) rig.carrier.visible = false;
      rig.root.rotation.y = Math.PI / 2;
      this.forklift = {
        root: rig.root,
        mast: rig.root.getObjectByName('Forklift mast')!,
        carriage: rig.root.getObjectByName('Forklift carriage')!,
        wheels: rig.wheels,
        radius: rig.wheelRadius,
        x: -9,
      };
    }
    const lift = this.forklift;
    if (lift.root.parent !== this) this.add(lift.root);
    lift.root.visible = true;
    // Zdenka shouts and steps aside, towards the camera.
    driver.position.z += 0.9 * smooth(r, 0.25, 0.75);
    const shout = smooth(r, 0, 0.2) * (1 - smooth(r, 0.9, 1.2));
    if (shout > 0) driver.reach('right', new Vector3(-0.15, 1.0 + shout * 0.55, 0.3), new Vector3(0, 0.5, 1).normalize());

    const reachFork = 1.85;
    const scoopX = this.start.x - reachFork;
    const stopX = bank.x - 1.0;
    let x = r < T.forkliftScoop
      ? MathUtils.lerp(-9, scoopX, 1 - (1 - smooth(r, 0.5, T.forkliftScoop)) ** 2)
      : MathUtils.lerp(scoopX, stopX, smooth(r, 2.3, 3.5));
    if (r < 0.5) x = -9;
    const rolled = x - lift.x;
    lift.x = x;
    for (const wheel of lift.wheels) wheel.rotation.x += rolled / lift.radius;
    const toBank = smooth(x, bank.x - 3, bank.x - 1);
    const y = MathUtils.lerp(ground(x), bank.y, toBank);
    lift.root.position.set(x, y, this.start.z);
    const raise = smooth(r, T.forkliftScoop, 2.3) * (1 - smooth(r, 4.2, 4.7));
    lift.carriage.position.y = 0.04 + raise * 0.6;
    const tilt = smooth(r, 3.45, 3.75) * (1 - smooth(r, 4.2, 4.7));
    lift.mast.rotation.x = -0.03 + tilt * 0.45;

    if (r < T.forkliftScoop) return;
    // On the forks, then sliding off into the water.
    const slide = smooth(r, 3.55, T.forkliftDrop);
    const sink = smooth(r, T.forkliftDrop, T.forkliftDrop + 0.5);
    const forkTop = y + lift.carriage.position.y + 0.05 - tilt * 0.35;
    crocodile.position.set(x + reachFork + slide * 1.4,
      MathUtils.lerp(forkTop, waterY - 0.1, slide ** 2) - sink * 0.9,
      MathUtils.lerp(this.start.z, bank.z + 0.16, slide));
    crocodile.rotation.x += slide * 0.5;
    crocodile.visible = sink < 1;
    this.pan = smooth(r, 2.3, 3.6);
  }

  private drawPlant({ encounter, crocodile, driver, ground, bank, waterY, cartoon }: UltScene) {
    const r = encounter.resultTime;
    if (!this.flower) {
      this.flower = flowerModel(1);
      this.flower.patch.visible = false;
      this.flower.root.rotation.y = Math.PI / 2;
      this.flower.root.scale.setScalar(1);
      if (cartoon) setToon(this.flower.root, true);
    }
    const flower = this.flower;
    if (flower.root.parent !== this) this.add(flower.root);
    const spotX = this.start.x + 1.15;
    const spotZ = this.start.z - 0.45;
    // Luky throws the seed.
    const throwing = smooth(r, 0, 0.25) * (1 - smooth(r, 0.35, 0.6));
    if (throwing > 0) driver.reach('right', new Vector3(-0.2, 1.0 + throwing * 0.6, 0.2 + throwing * 0.2), forward);
    const flight = (r - 0.3) / 0.5;
    this.seed.visible = flight >= 0 && flight < 1;
    if (this.seed.visible) {
      this.fromDriver(driver, new Vector3(-0.2, 1.6, 0.4), v);
      this.seed.position.lerpVectors(v, w.set(spotX, ground(spotX), spotZ), flight);
      this.seed.position.y += Math.sin(Math.PI * flight) * 1.2;
    }
    if (r < 0.8) return;
    flower.root.visible = true;
    flower.root.position.set(spotX, ground(spotX), spotZ);
    flower.mound.visible = true;
    for (const clod of flower.clods) clod.mesh.visible = false;
    flower.sprout.visible = r < 1.1;
    flower.sprout.scale.setScalar(smooth(r, 0.8, 0.95));
    const grown = smooth(r, 1.0, 1.5);
    flower.plant.visible = grown > 0;
    flower.plant.scale.setScalar(Math.max(0.001, grown));
    const lean = r < T.plantGrab
      ? -0.6 * smooth(r, 1.5, T.plantGrab)
      : MathUtils.lerp(-0.6, 0.95, smooth(r, T.plantGrab, T.plantRelease)) * (1 - smooth(r, 2.5, 3.2));
    flower.root.rotation.set(0, Math.PI / 2, 0);
    flower.root.rotateX(lean);
    const bite = smooth(r, 1.6, T.plantGrab) * (1 - smooth(r, T.plantRelease, 2.6));
    for (const petal of flower.petals) petal.rotation.z = -0.5 * bite;
    if (r < T.plantGrab) return;

    flower.root.updateMatrixWorld(true);
    const mouth = this.worldToLocal(flower.head.getWorldPosition(v)).add(w.set(0, -0.3, 0));
    const water = w.set(bank.x + 2.45, waterY, bank.z + 0.16);
    if (r < T.plantRelease) {
      crocodile.position.lerpVectors(this.start, mouth, smooth(r, T.plantGrab, T.plantGrab + 0.15));
      crocodile.rotation.z = -0.4 * smooth(r, T.plantGrab, T.plantRelease);
    } else {
      // Flung over the bank into the river.
      const fly = Math.min(1, (r - T.plantRelease) / (T.plantSplash - T.plantRelease));
      this.release ??= mouth.clone();
      crocodile.position.lerpVectors(this.release, water, fly);
      crocodile.position.y += Math.sin(Math.PI * fly) * 2.2;
      crocodile.position.y -= smooth(r, T.plantSplash, T.plantSplash + 0.5) * 0.9;
      crocodile.rotation.z = -0.4 - fly * Math.PI * 2;
      crocodile.visible = r < T.plantSplash + 0.5;
    }
    this.pan = smooth(r, 2.2, 3.1);
  }

  private drawPikachu({ encounter, crocodile, ground, driver, dt }: UltScene) {
    const r = encounter.resultTime;
    const pikachu = this.pikachu;
    const call = smooth(r, 0, 0.2) * (1 - smooth(r, 0.8, 1.1));
    if (call > 0) driver.reach('right', new Vector3(-0.2, 1.0 + call * 0.6, 0.35), new Vector3(0, 1, 0));
    pikachu.visible = r > 0.4;
    const stopX = this.start.x - 1.35;
    const run = (r - 0.4) / 1.1;
    const x = MathUtils.lerp(-8, stopX, Math.min(1, run));
    const zap = smooth(r, 1.55, 1.75) * (1 - smooth(r, 2.55, 2.8));
    const cheer = smooth(r, 2.9, 3.1);
    const hop = Math.sin(Math.PI * MathUtils.clamp((r - 1.6) / 0.5, 0, 1)) * 0.35;
    pikachu.position.set(x, ground(x) + hop, 0.7);
    pikachu.rotation.set(0, Math.PI / 2 - cheer * 0.9, 0);
    pikachu.scale.setScalar(1.3);
    pikachu.pose(encounter.time, run < 1 ? 1 : 0, zap, cheer);

    const knocked = smooth(r, 2.5, 2.9);
    // Belly up, legs in the air.
    crocodile.rotation.z = Math.PI * knocked;
    crocodile.position.y += knocked * 0.62;
    if (zap > 0.5) {
      pikachu.updateMatrixWorld(true);
      const origin = this.worldToLocal(pikachu.localToWorld(v.copy(pikachu.sparkOrigin)));
      this.boltTime -= dt;
      const target = w.copy(crocodile.position).add(new Vector3(0, 0.4, 0));
      for (const [i, bolt] of this.bolts.entries()) {
        bolt.visible = true;
        if (this.boltTime <= 0) zigzag(bolt, origin, target.clone().add(new Vector3(-0.5 + i * 0.5, (i - 1) * 0.1, 0)));
      }
      if (this.boltTime <= 0) this.boltTime = 0.05;
      this.glow.visible = true;
      this.glow.position.copy(target);
      this.glow.scale.set(1.0, 0.4, 0.45);
      this.glow.material.opacity = 0.12 + 0.08 * Math.sin(encounter.time * 60);
      crocodile.visible = Math.sin(encounter.time * 55) > -0.3;
    }
    if (knocked > 0.9) this.drawStars(crocodile, r);
  }
}
