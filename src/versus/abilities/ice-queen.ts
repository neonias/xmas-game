import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Color,
  DynamicDrawUsage,
  MathUtils,
  Mesh,
  MeshStandardMaterial,
  type Object3D,
  Points,
  PointsMaterial,
  RepeatWrapping,
  SRGBColorSpace,
  Vector3,
} from 'three';
import type { Driver } from '../../driver';
import type { Entity, RaceWorld } from '../entities';
import type { Racer } from '../racer';
import type { AbilityDef } from './ability';
import { elzaFor } from './elza-model';

/** Seconds as Elza, from the first swirl to turning back. */
const DURATION = 7;
/** The model is swapped in the thick of each swirl. */
const SWAP_IN = 0.35;
const SWIRL = 0.75;
/** The turning-back swirl starts this long before the end. */
const SWAP_BACK = DURATION - SWAP_IN;
const MUSIC_FADE = 0.6;
/** Ice is cast between these times. */
const ICE_START = 0.45;
const ICE_END = SWAP_BACK;
/** Top speed on her own ice (dog-tow pulls at 1.35). */
const ICE_BOOST = 1.3;
/** How far in front of the vehicle's nose the sparks hit the road. */
const AHEAD = 0.55;
/** Seconds an ice section lasts, and when it starts to fade. */
const ICE_LIFE = 1.35;
const ICE_FADE = 0.85;
const ICE_HALF_WIDTH = 0.72;
const LINES = ['Ľadová kráľovná je tu! ❄️', 'Sestry, nesmejte sa! ❄️', 'Nech to zamrzne! ❄️'];

// ---------------------------------------------------------------- Textures

let flakeTexture: CanvasTexture | undefined;
/** A glowing six-armed snowflake for the particles. */
function flake() {
  if (flakeTexture) return flakeTexture;
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const glow = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  glow.addColorStop(0, 'rgba(255,255,255,1)');
  glow.addColorStop(0.18, 'rgba(255,255,255,0.75)');
  glow.addColorStop(0.45, 'rgba(255,255,255,0.12)');
  glow.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, size, size);
  ctx.strokeStyle = 'rgba(255,255,255,0.95)';
  ctx.lineCap = 'round';
  ctx.translate(32, 32);
  for (let arm = 0; arm < 6; arm++) {
    ctx.rotate(Math.PI / 3);
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(0, -27);
    ctx.stroke();
    ctx.lineWidth = 2;
    for (const [at, span] of [
      [-12, 7],
      [-20, 5],
    ]) {
      ctx.beginPath();
      ctx.moveTo(-span, at - span);
      ctx.lineTo(0, at);
      ctx.lineTo(span, at - span);
      ctx.stroke();
    }
  }
  flakeTexture = new CanvasTexture(canvas);
  flakeTexture.colorSpace = SRGBColorSpace;
  return flakeTexture;
}

let iceTexture: CanvasTexture | undefined;
/** Pale blue ice with cracks and frost; soft along the sides. It repeats along the road. */
function ice() {
  if (iceTexture) return iceTexture;
  const width = 128,
    height = 256;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#cfeeff';
  ctx.fillRect(0, 0, width, height);
  let seed = 7;
  const random = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  for (let i = 0; i < 70; i++) {
    ctx.fillStyle = `rgba(${random() < 0.5 ? '255,255,255' : '150,205,240'},${0.15 + random() * 0.3})`;
    ctx.beginPath();
    ctx.ellipse(random() * width, random() * height, 4 + random() * 14, 3 + random() * 10, random() * 3, 0, Math.PI * 2);
    ctx.fill();
  }
  // Cracks: jagged lines, some white, some deeper blue; drawn wrapped so the texture tiles.
  for (let i = 0; i < 16; i++) {
    ctx.strokeStyle = random() < 0.6 ? 'rgba(255,255,255,0.9)' : 'rgba(90,160,215,0.7)';
    ctx.lineWidth = 0.8 + random() * 1.4;
    let x = random() * width,
      y = random() * height;
    ctx.beginPath();
    ctx.moveTo(x, y);
    for (let step = 0; step < 6; step++) {
      x += (random() - 0.5) * 40;
      y += (random() - 0.5) * 40;
      ctx.lineTo(x, y);
    }
    for (const dy of [-height, height]) {
      ctx.save();
      ctx.translate(0, dy);
      ctx.stroke();
      ctx.restore();
    }
    ctx.stroke();
  }
  for (let i = 0; i < 40; i++) {
    ctx.fillStyle = 'rgba(255,255,255,0.95)';
    ctx.fillRect(random() * width, random() * height, 1.5, 1.5);
  }
  // Soft, frosty sides: the alpha comes from this texture's alpha channel.
  const image = ctx.getImageData(0, 0, width, height);
  for (let x = 0; x < width; x++) {
    const edge = Math.min(x, width - 1 - x) / (width * 0.22);
    const alpha = MathUtils.smoothstep(Math.min(1, edge), 0, 1);
    for (let y = 0; y < height; y++) image.data[(y * width + x) * 4 + 3] = Math.round(255 * alpha);
  }
  ctx.putImageData(image, 0, 0);
  iceTexture = new CanvasTexture(canvas);
  iceTexture.colorSpace = SRGBColorSpace;
  iceTexture.wrapS = iceTexture.wrapT = RepeatWrapping;
  return iceTexture;
}

// ---------------------------------------------------------------- Particles

const up = new Vector3(0, 1, 0);

type Particle = { position: Vector3; velocity: Vector3; color: Color; age: number; life: number; gravity: number; spin: number };

/** Glowing snowflakes and sparks: additive points that fade by darkening. */
class Sparkles {
  readonly points: Points;
  private readonly particles: Particle[] = [];
  private readonly positions: Float32Array;
  private readonly colors: Float32Array;
  private next = 0;

  constructor(count: number, size: number) {
    this.positions = new Float32Array(count * 3);
    this.colors = new Float32Array(count * 3);
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(this.positions, 3).setUsage(DynamicDrawUsage));
    geometry.setAttribute('color', new BufferAttribute(this.colors, 3).setUsage(DynamicDrawUsage));
    this.points = new Points(
      geometry,
      new PointsMaterial({
        size,
        map: flake(),
        vertexColors: true,
        transparent: true,
        depthWrite: false,
        blending: AdditiveBlending,
        toneMapped: false,
      }),
    );
    this.points.frustumCulled = false;
    this.points.renderOrder = 3;
    for (let i = 0; i < count; i++) {
      this.particles.push({
        position: new Vector3(),
        velocity: new Vector3(),
        color: new Color(),
        age: 1,
        life: 0,
        gravity: 0,
        spin: 0,
      });
    }
  }

  emit(position: Vector3, velocity: Vector3, color: number, life: number, gravity = 0, spin = 0) {
    const p = this.particles[this.next];
    this.next = (this.next + 1) % this.particles.length;
    p.position.copy(position);
    p.velocity.copy(velocity);
    p.color.setHex(color);
    p.age = 0;
    p.life = life;
    p.gravity = gravity;
    p.spin = spin;
  }

  /** Moves and fades them; `spin` turns a particle's velocity around the vertical (the swirl). */
  update(dt: number) {
    let alive = false;
    for (const [i, p] of this.particles.entries()) {
      p.age += dt;
      const t = p.life > 0 ? p.age / p.life : 1;
      if (t >= 1) {
        this.colors.fill(0, i * 3, i * 3 + 3);
        continue;
      }
      alive = true;
      if (p.spin) p.velocity.applyAxisAngle(up, p.spin * dt);
      p.velocity.y -= p.gravity * dt;
      p.position.addScaledVector(p.velocity, dt);
      // Pops in, twinkles, fades out.
      const fade = MathUtils.smoothstep(t, 0, 0.12) * (1 - MathUtils.smoothstep(t, 0.55, 1));
      const twinkle = 0.75 + 0.25 * Math.sin(p.age * 40 + i);
      p.position.toArray(this.positions, i * 3);
      this.colors[i * 3] = p.color.r * fade * twinkle;
      this.colors[i * 3 + 1] = p.color.g * fade * twinkle;
      this.colors[i * 3 + 2] = p.color.b * fade * twinkle;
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

const iceColors = [0xffffff, 0xd8f3ff, 0x9fdcff, 0x7cc8ff];
const pick = <T>(list: readonly T[]) => list[Math.floor(Math.random() * list.length)];

/** A burst of snowflakes spiralling up around the rider, in the rig's own space so it rides along. */
function swirl(sparkles: Sparkles, height: number) {
  for (let i = 0; i < 150; i++) {
    const angle = Math.random() * Math.PI * 2;
    const radius = 0.45 + Math.random() * 0.55;
    const y = Math.random() * height * 0.9;
    const position = new Vector3(Math.cos(angle) * radius, y, Math.sin(angle) * radius);
    // Tangential (around the rider) plus a little outward and upward.
    const tangent = new Vector3(-Math.sin(angle), 0, Math.cos(angle)).multiplyScalar(2.2 + Math.random() * 1.6);
    const velocity = tangent
      .addScaledVector(position.clone().setY(0).normalize(), 0.25 + Math.random() * 0.5)
      .setY(0.5 + Math.random() * 1.4);
    sparkles.emit(position, velocity, pick(iceColors), 0.55 + Math.random() * 0.5, 0, 4 + Math.random() * 3);
  }
}

// ---------------------------------------------------------------- The ice

type Section = { center: Vector3; side: Vector3; along: number; born: number; gap: boolean };

/**
 * The frozen strip on the road: one ribbon through sections laid where the sparks hit, each fading a
 * moment later. It is only a look; Elza's speed comes from the ability. It lives as a race entity so
 * the tail can fade after she has turned back.
 */
class IceTrail implements Entity {
  readonly mesh: Mesh;
  private readonly sections: Section[] = [];
  private readonly positions: Float32Array;
  private readonly uvs: Float32Array;
  private readonly colors: Float32Array;
  private readonly indices: Uint16Array;
  private clock = 0;
  private along = 0;
  private last: Vector3 | null = null;
  /** No new ice: the ability is over. */
  stopped = false;

  constructor(private readonly max = 140) {
    this.positions = new Float32Array(max * 2 * 3);
    this.uvs = new Float32Array(max * 2 * 2);
    this.colors = new Float32Array(max * 2 * 4);
    this.indices = new Uint16Array((max - 1) * 6);
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(this.positions, 3).setUsage(DynamicDrawUsage));
    geometry.setAttribute('uv', new BufferAttribute(this.uvs, 2).setUsage(DynamicDrawUsage));
    geometry.setAttribute('color', new BufferAttribute(this.colors, 4).setUsage(DynamicDrawUsage));
    const normals = new Float32Array(max * 2 * 3);
    for (let i = 0; i < max * 2; i++) normals[i * 3 + 1] = 1;
    geometry.setAttribute('normal', new BufferAttribute(normals, 3));
    geometry.setIndex(new BufferAttribute(this.indices, 1).setUsage(DynamicDrawUsage));
    this.mesh = new Mesh(
      geometry,
      new MeshStandardMaterial({
        map: ice(),
        vertexColors: true,
        transparent: true,
        depthWrite: false,
        roughness: 0.12,
        metalness: 0.15,
        emissive: 0x9ad6ff,
        emissiveIntensity: 0.32,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      }),
    );
    this.mesh.frustumCulled = false;
    this.mesh.receiveShadow = true;
    this.mesh.renderOrder = 1;
  }

  /** Freezes the road at `center` (world space) across `side` (unit, world space). */
  add(center: Vector3, side: Vector3) {
    const gap = !this.last || this.last.distanceTo(center) > 3;
    if (this.last && !gap) this.along += this.last.distanceTo(center);
    this.last = center.clone();
    this.sections.push({ center: center.clone(), side: side.clone(), along: this.along, born: this.clock, gap });
    if (this.sections.length > this.max) this.sections.shift();
  }

  /** The next sections do not join the last one (after a jump or a teleport). */
  lift() {
    this.last = null;
  }

  get lastPoint() {
    return this.last;
  }

  update(dt: number) {
    this.clock += dt;
    while (this.sections.length && this.clock - this.sections[0].born > ICE_LIFE) this.sections.shift();
    let quads = 0;
    for (const [i, section] of this.sections.entries()) {
      const age = this.clock - section.born;
      // Ice spreads out from the middle as it freezes, then thaws away.
      const spread = 0.35 + 0.65 * MathUtils.smoothstep(age, 0, 0.16);
      const alpha = MathUtils.smoothstep(age, 0, 0.1) * (1 - MathUtils.smoothstep(age, ICE_FADE, ICE_LIFE)) * 0.92;
      for (const [k, sign] of [-1, 1].entries()) {
        const v = i * 2 + k;
        const point = section.center.clone().addScaledVector(section.side, sign * ICE_HALF_WIDTH * spread);
        point.toArray(this.positions, v * 3);
        this.uvs[v * 2] = k;
        this.uvs[v * 2 + 1] = section.along / 2.4;
        this.colors.set([1, 1, 1, alpha], v * 4);
      }
      if (i > 0 && !section.gap) {
        const a = (i - 1) * 2;
        // Wound to face up, whichever way the road runs.
        const across = section.side;
        const ahead = section.center.clone().sub(this.sections[i - 1].center);
        const upward = across.x * ahead.z - across.z * ahead.x < 0;
        this.indices.set(upward ? [a, a + 1, a + 2, a + 1, a + 3, a + 2] : [a, a + 2, a + 1, a + 1, a + 2, a + 3], quads * 6);
        quads++;
      }
    }
    const geometry = this.mesh.geometry;
    for (const name of ['position', 'uv', 'color'] as const) geometry.attributes[name].needsUpdate = true;
    geometry.index!.needsUpdate = true;
    geometry.setDrawRange(0, quads * 6);
    return !this.stopped || this.sections.length > 0;
  }

  dispose() {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    (this.mesh.material as MeshStandardMaterial).dispose();
  }
}

/** Sparks and swirls live on as an entity too, so they can finish after the ability. */
class SparkleEntity implements Entity {
  stopped = false;
  constructor(readonly sparkles: Sparkles, parent: Object3D) {
    parent.add(sparkles.points);
  }
  update(dt: number) {
    return this.sparkles.update(dt) || !this.stopped;
  }
  dispose() {
    this.sparkles.dispose();
  }
}

// ---------------------------------------------------------------- The ability

/** Where the right hand casts from: out to the side of the handlebar, palm down towards the road ahead. */
const castHand = new Vector3(-0.58, 1.02, 0.52);
const castFingers = new Vector3(-0.1, -0.7, 0.7).normalize();
const restHand = new Vector3(-0.22, 1.0, 0.25);

function transform(owner: Racer, world: RaceWorld) {
  const rig = owner.rig;
  const kart = owner.kart;
  const mato = rig.driver;
  const elza: Driver | null = elzaFor(rig, world.cartoon);
  let time = 0;
  let asElza = false;
  let backSwirl = false;
  let musicOff = false;
  let over = false;
  const wasIcy = kart.icy;
  // Her own ice: winter's icy patches do not make her slide meanwhile.
  kart.icy = false;
  const height = 1.9;

  // The swirls ride with the rider; the sparks and the glitter on the ice stay in the world.
  const swirls = new SparkleEntity(new Sparkles(320, 0.16), rig.group);
  const stream = new SparkleEntity(new Sparkles(320, 0.12), rig.group);
  const glow = new SparkleEntity(new Sparkles(40, 0.32), rig.group);
  const glitter = new SparkleEntity(new Sparkles(300, 0.1), world.effects);
  const trail = new IceTrail();
  world.effects.add(trail.mesh);
  for (const entity of [swirls, stream, glow, glitter, trail]) world.spawn(entity);
  swirl(swirls.sparkles, height);
  world.sound('elza', owner);
  world.say(owner, pick(LINES), 2.4);
  let emitCarry = 0;

  const cast = () => {
    if (!asElza) return 0;
    return MathUtils.smoothstep(time, ICE_START - 0.1, ICE_START + 0.2) * (1 - MathUtils.smoothstep(time, ICE_END - 0.3, ICE_END));
  };

  const restore = rig.afterPose;
  rig.afterPose = (dt) => {
    restore?.(dt);
    const amount = cast();
    if (amount <= 0) return;
    const driver = rig.driver;
    driver.updateMatrixWorld(true);
    const target = restHand.clone().lerp(castHand, amount);
    // The hand waves a little as she conjures.
    target.x += Math.sin(world.clock * 7) * 0.03 * amount;
    target.y += Math.sin(world.clock * 5.3) * 0.025 * amount;
    driver.reach('right', target, castFingers);
  };

  const swap = (driver: Driver) => {
    rig.setDriver(driver);
    world.screen(owner, 'flash', 0.25);
  };

  const finish = () => {
    if (over) return;
    over = true;
    if (rig.driver !== mato) rig.setDriver(mato);
    rig.afterPose = restore;
    kart.icy = wasIcy;
    if (!musicOff) world.sound('elza-end', owner);
    musicOff = true;
    for (const entity of [swirls, stream, glow, glitter, trail]) entity.stopped = true;
  };

  /** Sparks from her hand to the road just ahead, and the road freezing where they land. */
  const freeze = (dt: number) => {
    const amount = cast();
    const grounded = !kart.airborne && kart.height < 0.05;
    if (amount <= 0.3 || !grounded) {
      trail.lift();
      return;
    }
    const nose = rig.bounds.max.z + AHEAD;
    const hand = rig.driverToGroup(rig.driver.handPosition('right'));
    const hit = new Vector3(-0.15, 0.06, nose);
    const flight = 0.2;
    glow.sparkles.emit(hand, new Vector3(), Math.random() < 0.5 ? 0xffffff : 0xbfe8ff, 0.12);
    emitCarry += dt * 170 * amount;
    while (emitCarry >= 1) {
      emitCarry -= 1;
      const from = hand.clone().add(new Vector3((Math.random() - 0.5) * 0.06, (Math.random() - 0.5) * 0.06, 0));
      const to = hit.clone().add(new Vector3((Math.random() - 0.5) * 1.1, 0, (Math.random() - 0.5) * 0.6));
      const velocity = to.sub(from).divideScalar(flight);
      stream.sparkles.emit(from, velocity, pick(iceColors), flight * (0.85 + Math.random() * 0.3));
    }

    // The ice front, on the road where the sparks land.
    const front = kart.at + kart.sign * nose;
    const lane = kart.clampLane(front, kart.lane);
    const point = kart.route.coord(front, lane, 0.045);
    const last = trail.lastPoint;
    if (!last || last.distanceTo(point.position) > 0.45) {
      const side = point.side.clone().normalize();
      trail.add(point.position, side);
      // Glitter left on the fresh ice.
      for (let i = 0; i < 5; i++) {
        const spot = point.position.clone().addScaledVector(side, (Math.random() - 0.5) * 1.3);
        spot.y += 0.04;
        const velocity = new Vector3((Math.random() - 0.5) * 0.6, 0.4 + Math.random() * 0.9, (Math.random() - 0.5) * 0.6);
        glitter.sparkles.emit(spot, velocity, pick(iceColors), 0.5 + Math.random() * 0.5, 2.2);
      }
    }
    // Always on her ice: faster, steering as usual. Short pieces, so it ends with the ice.
    kart.addBoost(ICE_BOOST, 0.12);
  };

  return {
    get remaining() {
      return 1 - MathUtils.clamp(time / DURATION, 0, 1);
    },
    update(dt: number) {
      if (over) return false;
      time += dt;
      if (!asElza && time >= SWAP_IN && time < SWAP_BACK) {
        asElza = true;
        if (elza) swap(elza);
      }
      if (time >= DURATION - MUSIC_FADE && !musicOff) {
        musicOff = true;
        world.sound('elza-end', owner);
      }
      if (time >= SWAP_BACK && !backSwirl) {
        backSwirl = true;
        swirl(swirls.sparkles, height);
      }
      if (asElza && time >= DURATION) {
        asElza = false;
        swap(mato);
      }
      freeze(dt);
      if (time >= DURATION + SWIRL) {
        finish();
        return false;
      }
      return true;
    },
    cancel() {
      asElza = false;
      finish();
    },
  };
}

/** Mato turns into Elza for seven seconds: ice sparks from her hand freeze the road ahead and she speeds over it. */
export const iceQueen: AbilityDef = {
  id: 'ice-queen',
  name: 'Elza',
  icon: 'ab-elza',
  description: 'Na 7 sekúnd sa zmení na Elzu, pred sebou vyčaruje ľad a kĺže sa po ňom rýchlejšie.',
  cooldown: 14,
  start: transform,
};
