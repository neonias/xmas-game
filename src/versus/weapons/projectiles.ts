import { MathUtils, type Object3D } from 'three';
import type { Danger, Entity, RaceSound, RaceWorld } from '../entities';
import type { Racer } from '../racer';

function disposeMesh(mesh: Object3D) {
  mesh.removeFromParent();
}

export type ProjectileOptions = {
  owner: Racer;
  world: RaceWorld;
  mesh: Object3D;
  at: number;
  lane: number;
  height: number;
  /** Speed along the track, m/s. */
  speed: number;
  /** Upward speed and gravity, for things thrown in an arc. */
  rise?: number;
  gravity?: number;
  range: number;
  radius: number;
  /** Seconds the target is slowed down. */
  stun: number;
  /** Lane metres per second it turns towards the rival ahead. */
  homing?: number;
  spin?: number;
  /** Turns end over end (about the side axis) instead of spinning flat. */
  tumble?: boolean;
  hitSound?: RaceSound;
  /** Called when it comes down on the road without hitting anyone. */
  onLand?: (at: number, lane: number) => void;
};

/** A snowball, a plate: flies along the road and slows the first rival it touches. */
export class Projectile implements Entity {
  private travelled = 0;
  private rise: number;
  private at: number;
  private lane: number;
  private height: number;
  private readonly sign: number;

  constructor(private readonly options: ProjectileOptions) {
    this.at = options.at;
    this.lane = options.lane;
    this.height = options.height;
    this.rise = options.rise ?? 0;
    this.sign = options.owner.kart.sign;
    options.world.effects.add(options.mesh);
    this.place();
  }

  private place() {
    const { mesh, world } = this.options;
    const point = world.track.route.coord(this.at, this.lane, this.height);
    mesh.position.copy(point.position);
    if (this.options.tumble) mesh.rotation.y = point.yaw + (this.sign < 0 ? Math.PI : 0);
  }

  update(dt: number) {
    const { owner, world, speed, range, radius, gravity, homing, spin, mesh } = this.options;
    const step = speed * dt;
    this.at += this.sign * step;
    this.travelled += step;
    if (gravity) {
      this.rise -= gravity * dt;
      this.height += this.rise * dt;
      if (this.height <= 0.04) {
        this.options.onLand?.(this.at, this.lane);
        return false;
      }
    }
    const progress = (this.at - world.track.start) * this.sign;
    const rivals = world.racers.filter((racer) => racer !== owner);
    if (homing) {
      const target = rivals
        .filter((racer) => racer.kart.progress > progress - 0.5)
        .sort((a, b) => a.kart.progress - b.kart.progress)[0];
      if (target) {
        const turn = homing * dt;
        this.lane += MathUtils.clamp(target.kart.lane - this.lane, -turn, turn);
        this.height = MathUtils.damp(this.height, target.kart.height + 0.85, 3, dt);
      }
    }
    for (const rival of rivals) {
      const kart = rival.kart;
      if (
        Math.abs(kart.at - this.at) < 1.2 + step &&
        Math.abs(kart.lane - this.lane) < rival.halfWidth + radius + 0.3 &&
        Math.abs(kart.height + 0.8 - this.height) < 1.25
      ) {
        if (rival.hit(this.options.stun, owner)) world.sound(this.options.hitSound ?? 'hit', rival);
        return false;
      }
    }
    if (this.travelled > range || this.at < 0 || this.at > world.track.route.length) return false;
    this.place();
    if (spin && this.options.tumble) mesh.rotation.x += spin * dt;
    else if (spin) mesh.rotation.y += spin * dt;
    return true;
  }

  dispose() {
    disposeMesh(this.options.mesh);
  }
}

export type TrapOptions = {
  owner: Racer;
  world: RaceWorld;
  mesh: Object3D;
  at: number;
  lane: number;
  /** Seconds before it disappears. */
  life: number;
  /** Half its width across the road, and half its length along it. */
  halfWidth: number;
  halfLength: number;
  /** What it does to a rival who drives over it; return true if it took effect. */
  trigger(target: Racer): boolean;
  /** Gone after the first rival it catches. */
  once?: boolean;
  /** Called every frame with the remaining life, e.g. to animate. */
  animate?(time: number): void;
};

/** A slick, a heap of dust, broken plates: lies on the road and catches the rival who drives over it. */
export class Trap implements Entity {
  private age = 0;
  private readonly caught = new Set<Racer>();

  constructor(private readonly options: TrapOptions) {
    const { mesh, world, at, lane } = options;
    const point = world.track.route.coord(at, lane, 0.045);
    mesh.position.copy(point.position);
    mesh.rotation.y = point.yaw;
    world.effects.add(mesh);
  }

  update(dt: number) {
    const { owner, world, at, lane, halfWidth, halfLength, life, mesh } = this.options;
    this.age += dt;
    if (this.age >= life) return false;
    const fade = 1 - MathUtils.smoothstep(this.age, life - 0.8, life);
    const grow = MathUtils.smoothstep(this.age, 0, 0.25);
    mesh.scale.setScalar(Math.max(0.001, fade * grow));
    this.options.animate?.(this.age);
    for (const racer of world.racers) {
      if (racer === owner || this.caught.has(racer)) continue;
      const kart = racer.kart;
      if (
        kart.height < 0.25 &&
        Math.abs(kart.at - at) < halfLength + 0.6 &&
        Math.abs(kart.lane - lane) < halfWidth + racer.halfWidth * 0.6
      ) {
        this.caught.add(racer);
        if (this.options.trigger(racer) && this.options.once !== false) return false;
      }
    }
    return true;
  }

  danger(racer: Racer): Danger | null {
    const { owner, at, lane, halfWidth, halfLength } = this.options;
    if (racer === owner || this.caught.has(racer)) return null;
    return { at, lane, halfAlong: halfLength + 0.6, halfAcross: halfWidth };
  }

  dispose() {
    disposeMesh(this.options.mesh);
  }
}
