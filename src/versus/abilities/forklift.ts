import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Color,
  CylinderGeometry,
  DoubleSide,
  DynamicDrawUsage,
  Group,
  MathUtils,
  Mesh,
  MeshBasicMaterial,
  NormalBlending,
  Points,
  PointsMaterial,
  RepeatWrapping,
  SRGBColorSpace,
  Vector3,
} from 'three';
import { setToon } from '../../cartoon-art';
import { buildForklift } from '../../forklift';
import type { VehicleRig } from '../../vehicles';
import type { Entity, RaceWorld } from '../entities';
import type { Racer } from '../racer';
import type { RiderRig } from '../rider';
import type { AbilityDef } from './ability';

/** Seconds on the forklift, as long as Mato is Elza. */
const DURATION = 7;
/** The vehicle is swapped in the thick of each puff of smoke. */
const SWAP_IN = 0.35;
/** The turning-back puff starts this long before the end. */
const SWAP_BACK = DURATION - SWAP_IN;
/**
 * A nitro that lasts the whole ride: top speed is (top + nitro) × this, about 36 m/s against an ordinary
 * nitro's 32.5 for 2.4 s (Elza's ice is 32.5 and Janko's dogs 33.75). It cannot be stacked with her own
 * nitro, which already burns meanwhile.
 */
const FORKLIFT_BOOST = 1.1;
const LINES = ['Pozor, vysokozdvižný vozík! 🏗️', 'Uhnite, idú palety! 🏗️', 'Zdenka nakladá! 🏗️'];

// ---------------------------------------------------------------- The forklift for each racer

const forklifts = new WeakMap<RiderRig, VehicleRig>();

/**
 * Builds the forklift for one racer before the race, so the swap is instant: shadows and the theme's
 * look, like the race's own vehicles. Its rig says 'tractor' (there is no forklift vehicle to pick), so
 * the racer keeps its own vehicle id, name and slick; only the model, the ride and the engine change.
 */
export function prepareForklift(rig: RiderRig, cartoon: boolean) {
  if (forklifts.has(rig)) return;
  const forklift = buildForklift();
  forklift.root.traverse((node) => {
    if (node instanceof Mesh) {
      node.castShadow = true;
      node.receiveShadow = true;
    }
  });
  if (forklift.carrier) forklift.carrier.visible = false;
  if (cartoon) setToon(forklift.root, true);
  forklifts.set(rig, forklift);
}

// ---------------------------------------------------------------- Textures

let puffTexture: CanvasTexture | undefined;
/** A soft, lumpy ball of smoke. */
function puff() {
  if (puffTexture) return puffTexture;
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  for (const [x, y, r] of [
    [32, 32, 26],
    [22, 27, 15],
    [42, 26, 14],
    [26, 41, 14],
    [41, 40, 15],
  ]) {
    const glow = ctx.createRadialGradient(x, y, 0, x, y, r);
    glow.addColorStop(0, 'rgba(255,255,255,0.75)');
    glow.addColorStop(0.6, 'rgba(255,255,255,0.35)');
    glow.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, size, size);
  }
  puffTexture = new CanvasTexture(canvas);
  puffTexture.colorSpace = SRGBColorSpace;
  return puffTexture;
}

let sparkTexture: CanvasTexture | undefined;
/** A hot little dot with a glow. */
function spark() {
  if (sparkTexture) return sparkTexture;
  const size = 32;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const glow = ctx.createRadialGradient(16, 16, 0, 16, 16, 16);
  glow.addColorStop(0, 'rgba(255,255,255,1)');
  glow.addColorStop(0.25, 'rgba(255,255,255,0.8)');
  glow.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, size, size);
  sparkTexture = new CanvasTexture(canvas);
  sparkTexture.colorSpace = SRGBColorSpace;
  return sparkTexture;
}

let stripeTexture: CanvasTexture | undefined;
/** Yellow and black hazard stripes, as on a forklift's mast; it repeats round the ring. */
function stripes() {
  if (stripeTexture) return stripeTexture;
  const width = 128,
    height = 32;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#ffc61a';
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = '#1b1b1b';
  for (let x = -height; x < width + height; x += 32) {
    ctx.beginPath();
    ctx.moveTo(x, height);
    ctx.lineTo(x + 16, height);
    ctx.lineTo(x + 16 + height, 0);
    ctx.lineTo(x + height, 0);
    ctx.fill();
  }
  stripeTexture = new CanvasTexture(canvas);
  stripeTexture.colorSpace = SRGBColorSpace;
  stripeTexture.wrapS = RepeatWrapping;
  stripeTexture.repeat.x = 6;
  return stripeTexture;
}

// ---------------------------------------------------------------- Particles

type Particle = { position: Vector3; velocity: Vector3; color: Color; age: number; life: number; gravity: number; drag: number };

/** Points that move, slow down, fall and fade; `additive` ones glow (sparks), the others are smoke. */
class Particles {
  readonly points: Points;
  private readonly particles: Particle[] = [];
  private readonly positions: Float32Array;
  private readonly colors: Float32Array;
  private next = 0;

  constructor(
    count: number,
    size: number,
    private readonly additive: boolean,
  ) {
    this.positions = new Float32Array(count * 3);
    this.colors = new Float32Array(count * 4);
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(this.positions, 3).setUsage(DynamicDrawUsage));
    geometry.setAttribute('color', new BufferAttribute(this.colors, 4).setUsage(DynamicDrawUsage));
    this.points = new Points(
      geometry,
      new PointsMaterial({
        size,
        map: additive ? spark() : puff(),
        vertexColors: true,
        transparent: true,
        depthWrite: false,
        blending: additive ? AdditiveBlending : NormalBlending,
        toneMapped: !additive,
      }),
    );
    this.points.frustumCulled = false;
    this.points.renderOrder = 3;
    for (let i = 0; i < count; i++) {
      this.particles.push({ position: new Vector3(), velocity: new Vector3(), color: new Color(), age: 1, life: 0, gravity: 0, drag: 0 });
    }
  }

  emit(position: Vector3, velocity: Vector3, color: number, life: number, gravity = 0, drag = 0) {
    const p = this.particles[this.next];
    this.next = (this.next + 1) % this.particles.length;
    p.position.copy(position);
    p.velocity.copy(velocity);
    p.color.setHex(color);
    p.age = 0;
    p.life = life;
    p.gravity = gravity;
    p.drag = drag;
  }

  update(dt: number) {
    let alive = false;
    for (const [i, p] of this.particles.entries()) {
      p.age += dt;
      const t = p.life > 0 ? p.age / p.life : 1;
      if (t >= 1) {
        this.colors.fill(0, i * 4, i * 4 + 4);
        continue;
      }
      alive = true;
      p.velocity.multiplyScalar(Math.exp(-p.drag * dt));
      p.velocity.y -= p.gravity * dt;
      p.position.addScaledVector(p.velocity, dt);
      p.position.toArray(this.positions, i * 3);
      const fade = MathUtils.smoothstep(t, 0, 0.1) * (1 - MathUtils.smoothstep(t, 0.45, 1));
      // Sparks fade by darkening (they add light), smoke by turning clear.
      const shade = this.additive ? fade : 1;
      this.colors[i * 4] = p.color.r * shade;
      this.colors[i * 4 + 1] = p.color.g * shade;
      this.colors[i * 4 + 2] = p.color.b * shade;
      this.colors[i * 4 + 3] = this.additive ? 1 : fade * 0.85;
    }
    const geometry = this.points.geometry;
    geometry.attributes.position.needsUpdate = true;
    geometry.attributes.color.needsUpdate = true;
    return alive;
  }

  dispose() {
    this.points.removeFromParent();
    this.points.geometry.dispose();
    (this.points.material as PointsMaterial).dispose();
  }
}

const smokeColors = [0xd9d6cf, 0xc4c0b8, 0xb0aca4, 0xe8e4da];
const sparkColors = [0xffd23a, 0xffb21a, 0xff8a14, 0xfff3b0];
const pick = <T>(list: readonly T[]) => list[Math.floor(Math.random() * list.length)];

/**
 * One transformation: a puff of workshop smoke round the vehicle, a spray of welding sparks and a ring of
 * hazard stripes sweeping out. It rides along in the rig's space and clears up by itself.
 */
class Burst implements Entity {
  private readonly group = new Group();
  private readonly smoke = new Particles(90, 0.9, false);
  private readonly sparks = new Particles(140, 0.11, true);
  private readonly rings: Mesh[] = [];
  private age = 0;

  constructor(parent: Group) {
    this.group.add(this.smoke.points, this.sparks.points);
    parent.add(this.group);
    for (const [i, y] of [0.35, 1.05].entries()) {
      const ring = new Mesh(
        new CylinderGeometry(1, 1, 0.26, 40, 1, true),
        new MeshBasicMaterial({ map: stripes(), transparent: true, side: DoubleSide, depthWrite: false, toneMapped: false }),
      );
      ring.position.y = y;
      ring.userData.spin = i ? -1 : 1;
      ring.renderOrder = 2;
      this.rings.push(ring);
      this.group.add(ring);
    }
    for (let i = 0; i < 90; i++) {
      const angle = Math.random() * Math.PI * 2;
      const radius = 0.3 + Math.random() * 0.7;
      const position = new Vector3(Math.cos(angle) * radius, 0.15 + Math.random() * 1.5, Math.sin(angle) * radius * 1.4);
      // Billows out and up; drifts back as the vehicle drives on.
      const velocity = position.clone().setY(0).normalize().multiplyScalar(1.4 + Math.random() * 1.6);
      velocity.y = 0.5 + Math.random() * 0.9;
      velocity.z -= 1.2 + Math.random() * 1.5;
      this.smoke.emit(position, velocity, pick(smokeColors), 0.7 + Math.random() * 0.6, -0.3, 2.2);
    }
    for (let i = 0; i < 140; i++) {
      const angle = Math.random() * Math.PI * 2;
      const position = new Vector3(Math.cos(angle) * 0.35, 0.4 + Math.random() * 0.9, Math.sin(angle) * 0.6);
      const velocity = new Vector3(Math.cos(angle), 0, Math.sin(angle)).multiplyScalar(2.5 + Math.random() * 3.5);
      velocity.y = 1.5 + Math.random() * 3.2;
      this.sparks.emit(position, velocity, pick(sparkColors), 0.45 + Math.random() * 0.45, 9, 0.8);
    }
  }

  update(dt: number) {
    this.age += dt;
    const t = MathUtils.clamp(this.age / 0.65, 0, 1);
    for (const ring of this.rings) {
      const radius = 0.5 + 1.6 * (1 - (1 - t) ** 3);
      ring.scale.set(radius, 1 - 0.5 * t, radius * 1.3);
      ring.rotation.y += ring.userData.spin * dt * 5;
      ring.visible = t < 1;
      (ring.material as MeshBasicMaterial).opacity = MathUtils.smoothstep(this.age, 0, 0.06) * (1 - MathUtils.smoothstep(t, 0.5, 1));
    }
    const smoke = this.smoke.update(dt);
    const sparks = this.sparks.update(dt);
    return smoke || sparks || t < 1;
  }

  dispose() {
    this.smoke.dispose();
    this.sparks.dispose();
    for (const ring of this.rings) {
      ring.geometry.dispose();
      (ring.material as MeshBasicMaterial).dispose();
    }
    this.group.removeFromParent();
  }
}

// ---------------------------------------------------------------- The ability

function transform(owner: Racer, world: RaceWorld) {
  const rig = owner.rig;
  const kart = owner.kart;
  const own = rig.vehicle;
  const forklift = forklifts.get(rig) ?? null;
  let time = 0;
  let asForklift = false;
  let backBurst = false;
  let over = false;

  const burst = () => world.spawn(new Burst(rig.group));
  burst();
  world.sound('forklift', owner);
  world.say(owner, pick(LINES), 2.4);

  const swap = (vehicle: VehicleRig) => {
    rig.setVehicle(vehicle);
    rig.shake = Math.max(rig.shake, 0.3);
    world.screen(owner, 'flash', 0.25);
  };

  const finish = () => {
    if (over) return;
    over = true;
    asForklift = false;
    if (rig.vehicle !== own) rig.setVehicle(own);
  };

  return {
    get remaining() {
      return 1 - MathUtils.clamp(time / DURATION, 0, 1);
    },
    update(dt: number) {
      if (over) return false;
      time += dt;
      if (!asForklift && time >= SWAP_IN && time < SWAP_BACK) {
        asForklift = true;
        if (forklift) swap(forklift);
      }
      if (time >= SWAP_BACK && !backBurst) {
        backBurst = true;
        burst();
        world.sound('forklift-end', owner);
      }
      if (time >= DURATION) {
        if (rig.vehicle !== own) swap(own);
        finish();
        return false;
      }
      // A nitro all the way, in short pieces, so it ends with the ride. Steering stays as usual.
      if (asForklift) kart.addBoost(FORKLIFT_BOOST, 0.12, true);
      return true;
    },
    cancel: finish,
  };
}

/** Zdenka's vehicle turns into a forklift for seven seconds that drives as if on a long nitro. */
export const forklift: AbilityDef = {
  id: 'forklift',
  name: 'Vysokozdvižný vozík',
  icon: 'ab-forklift',
  description: 'Na 7 sekúnd sa jej vozidlo zmení na vysokozdvižný vozík, ktorý ide rýchlejšie ako s nitrom.',
  cooldown: 14,
  start: transform,
};
