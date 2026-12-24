import {
  BufferAttribute,
  BufferGeometry,
  Group,
  LineSegments,
  MathUtils,
  Mesh,
  PlaneGeometry,
  Points,
  ShaderMaterial,
  Vector3,
  Vector4,
  type Camera,
  type WebGLRenderer,
} from 'three';
import type { ScooterAudio } from '../audio';
import type { Racer } from '../versus/racer';
import { SledSound } from './feel-audio';

// The feeling of speed on the sled run, all in one place: the camera (field of view, height, shake), the
// powder the runners throw up, the speed lines at the edges, snowflakes streaking past, and the runners'
// and the wind's sounds. Everything follows the sled's speed, so behind the slower dog team it is calmer.

/** Speed (m/s) treated as "flat out": about 72 km/h at the bottom of the hill. */
const TOP = 20;
/** Speed lines start at about 45 km/h. */
const LINES_FROM = 12.5;
const BASE_CHASE = new Vector3(0, 2.2, -5.3);
const FAST_CHASE = new Vector3(0, 1.8, -4.8);
const BASE_AIM = new Vector3(0, 1.05, 4.6);
const FAST_AIM = new Vector3(0, 0.9, 5.2);
/** Degrees of extra field of view at top speed (70° → 85°). */
const FOV_EXTRA = 15;

const scratch = new Vector3();
const scratch2 = new Vector3();
const push = new Vector3();
const viewport = new Vector4();

/** What the race's sled physics exposes beyond a kart's (read loosely, other modules add to it). */
type SledLike = { braking?: boolean; drift?: { active?: boolean; dir?: number } };

/** One racer's feel state. */
type Feel = {
  racer: Racer;
  sound: SledSound | null;
  previous: Vector3;
  velocity: Vector3;
  primed: boolean;
  speed: number;
  wasAirborne: boolean;
  wasStunned: boolean;
  /** 0–1, decays; the camera shakes with its square. */
  trauma: number;
  /** Seconds since the last powder "pff", so a long turn does not repeat it every frame. */
  pffCooldown: number;
  hardTurn: boolean;
  emitDebt: number;
  /** For the overlays, set each frame: 0–1. */
  lines: number;
  streaks: number;
  noise: number;
};

// ---------------------------------------------------------------------------------------------------------
// Powder: a pool of soft round snow puffs in the world, shared by both racers.

const SPRAY_MAX = 1400;

class Powder {
  readonly points: Points<BufferGeometry, ShaderMaterial>;
  private readonly position = new Float32Array(SPRAY_MAX * 3);
  private readonly look = new Float32Array(SPRAY_MAX * 2);
  private readonly velocity = new Float32Array(SPRAY_MAX * 3);
  private readonly life = new Float32Array(SPRAY_MAX);
  private readonly span = new Float32Array(SPRAY_MAX);
  private readonly size = new Float32Array(SPRAY_MAX);
  private next = 0;
  private live = 0;

  constructor() {
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(this.position, 3));
    geometry.setAttribute('look', new BufferAttribute(this.look, 2));
    const material = new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { viewHeight: { value: 600 } },
      vertexShader: `
        attribute vec2 look;
        uniform float viewHeight;
        varying float alpha;
        void main() {
          vec4 view = modelViewMatrix * vec4(position, 1.);
          gl_Position = projectionMatrix * view;
          float depth = max(.05, -view.z);
          gl_PointSize = min(look.x * projectionMatrix[1][1] * .5 * viewHeight / depth, viewHeight * .07);
          alpha = look.y * smoothstep(1.2, 3.5, depth) * smoothstep(90., 30., depth);
        }`,
      fragmentShader: `
        varying float alpha;
        void main() {
          float r = length(gl_PointCoord - .5);
          float a = smoothstep(.5, .05, r) * alpha;
          if (a < .01) discard;
          gl_FragColor = vec4(.86, .91, 1., a);
        }`,
    });
    this.points = new Points(geometry, material);
    this.points.frustumCulled = false;
    this.points.renderOrder = 4;
    this.points.onBeforeRender = (renderer: WebGLRenderer) => {
      renderer.getCurrentViewport(viewport);
      material.uniforms.viewHeight.value = viewport.w;
      material.uniformsNeedUpdate = true;
    };
  }

  emit(at: Vector3, velocity: Vector3, size: number, life: number) {
    const i = this.next;
    this.next = (this.next + 1) % SPRAY_MAX;
    this.position.set([at.x, at.y, at.z], i * 3);
    this.velocity.set([velocity.x, velocity.y, velocity.z], i * 3);
    this.life[i] = life;
    this.span[i] = life;
    this.size[i] = size;
    this.live = Math.min(SPRAY_MAX, this.live + 1);
  }

  update(dt: number) {
    if (!this.live) return;
    let alive = 0;
    for (let i = 0; i < SPRAY_MAX; i++) {
      if (this.life[i] <= 0) {
        this.look[i * 2] = 0;
        continue;
      }
      alive++;
      this.life[i] -= dt;
      const t = 1 - Math.max(0, this.life[i]) / this.span[i];
      const drag = Math.exp(-dt * 2.4);
      const j = i * 3;
      this.velocity[j] *= drag;
      this.velocity[j + 1] = this.velocity[j + 1] * drag - 5.5 * dt;
      this.velocity[j + 2] *= drag;
      this.position[j] += this.velocity[j] * dt;
      this.position[j + 1] += this.velocity[j + 1] * dt;
      this.position[j + 2] += this.velocity[j + 2] * dt;
      // A puff grows as it spreads and fades out.
      this.look[i * 2] = this.size[i] * (0.6 + t * 1.4);
      this.look[i * 2 + 1] = 0.75 * (1 - t) * Math.min(1, t * 8);
    }
    this.live = alive;
    const geometry = this.points.geometry;
    geometry.attributes.position.needsUpdate = true;
    geometry.attributes.look.needsUpdate = true;
  }
}

// ---------------------------------------------------------------------------------------------------------
// Snowflakes streaking towards the camera: a box of short lines around each viewer's camera, stretched
// along the sled's motion. One object serves both views; it reads the camera it is drawn for.

const STREAKS = 260;
const STREAK_BOX = new Vector3(22, 12, 22);

function streakMaterial() {
  return new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      origin: { value: new Vector3() },
      extent: { value: STREAK_BOX.clone() },
      flow: { value: new Vector3() },
      fall: { value: 0 },
      strength: { value: 0 },
    },
    vertexShader: `
      attribute float tip;
      uniform vec3 origin;
      uniform vec3 extent;
      uniform vec3 flow;
      uniform float fall;
      uniform float strength;
      varying float alpha;
      void main() {
        vec3 p = position;
        p.y -= fall;
        vec3 corner = origin - extent * .5;
        p = corner + mod(p - corner, extent);
        // The tail of each streak trails ahead of the flake, where it came from as the sled rushes on.
        p += flow * tip;
        vec4 view = modelViewMatrix * vec4(p, 1.);
        gl_Position = projectionMatrix * view;
        float depth = -view.z;
        alpha = strength * smoothstep(.6, 2.5, depth) * smoothstep(11., 4., depth) * (1. - tip * .8);
      }`,
    fragmentShader: `
      varying float alpha;
      void main() {
        if (alpha < .01) discard;
        gl_FragColor = vec4(.9, .94, 1., alpha);
      }`,
  });
}

// ---------------------------------------------------------------------------------------------------------
// Speed lines: a full-viewport quad drawn last, white streaks rushing out at the edges.

function speedLineMaterial() {
  return new ShaderMaterial({
    transparent: true,
    depthTest: false,
    depthWrite: false,
    uniforms: {
      area: { value: new Vector4(0, 0, 1, 1) },
      time: { value: 0 },
      strength: { value: 0 },
    },
    vertexShader: `
      void main() { gl_Position = vec4(position.xy, 0., 1.); }`,
    fragmentShader: `
      uniform vec4 area;
      uniform float time;
      uniform float strength;
      float hash(float n) { return fract(sin(n * 127.1) * 43758.5453); }
      void main() {
        vec2 uv = (gl_FragCoord.xy - area.xy) / area.zw * 2. - 1.;
        uv.y += .12;
        float r = length(uv * vec2(1., .9));
        float angle = atan(uv.y, uv.x * area.z / area.w);
        float spokes = 150.;
        float cell = floor((angle / 6.2832 + .5) * spokes);
        float within = fract((angle / 6.2832 + .5) * spokes);
        float seed = hash(cell);
        if (seed < .7) discard;
        // Each spoke carries a dash that rushes outwards.
        float run = fract(r * (.6 + seed) - time * (1.4 + seed * 1.8) + seed * 7.);
        float dash = smoothstep(0., .1, run) * smoothstep(.7, .35, run);
        float thin = smoothstep(.5, .1, abs(within - .5)) ;
        float edge = smoothstep(.78 - strength * .1, 1.25, r);
        float a = dash * thin * edge * strength * .4 * (seed - .6) * 2.5;
        if (a < .01) discard;
        gl_FragColor = vec4(1., 1., 1., a);
      }`,
  });
}

function speedLines() {
  const mesh = new Mesh(new PlaneGeometry(2, 2), speedLineMaterial());
  mesh.frustumCulled = false;
  mesh.renderOrder = 999;
  return mesh;
}

/**
 * The sled run's sense of speed for every racer: per-viewer camera and overlays, powder from everybody's
 * runners, and each player's own sled sounds. The race makes one when the racers ride sleds and calls
 * `update` once a frame before drawing (dt 0 while paused).
 */
export class SledFeel {
  readonly group = new Group();
  private readonly powder = new Powder();
  private readonly streaks: LineSegments<BufferGeometry, ShaderMaterial>;
  private readonly lines = speedLines();
  private readonly feels: Feel[];
  private readonly byCamera = new Map<Camera, Feel>();
  private clock = 0;

  constructor(racers: readonly Racer[], viewers: readonly Racer[], audios: readonly ScooterAudio[]) {
    this.feels = racers.map((racer) => ({
      racer,
      sound: viewers.includes(racer) && audios[racer.index] ? new SledSound(audios[racer.index]) : null,
      previous: new Vector3(),
      velocity: new Vector3(),
      primed: false,
      speed: 0,
      wasAirborne: false,
      wasStunned: false,
      trauma: 0,
      pffCooldown: 0,
      hardTurn: false,
      emitDebt: 0,
      lines: 0,
      streaks: 0,
      noise: Math.random() * 100,
    }));
    for (const feel of this.feels) if (viewers.includes(feel.racer)) this.byCamera.set(feel.racer.camera, feel);

    // The streaks: two vertices per flake, the second (tip 1) stretched along the flow.
    const position = new Float32Array(STREAKS * 6);
    const tip = new Float32Array(STREAKS * 2);
    for (let i = 0; i < STREAKS; i++) {
      const x = Math.random() * STREAK_BOX.x,
        y = Math.random() * STREAK_BOX.y,
        z = Math.random() * STREAK_BOX.z;
      position.set([x, y, z, x, y, z], i * 6);
      tip[i * 2 + 1] = 1;
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(position, 3));
    geometry.setAttribute('tip', new BufferAttribute(tip, 1));
    this.streaks = new LineSegments(geometry, streakMaterial());
    this.streaks.frustumCulled = false;
    this.streaks.renderOrder = 6;
    this.streaks.onBeforeRender = (_renderer, _scene, camera) => {
      const feel = this.byCamera.get(camera);
      const uniforms = this.streaks.material.uniforms;
      uniforms.strength.value = feel?.streaks ?? 0;
      if (feel) {
        uniforms.origin.value.copy(camera.position);
        // Stretched by about 0.045 s of the sled's motion, as a long exposure would.
        uniforms.flow.value.copy(feel.velocity).multiplyScalar(0.045);
      }
      uniforms.fall.value = this.clock * 1.2;
      this.streaks.material.uniformsNeedUpdate = true;
    };
    this.lines.onBeforeRender = (renderer, _scene, camera) => {
      const feel = this.byCamera.get(camera);
      const uniforms = this.lines.material.uniforms;
      renderer.getCurrentViewport(uniforms.area.value);
      uniforms.strength.value = feel?.lines ?? 0;
      uniforms.time.value = this.clock;
      this.lines.material.uniformsNeedUpdate = true;
    };
    this.group.add(this.powder.points, this.streaks, this.lines);
  }

  /** Once a frame before the race moves the rigs and cameras (it reads where they went last frame); `driving` false while paused or over. */
  update(dt: number, driving: boolean) {
    this.clock += dt;
    for (const feel of this.feels) this.updateRacer(feel, dt, driving);
    this.powder.update(dt);
  }

  private updateRacer(feel: Feel, dt: number, driving: boolean) {
    const { racer } = feel;
    const kart = racer.kart;
    const sled = kart as typeof kart & SledLike;
    const group = racer.rig.group;
    // The sled's real motion in the world, from where its rig went (works the same behind the dogs and in the air).
    if (dt > 0) {
      const moved = scratch.copy(group.position).sub(feel.previous);
      if (!feel.primed || moved.length() > 8) feel.velocity.set(0, 0, 0);
      else feel.velocity.lerp(moved.divideScalar(dt), 1 - Math.exp(-dt * 12));
      feel.previous.copy(group.position);
      feel.primed = true;
    }
    const speed = kart.speed;
    const fast = MathUtils.smoothstep(speed / TOP, 0.15, 1);
    const grounded = !kart.airborne && kart.height < 0.3;
    const drifting = (!!sled.drift?.active && grounded) || (grounded && Math.abs(kart.slide) > 1.4 && speed > 6);
    const braking = !!sled.braking && !drifting && speed > 2;
    const turning = grounded && Math.abs(kart.steer) > 0.6 && speed > 7;
    const scrape = Math.max(braking ? 1 : 0, drifting ? 0.9 : 0, turning ? Math.abs(kart.steer) * 0.7 : 0);

    // Events seen by comparing with the last frame.
    const landed = feel.wasAirborne && !kart.airborne;
    const crashed = (feel.speed - speed > Math.max(3, feel.speed * 0.3)) || (kart.stunned > 0 && !feel.wasStunned);
    feel.wasAirborne = kart.airborne;
    feel.wasStunned = kart.stunned > 0;
    feel.speed = speed;
    feel.pffCooldown = Math.max(0, feel.pffCooldown - dt);
    if (dt > 0) {
      if (landed) {
        const impact = MathUtils.clamp(-kart.lift / 8, 0.25, 1);
        feel.trauma = Math.min(1, feel.trauma + 0.3 + impact * 0.4);
        this.burst(racer, 26 + impact * 30, speed);
        feel.sound?.thump(impact);
      }
      if (crashed) feel.trauma = Math.min(1, feel.trauma + 0.75);
      if ((turning || drifting) && !feel.hardTurn && feel.pffCooldown === 0) {
        feel.sound?.pff(Math.abs(kart.steer) * fast);
        feel.pffCooldown = 0.7;
      }
      feel.hardTurn = turning || drifting;
      // A floor of shake: the snow's bumps at speed, more while drifting or braking hard.
      const rumble = grounded ? fast * 0.3 + (drifting ? 0.25 : 0) + (braking ? 0.15 * fast : 0) : 0;
      feel.trauma = Math.max(rumble * (kart.onIce ? 0.4 : 1), feel.trauma - dt * 1.4);
      this.spray(feel, dt, grounded, turning, braking, drifting, fast);
    }

    // Camera: wider, lower and closer to the snow the faster the sled goes; shaken by trauma².
    if (this.byCamera.has(racer.camera)) {
      const k = 1 - Math.exp(-dt * 3);
      racer.fovExtra += (FOV_EXTRA * fast - racer.fovExtra) * k;
      racer.chase.lerp(scratch.copy(BASE_CHASE).lerp(FAST_CHASE, fast), k);
      racer.aim.lerp(scratch.copy(BASE_AIM).lerp(FAST_AIM, fast), k);
      feel.noise += dt;
      const shake = feel.trauma * feel.trauma;
      const n = feel.noise;
      racer.kick.set(
        shake * 0.045 * (Math.sin(n * 37) * 0.6 + Math.sin(n * 23.3 + 1.3) * 0.4),
        shake * 0.03 * (Math.sin(n * 29.1 + 2.1) * 0.6 + Math.sin(n * 17.7) * 0.4),
        shake * 0.05 * (Math.sin(n * 19.3 + 0.7) * 0.6 + Math.sin(n * 31.9 + 2.9) * 0.4),
      );
      if (dt === 0) racer.kick.set(0, 0, 0);
      feel.lines = MathUtils.lerp(feel.lines, MathUtils.smoothstep(speed, LINES_FROM, TOP + 2) * (kart.finished ? 0 : 1), 1 - Math.exp(-dt * 5));
      feel.streaks = MathUtils.lerp(feel.streaks, MathUtils.smoothstep(speed, 6, TOP) * 0.55, 1 - Math.exp(-dt * 5));
    }
    feel.sound?.update(dt, driving && dt > 0, { speed: speed / TOP, grounded, onIce: kart.onIce, scrape });
  }

  /** Powder from the runners: a trail behind at speed, and spray thrown out when turning, braking or drifting. */
  private spray(feel: Feel, dt: number, grounded: boolean, turning: boolean, braking: boolean, drifting: boolean, fast: number) {
    const { racer } = feel;
    const kart = racer.kart;
    if (!grounded || kart.speed < 1.5) {
      feel.emitDebt = 0;
      return;
    }
    const ice = kart.onIce;
    const hard = (turning ? Math.abs(kart.steer) : 0) + (braking ? 1 : 0) + (drifting ? 1.2 : 0);
    const rate = (ice ? 0.35 : 1) * (12 + 60 * fast + hard * (40 + 90 * fast));
    feel.emitDebt += rate * dt;
    const group = racer.rig.group;
    const half = racer.kart.vehicle.halfWidth - 0.05;
    const length = racer.sled?.length ?? 1.2;
    // Outward from the turn: the side the sled leans away from (+x when steering positive).
    const sled = kart as typeof kart & SledLike;
    const outward = (sled.drift?.active ? sled.drift.dir : 0) || Math.sign(kart.steer) || (Math.random() < 0.5 ? -1 : 1);
    const right = scratch2.set(1, 0, 0).applyQuaternion(group.quaternion);
    while (feel.emitDebt >= 1) {
      feel.emitDebt -= 1;
      const side = hard > 0.3 && Math.random() < 0.75 ? outward : Math.random() < 0.5 ? -1 : 1;
      const at = group.localToWorld(scratch.set(side * half, 0.06, -length * (0.25 + Math.random() * 0.25)));
      const velocity = push.copy(feel.velocity).multiplyScalar(hard > 0.3 ? 0.35 : 0.15);
      velocity.y += 0.6 + Math.random() * (0.8 + hard * 1.4) * (0.4 + fast);
      velocity.addScaledVector(right, side * (0.4 + Math.random() * (0.5 + hard * 2.2) * (0.3 + fast)));
      velocity.x += (Math.random() - 0.5) * 0.6;
      velocity.z += (Math.random() - 0.5) * 0.6;
      const size = (ice ? 0.08 : 0.16) + Math.random() * (0.14 + hard * 0.12) * (0.5 + fast);
      this.powder.emit(at, velocity, size, 0.45 + Math.random() * (0.5 + hard * 0.3));
    }
  }

  /** A ring of powder where a sled lands. */
  private burst(racer: Racer, count: number, speed: number) {
    const group = racer.rig.group;
    const forward = new Vector3(0, 0, 1).applyQuaternion(group.quaternion);
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const out = 1.2 + Math.random() * 2.6;
      const at = scratch.copy(group.position).add(scratch2.set(Math.cos(angle) * 0.5, 0.08, Math.sin(angle) * 0.6));
      const velocity = push.set(Math.cos(angle) * out, 1.2 + Math.random() * 2.4, Math.sin(angle) * out).addScaledVector(forward, speed * 0.3);
      this.powder.emit(at, velocity, 0.2 + Math.random() * 0.3, 0.6 + Math.random() * 0.6);
    }
  }

  /** The race is paused or over: quiet sounds, still camera. */
  silence() {
    for (const feel of this.feels) {
      feel.sound?.silence();
      feel.racer.kick.set(0, 0, 0);
    }
  }

  dispose() {
    for (const feel of this.feels) feel.sound?.stop();
    this.group.removeFromParent();
    this.powder.points.geometry.dispose();
    this.powder.points.material.dispose();
    this.streaks.geometry.dispose();
    this.streaks.material.dispose();
    this.lines.geometry.dispose();
    this.lines.material.dispose();
  }
}
