import { Group, MathUtils, Mesh, SphereGeometry, Vector3, type BufferGeometry } from 'three';
import { setToon } from '../../cartoon-art';
import type { Danger, Entity, RaceWorld } from '../entities';
import type { Racer } from '../racer';
import { flowerModel, seedMesh, vineGeometry, vineMaterial, vineTipMaterial, type FlowerModel } from './flower-art';

/** Seconds the sprout warns before the flower opens. */
const WARN = 0.65;
const BLOOM = 0.35;
/** The flower catches from this moment after landing. */
const ARMED = WARN + 0.15;
/** Seconds it waits for someone before it wilts. */
const LIFE = 8;
const HOLD = 2.5;
const REACH = 0.35;
const WILT = 0.9;
/** How far ahead of the rival the seed lands: metres plus seconds of their speed. */
const LEAD = 9;
const LEAD_TIME = 1.1;
/** How far behind Luky a seed thrown backwards lands. */
const BACK = 13;

const tipGeometry = new SphereGeometry(0.075, 10, 8);

export type FlowerSeedOptions = {
  owner: Racer;
  world: RaceWorld;
  /** The rival to plant it before; without one it is thrown backwards. */
  target: Racer | null;
};

type Vine = { mesh: Mesh; tip: Mesh; geometry: BufferGeometry | null };

/**
 * Luky's seed: flies (guided) to a spot ahead of the rival, or lands behind Luky as a trap, sprouts with a
 * short warning and grows into a flower that blocks half of the road. Whoever drives into that half gets
 * wrapped in its vines and held still for a moment; the other half stays free, so it can be dodged.
 * The flower knows its gardener: it never catches Luky.
 */
export class FlowerSeed implements Entity {
  private readonly seed = seedMesh();
  private seedAt: number;
  private seedLane: number;
  private seedHeight: number;
  private readonly startHeight: number;
  private travelled = 0;
  private readonly dir: number;
  private readonly backAt: number;
  private readonly backLane: number;

  private flower: FlowerModel | null = null;
  private at = 0;
  private lane = 0;
  private halfZone = 1;
  /** Seconds since it landed. */
  private age = 0;
  private victim: Racer | null = null;
  private holdTime = 0;
  private wiltTime: number | null = null;
  private bloomed = false;
  private readonly vines: Vine[] = [];
  private readonly vineGroup = new Group();

  constructor(private readonly options: FlowerSeedOptions) {
    const { owner, world, target } = options;
    const kart = owner.kart;
    this.dir = target ? kart.sign : -kart.sign;
    this.seedAt = kart.at + this.dir * 0.6;
    this.seedLane = kart.lane;
    this.seedHeight = this.startHeight = kart.height + 1.5;
    this.backAt = this.clampAt(kart.at - kart.sign * BACK);
    this.backLane = this.halfCentre(this.backAt, kart.lane);
    world.effects.add(this.seed.group);
    if (world.cartoon) setToon(this.seed.group, true);
    this.placeSeed();
  }

  private get world() {
    return this.options.world;
  }

  private clampAt(at: number) {
    const { track } = this.world;
    const sign = Math.sign(track.finish - track.start);
    // Not past the finish line, and on the route.
    if ((at - track.finish) * sign > -8) at = track.finish - sign * 8;
    return MathUtils.clamp(at, 4, track.route.length - 4);
  }

  /** The middle of the half of the road that `lane` is on. */
  private halfCentre(at: number, lane: number) {
    const side = Math.sign(lane) || (Math.random() < 0.5 ? -1 : 1);
    return (side * this.world.track.route.halfWidth(at)) / 2;
  }

  private aim() {
    const target = this.options.target;
    if (!target) return { at: this.backAt, lane: this.backLane, speed: 0 };
    const kart = target.kart;
    const at = this.clampAt(kart.at + kart.sign * (LEAD + Math.max(0, kart.speed) * LEAD_TIME));
    return { at, lane: this.halfCentre(at, kart.lane), speed: Math.max(0, kart.speed) };
  }

  private placeSeed() {
    const point = this.world.track.route.coord(this.seedAt, this.seedLane, this.seedHeight);
    this.seed.group.position.copy(point.position);
  }

  danger(racer: Racer): Danger | null {
    if (!this.flower || this.wiltTime !== null || this.victim || racer === this.options.owner) return null;
    return { at: this.at, lane: this.lane, halfAlong: 1.3, halfAcross: this.halfZone };
  }

  update(dt: number) {
    if (!this.flower) return this.fly(dt);
    return this.grow(dt);
  }

  private fly(dt: number) {
    const aim = this.aim();
    const remaining = Math.max(0, (aim.at - this.seedAt) * this.dir);
    const speed = aim.speed + MathUtils.clamp(remaining * 3, 22, 80);
    const step = speed * dt;
    if (remaining <= step) {
      this.land(aim.at, aim.lane);
      return true;
    }
    this.seedAt += this.dir * step;
    this.travelled += step;
    this.seedLane = MathUtils.damp(this.seedLane, aim.lane, 5, dt);
    const total = this.travelled + remaining - step;
    const p = MathUtils.clamp(this.travelled / Math.max(total, 0.01), 0, 1);
    const arc = MathUtils.clamp(total * 0.12, 1.5, 7);
    this.seedHeight = this.startHeight * (1 - p) + arc * 4 * p * (1 - p);
    this.placeSeed();
    this.seed.spin.rotation.x += dt * 9;
    this.seed.spin.rotation.z += dt * 5;
    return true;
  }

  private land(at: number, lane: number) {
    const world = this.world;
    this.seed.group.removeFromParent();
    this.at = at;
    this.halfZone = world.track.route.halfWidth(at) / 2;
    this.lane = Math.sign(lane) * this.halfZone || lane;
    const flower = flowerModel(this.halfZone);
    this.flower = flower;
    const point = world.track.route.coord(at, this.lane, 0);
    flower.root.position.copy(point.position);
    flower.root.rotation.y = point.yaw + (this.options.owner.kart.sign < 0 ? Math.PI : 0);
    world.effects.add(flower.root, this.vineGroup);
    for (let i = 0; i < flower.vineBases.length; i++) {
      const mesh = new Mesh(undefined, vineMaterial);
      mesh.castShadow = true;
      const tip = new Mesh(tipGeometry, vineTipMaterial);
      this.vineGroup.add(mesh, tip);
      this.vines.push({ mesh, tip, geometry: null });
    }
    if (world.cartoon) setToon(flower.root, true);
    if (world.cartoon) setToon(this.vineGroup, true);
    for (const clod of flower.clods) clod.mesh.visible = true;
    world.sound('splat');
  }

  private grow(dt: number) {
    const flower = this.flower!;
    const world = this.world;
    this.age += dt;
    const age = this.age;
    const clock = world.clock;

    // Earth and flying clods.
    flower.mound.scale.setScalar(MathUtils.smoothstep(age, 0, 0.15) * (this.wiltTime === null ? 1 : 1 - this.wiltProgress));
    for (const clod of flower.clods) {
      if (!clod.mesh.visible) continue;
      clod.velocity.y -= 14 * dt;
      clod.mesh.position.addScaledVector(clod.velocity, dt);
      if (clod.mesh.position.y < 0.03) {
        clod.mesh.position.y = 0.03;
        clod.velocity.set(0, 0, 0);
      }
      if (age > 1.6) clod.mesh.visible = false;
    }

    // The sprout and its bud: the warning.
    const sprouting = age < WARN + 0.08;
    flower.sprout.visible = sprouting;
    if (sprouting) {
      const s = MathUtils.smoothstep(age, 0, 0.3);
      flower.sprout.scale.set(s, s * (0.6 + 0.4 * MathUtils.smoothstep(age, 0.2, WARN)), s);
      flower.sprout.rotation.z = Math.sin(age * 22) * 0.12;
      flower.bud.scale.setScalar(1 + MathUtils.smoothstep(age, 0.3, WARN) * 0.8 + Math.sin(age * 30) * 0.05);
    }

    // The flower itself.
    const bloom = MathUtils.clamp((age - WARN) / BLOOM, 0, 1);
    const pop = bloom <= 0 ? 0 : 1 + 2.2 * Math.pow(bloom - 1, 3) + 1.2 * Math.pow(bloom - 1, 2);
    if (bloom > 0 && !this.bloomed) {
      this.bloomed = true;
      world.sound('teleport');
    }
    const wilt = this.wiltProgress;
    flower.plant.visible = bloom > 0;
    flower.plant.scale.setScalar(Math.max(0.001, pop * (1 - wilt * 0.85)));
    flower.plant.rotation.z = wilt * 0.5;
    flower.plant.position.y = -wilt * 0.4;
    const open = MathUtils.smoothstep(bloom, 0.2, 1);
    const breathe = Math.sin(clock * 3) * 0.06;
    for (const [i, petal] of flower.petals.entries()) {
      petal.rotation.z = MathUtils.lerp(1.3, 0.12 + breathe + Math.sin(clock * 4 + i) * 0.03, open) - wilt * 1.1;
    }
    for (const petal of flower.innerPetals) petal.rotation.z = MathUtils.lerp(1.4, 0.45 - breathe, open) - wilt * 0.9;
    // The mouth chomps a little while waiting, and shuts on a catch.
    const chomp = this.victim ? 0.75 + Math.sin(clock * 9) * 0.08 : 1 + Math.max(0, Math.sin(clock * 5)) * 0.25;
    flower.teeth.scale.set(chomp, 1, chomp);

    // The head watches the road, or turns to its catch.
    let yaw = Math.sin(clock * 1.3) * 0.2;
    if (this.victim) {
      const local = flower.root.worldToLocal(this.victim.rig.group.getWorldPosition(new Vector3()));
      yaw = Math.atan2(-local.x, -local.z);
    }
    flower.head.rotation.y = MathUtils.damp(flower.head.rotation.y, yaw, 6, dt);
    flower.head.rotation.x = -1.05 + Math.sin(clock * 2.1) * 0.06 + wilt * 0.9;

    // The warning patch over its half of the road.
    const patch = flower.patch.material as { opacity: number };
    patch.opacity =
      (age < ARMED ? 0.22 + Math.abs(Math.sin(age * 11)) * 0.35 : this.victim ? 0.14 : 0.24) * (1 - wilt) *
      MathUtils.smoothstep(age, 0, 0.1);

    if (this.wiltTime === null) {
      if (this.victim) this.holding(dt);
      else if (age >= ARMED) this.watch(dt);
      if (this.wiltTime === null && !this.victim && age > WARN + LIFE) this.wiltTime = 0;
    } else {
      this.wiltTime += dt;
    }
    this.updateVines(open);
    return this.wiltTime === null || this.wiltTime < WILT;
  }

  private get wiltProgress() {
    return this.wiltTime === null ? 0 : MathUtils.smoothstep(this.wiltTime, 0, WILT);
  }

  /** Catches the first rival who drives into its half of the road. */
  private watch(dt: number) {
    const { owner, world } = this.options;
    for (const racer of world.racers) {
      if (racer === owner || racer.kart.finished) continue;
      const kart = racer.kart;
      if (kart.height > 1.1) continue;
      if (Math.abs(kart.at - this.at) > 1.3 + kart.speed * dt) continue;
      if (Math.abs(kart.lane - this.lane) > this.halfZone + racer.halfWidth * 0.5 - 0.05) continue;
      if (!kart.hold(HOLD)) {
        // Mega nitro: it bursts right through.
        world.sound('shatter', racer);
        this.wiltTime = 0;
        return;
      }
      this.victim = racer;
      this.holdTime = 0;
      racer.hitsTaken++;
      owner.hitsGiven++;
      racer.rig.shake = 0.6;
      world.screen(racer, 'hit', 0.4);
      world.sound('hit', racer);
      world.sayAt(this.flower!.head, 'Ham!', 1.2, 0.9);
      return;
    }
  }

  private holding(dt: number) {
    const victim = this.victim!;
    this.holdTime += dt;
    if (this.holdTime > 0.4 && Math.floor(this.holdTime * 2.5) !== Math.floor((this.holdTime - dt) * 2.5)) {
      victim.rig.shake = Math.max(victim.rig.shake, 0.25);
    }
    if (victim.kart.held <= 0 || this.holdTime > HOLD + 0.5) this.wiltTime = 0;
  }

  /** Vines sway by the flower, reach out to a catch and coil round it, and draw back as it wilts. */
  private updateVines(open: number) {
    const flower = this.flower!;
    const root = flower.root;
    root.updateMatrixWorld(true);
    const clock = this.world.clock;
    const victim = this.victim;
    const wilt = this.wiltProgress;
    let reach: number;
    let coil: ((i: number, base: Vector3) => Vector3[]) | null = null;
    if (victim && this.wiltTime === null) {
      reach = MathUtils.smoothstep(this.holdTime, 0, REACH);
      coil = (i, base) => this.coilPoints(victim, i, base);
    } else if (victim) {
      reach = 1 - MathUtils.smoothstep(this.wiltTime ?? 0, 0, WILT * 0.6);
      coil = (i, base) => this.coilPoints(victim, i, base);
    } else {
      reach = open * (1 - wilt);
    }
    for (const [i, vine] of this.vines.entries()) {
      const localBase = flower.vineBases[i];
      const side = Math.sign(localBase.x) || 1;
      const base = root.localToWorld(localBase.clone());
      let points: Vector3[];
      if (coil) points = coil(i, base);
      else {
        const sway = Math.sin(clock * 2.3 + i * 1.7) * 0.35;
        const lift = Math.sin(clock * 3.1 + i) * 0.2;
        points = [
          localBase.clone(),
          localBase.clone().add(new Vector3(side * 0.25, 0.7, -0.3)),
          localBase.clone().add(new Vector3(side * 0.5 + sway, 1.25 + lift, -0.85)),
          localBase.clone().add(new Vector3(side * 0.7 + sway * 1.6, 1.0 + lift * 1.5, -1.45)),
          localBase.clone().add(new Vector3(side * 0.6 + sway * 2.2, 1.25 + lift, -1.9)),
        ].map((point) => root.localToWorld(point));
      }
      const parent = this.vineGroup.parent;
      if (parent) {
        parent.updateMatrixWorld(true);
        for (const point of points) parent.worldToLocal(point);
      }
      vine.geometry?.dispose();
      const visible = reach > 0.03 && flower.plant.visible;
      vine.mesh.visible = vine.tip.visible = visible;
      if (!visible) {
        vine.geometry = null;
        continue;
      }
      const built = vineGeometry(points, reach, 0.11 * Math.max(0.3, flower.plant.scale.x));
      vine.geometry = built.geometry;
      vine.mesh.geometry = built.geometry;
      vine.tip.position.copy(built.tip);
    }
  }

  /** From the flower's foot up over and round the caught racer: two vines round the vehicle, two round the rider. */
  private coilPoints(victim: Racer, i: number, base: Vector3) {
    const rig = victim.rig;
    rig.group.updateMatrixWorld(true);
    const bounds = rig.bounds;
    const seat = rig.vehicle.seat;
    const onRider = i % 2 === 1;
    const cx = onRider ? seat.x : (bounds.min.x + bounds.max.x) / 2;
    const cz = onRider ? seat.z : (bounds.min.z + bounds.max.z) / 2;
    const rx = onRider ? 0.34 : Math.min(1.1, victim.halfWidth + 0.12);
    const rz = onRider ? 0.34 : MathUtils.clamp((bounds.max.z - bounds.min.z) / 2 + 0.08, 0.5, 1.5);
    const y0 = onRider ? seat.y + (i === 1 ? 0.3 : 0.6) : i === 0 ? 0.35 : 0.65;
    const squeeze = 1 - Math.sin(this.world.clock * 7 + i) * 0.04;
    const localBase = rig.group.worldToLocal(base.clone());
    const start = Math.atan2(localBase.z - cz, localBase.x - cx);
    const turn = i < 2 ? 1 : -1;
    const points = [base.clone()];
    const mid = localBase.clone().lerp(new Vector3(cx, 0, cz), 0.5);
    mid.y = y0 + 1.1;
    points.push(rig.group.localToWorld(mid));
    const steps = 9;
    for (let k = 0; k <= steps; k++) {
      const a = start + turn * (k / steps) * Math.PI * 2.3;
      const y = y0 + 0.25 - (k / steps) * 0.35;
      points.push(rig.group.localToWorld(new Vector3(cx + Math.cos(a) * rx * squeeze, y, cz + Math.sin(a) * rz * squeeze)));
    }
    return points;
  }

  dispose() {
    this.seed.group.removeFromParent();
    this.flower?.root.removeFromParent();
    this.vineGroup.removeFromParent();
    for (const vine of this.vines) vine.geometry?.dispose();
  }
}
