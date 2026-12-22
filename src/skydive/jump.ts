import {
  BufferAttribute,
  BufferGeometry,
  ConeGeometry,
  CylinderGeometry,
  DoubleSide,
  MeshBasicMaterial,
  RingGeometry,
  Group,
  LineBasicMaterial,
  LineSegments,
  MathUtils,
  Mesh,
  MeshStandardMaterial,
  PerspectiveCamera,
  PlaneGeometry,
  BackSide,
  Quaternion,
  Vector3,
} from 'three';
import { box, drum, helmet, oval, rod } from '../art';
import { unlock } from '../achievements';
import type { DriverId } from '../driver-options';
import { createMima } from './mima-model';
import grannyHurry from '../../assets/audio/parachute-game/granny-butter-kaufland.mp3';
import grannyOldDays from '../../assets/audio/parachute-game/granny-in-my-times-we-walked-on-foot.mp3';
import grannyBump from '../../assets/audio/parachute-game/granny-prednost-zlava.mp3';
import grannyBoy from '../../assets/audio/parachute-game/granny-boy-you-also-went-for-butter.mp3';
import grannyGirl from '../../assets/audio/parachute-game/granny-girl-you-also-went-for-butter.mp3';
import grannyBag from '../../assets/audio/parachute-game/granny-full-bag-of-butter.mp3';
import grannyHay from '../../assets/audio/parachute-game/granny-if-you-went-for-butter-with-me.mp3';
import grannyAbove from '../../assets/audio/parachute-game/grann-whats-above-your-head.mp3';
import voucher from '../../assets/skydive/hurricane-duo-voucher.webp';
import type { World } from '../world';
import type { DeviceId, Devices } from '../versus/devices';
import type { Canopy } from './canopy';
import { BraCanopy } from './bra-canopy';
import { miniBra } from '../hangglide/glider';
import { GooseFlock } from './geese';
import { BroomGrandma } from './grandma';
import { jumperColors, SkydiveHud } from './hud';
import { Jumper } from './jumper';
import { g, JUMPERS, lines, type Speaker } from './lines';
import { JumpPlane } from './plane';
import { EXIT_HEIGHT, HAYSTACK, SkydiveScenery, TARGET_RADIUS } from './scenery';
import type { SkydiveSounds } from './sounds';

type Phase =
  | 'cabin'
  | 'count'
  | 'exit'
  | 'freefall'
  | 'geese'
  | 'deploy'
  | 'handover'
  | 'calm'
  | 'grandma'
  | 'wind'
  | 'collapse'
  | 'tooFast'
  | 'decision'
  | 'cut'
  | 'hay'
  | 'results';

export type JumpOutcome = 'again' | 'exit';

type Line = { key: number; speaker: Speaker; text: string; until: number };
/** Something grandma says, with her recording if there is one. */
type GrannyLine = { text: string; voice?: string; asked: number; wait: number };
type Menu = { title: string; text?: string; items: { label: string; action: () => void }[]; focus: number; className?: string };

/** The middle of the body over the feet, as in `Jumper`. */
const CENTER = 1.0;
const PLANE_SPEED = 45;
const CIRCLE = 300;
const FREEFALL = 30;
const DECISION_TIME = 10;
const HOLD_TIME = 3;
/**
 * The canopy part of the jump, in order: how long each phase takes and how fast it falls compared with
 * the rest. Each phase sets its speed from the altitude left, so the jump always ends on time.
 */
const descent: [phase: Phase, seconds: number, speed: number][] = [
  ['calm', 7, 1],
  ['grandma', 18, 1],
  ['wind', 10.5, 1],
  ['collapse', 6, 1],
  ['tooFast', 5.5, 1.9],
  ['decision', 10, 1.9],
  ['cut', 14, 0.8],
];
/** Where the jump plane circles before the exit. */
const up = new Vector3(0, 1, 0);

function instructor() {
  const g = new Group();
  const suit = 0xe0632f;
  oval(g, suit, 0, 1.15, 0, 0.21, 0.3, 0.14);
  oval(g, 0x2b2b2b, 0, 0.84, 0, 0.18, 0.1, 0.11);
  for (const side of [-1, 1]) {
    rod(g, suit, [side * 0.09, 0.82, 0], [side * 0.1, 0.08, 0.01], 0.07, true);
    oval(g, 0x232323, side * 0.1, 0.05, 0.06, 0.06, 0.05, 0.11);
  }
  drum(g, 0xe9b896, 0, 1.43, 0, 0.05, 0.1);
  const head = new Group();
  head.position.set(0, 1.57, 0.01);
  oval(head, 0xe9b896, 0, 0, 0, 0.1, 0.12, 0.1);
  for (const side of [-1, 1]) oval(head, 0x1d1d1d, side * 0.035, 0.02, 0.09, 0.012, 0.014, 0.01);
  oval(head, 0x6b3b2a, 0, -0.05, 0.085, 0.03, 0.008, 0.01);
  const lid = helmet();
  lid.position.set(0, 0.03, -0.02);
  lid.scale.setScalar(0.85);
  head.add(lid);
  g.add(head);
  const arm = new Group();
  arm.position.set(-0.2, 1.3, 0);
  rod(arm, suit, [0, 0, 0], [0, -0.28, 0.08], 0.055, true);
  rod(arm, suit, [0, -0.28, 0.08], [0, -0.5, 0.1], 0.045, true);
  oval(arm, 0xe9b896, 0, -0.55, 0.1, 0.04, 0.045, 0.04);
  g.add(arm);
  const other = new Group();
  other.position.set(0.2, 1.3, 0);
  rod(other, suit, [0, 0, 0], [0.02, -0.3, 0.05], 0.055, true);
  rod(other, suit, [0.02, -0.3, 0.05], [0.02, -0.55, 0.05], 0.045, true);
  g.add(other);
  // A rig on his back.
  box(g, 0x2f4c6e, 0, 1.15, -0.17, 0.32, 0.42, 0.12);
  g.userData.arm = arm;
  g.userData.head = head;
  g.traverse((part) => {
    if (part instanceof Mesh) part.castShadow = true;
  });
  return g;
}

/** A fat 3D arrow pointing along its +z, seen only by its own player (layer 2 + index). */
export function guideArrow(index: number) {
  const g = new Group();
  const paint = new MeshStandardMaterial({ color: 0xffd34d, emissive: 0xc98a00, emissiveIntensity: 0.6, roughness: 0.4 });
  const edge = new MeshBasicMaterial({ color: 0x3a2a00, side: BackSide });
  for (const [material, grow] of [[paint, 1], [edge, 1.18]] as const) {
    const shaft = new Mesh(new CylinderGeometry(0.11 * grow, 0.11 * grow, 0.9, 12), material);
    shaft.rotation.x = Math.PI / 2;
    shaft.position.z = -0.15;
    const head = new Mesh(new ConeGeometry(0.3 * grow, 0.55, 16), material);
    head.rotation.x = Math.PI / 2;
    head.position.z = 0.55;
    g.add(shaft, head);
  }
  g.traverse((part) => part.layers.set(2 + index));
  g.visible = false;
  return g;
}

/** A big red ring with a cross over the target, seen only from the top view (layer 4). */
function targetBeacon() {
  const g = new Group();
  const red = new MeshBasicMaterial({ color: 0xe0302a, side: DoubleSide, toneMapped: false });
  const ring = new Mesh(new RingGeometry(0.78, 1, 48), red);
  ring.rotation.x = -Math.PI / 2;
  g.add(ring);
  for (const turn of [Math.PI / 4, -Math.PI / 4]) {
    const bar = new Mesh(new PlaneGeometry(1.4, 0.14), red);
    bar.rotation.set(-Math.PI / 2, 0, turn);
    g.add(bar);
  }
  g.position.y = 0.4;
  g.traverse((part) => part.layers.set(4));
  return g;
}

/** Short white streaks that fly with the wind, around one point. */
export class WindStreaks extends LineSegments {
  private readonly offsets: Float32Array;
  constructor() {
    const count = 140;
    const positions = new Float32Array(count * 6);
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(positions, 3));
    super(geometry, new LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.55 }));
    this.offsets = new Float32Array(count * 3);
    for (let i = 0; i < this.offsets.length; i++) this.offsets[i] = (Math.random() - 0.5) * 50;
    this.frustumCulled = false;
    this.visible = false;
  }

  update(dt: number, center: Vector3, wind: Vector3, strength: number) {
    this.visible = strength > 0.05;
    if (!this.visible) return;
    (this.material as LineBasicMaterial).opacity = 0.6 * strength;
    const positions = this.geometry.attributes.position.array as Float32Array;
    const length = wind.clone().multiplyScalar(0.35);
    for (let i = 0; i < this.offsets.length / 3; i++) {
      for (let k = 0; k < 3; k++) {
        this.offsets[i * 3 + k] += wind.getComponent(k) * dt * 3;
        if (this.offsets[i * 3 + k] > 25) this.offsets[i * 3 + k] -= 50;
        if (this.offsets[i * 3 + k] < -25) this.offsets[i * 3 + k] += 50;
      }
      const x = center.x + this.offsets[i * 3],
        y = center.y + this.offsets[i * 3 + 1],
        z = center.z + this.offsets[i * 3 + 2];
      positions.set([x, y, z, x - length.x, y - length.y, z - length.z], i * 6);
    }
    this.geometry.attributes.position.needsUpdate = true;
  }
}

/** A canopy cut loose: it drifts up and away, then is removed. */
type Loose = { canopy: Canopy; velocity: Vector3; age: number };

/**
 * One jump from the plane to the ground. A shared altitude keeps the whole jump at about two minutes;
 * the players steer sideways. The events come one after the other, each with a time limit.
 */
export class SkydiveJump {
  private readonly scenery = new SkydiveScenery();
  private readonly plane = new JumpPlane();
  private readonly instructor = instructor();
  private readonly grandma = new BroomGrandma();
  private readonly hud: SkydiveHud;
  private readonly director = new PerspectiveCamera(70, 1, 0.05, 9000);
  private readonly views = [new PerspectiveCamera(70, 1, 0.1, 9000), new PerspectiveCamera(70, 1, 0.1, 9000)];
  private readonly streaks = [new WindStreaks(), new WindStreaks()];
  private jumpers!: [Jumper, Jumper];
  private phase: Phase = 'cabin';
  /** Time in the current phase, and in the frame before. */
  private pt = 0;
  private lastPt = 0;
  private clock = 0;
  private alt = EXIT_HEIGHT;
  private vy = 0;
  private vyTarget = 0;
  private split = 0;
  private blend = 0;
  private lines: Line[] = [];
  private lineKey = 0;
  private menu: Menu | null = null;
  private menuNode: HTMLElement | null = null;
  private paused = false;
  private disposed = false;
  private finished = false;
  // The plane.
  private planeAngle = Math.PI * 0.95;
  private readonly planeVelocity = new Vector3();
  // State for the events.
  private ready = [false, false];
  private readonly throws = [new Vector3(), new Vector3()];
  private readonly wind = new Vector3();
  private windStrength = 0;
  private windAngle = 0;
  private flocks: GooseFlock[] = [];
  private geeseHits = [0, 0];
  private grandmaHits = [0, 0];
  private victim: 0 | 1 = 0;
  private opened = false;
  private handProgress = 0;
  private grandmaActive = false;
  private grandmaTarget = 0;
  private grandmaCommitted = false;
  private grandmaPassed: boolean[] = [false, false];
  private grandmaHitBy: boolean[] = [false, false];
  /** Grandma stops once in front of one of them, so they surely see her: when she began (-1 not yet, -2 done). */
  private grandmaStopFrom = -1;
  private grandmaSaidAbove = false;
  private readonly grandmaVelocity = new Vector3();
  private caught = false;
  private holds = [0, 0];
  private cutIndex: 0 | 1 | null = null;
  private fallSpeed = 0;
  private rescueAt = -1;
  private rescueFrom = new Vector3();
  private rescueSpot = new Vector3(9, 0, 13);
  private rescueAngle = 0;
  private rescueStep = -1;
  private grandmaLanded = false;
  private landedAt = -1;
  private landDistance: number | null = null;
  private flaring = 0;
  private loose: Loose[] = [];
  private beepAt = 0;
  private readonly exitOffset = new Vector3();
  private readonly directorLook = new Vector3();
  private earned: string[] = [];
  /** Grandma speaks one line at a time: the next waits until she has finished. */
  private grannyQueue: GrannyLine[] = [];
  private grannyBusyUntil = 0;
  /** The 3D arrows to the goal, one per player, and the target marker for the top view. */
  private readonly arrows = [guideArrow(0), guideArrow(1)];
  private readonly beacon = targetBeacon();
  /** The top view, per player: wanted, and how far the camera has got there (0–1). */
  private topView = [false, false];
  private topBlend = [0, 0];
  private topHeight = [80, 80];
  /** Which way is up on each player's screen, flat on the ground: for the HUD arrow. */
  private readonly screenUp = [new Vector3(0, 0, 1), new Vector3(0, 0, 1)];
  private readonly topCamera = new PerspectiveCamera();
  /** Steps per frame: more than one only for testing during development. */
  turbo = 1;

  private constructor(
    private readonly world: World,
    private readonly devices: [DeviceId, DeviceId],
    private readonly root: HTMLElement,
    private readonly sounds: SkydiveSounds,
    private readonly done: (outcome: JumpOutcome) => void,
  ) {
    this.hud = new SkydiveHud(root);
    // For testing in the browser during development.
    if (import.meta.env.DEV) (window as unknown as { skydive: SkydiveJump }).skydive = this;
  }

  static async create(
    world: World,
    devices: [DeviceId, DeviceId],
    root: HTMLElement,
    sounds: SkydiveSounds,
    done: (outcome: JumpOutcome) => void,
  ) {
    const jump = new SkydiveJump(world, devices, root, sounds, done);
    await jump.build();
    return jump;
  }

  private async build() {
    const models = await Promise.all([this.world.createDriver('patrik'), createMima(this.world.currentTheme === 'cartoon')]);
    this.jumpers = [new Jumper(0, models[0], jumperColors[0]), new Jumper(1, models[1], jumperColors[1])];
    const scene = this.scenery.scene;
    scene.add(this.plane, this.grandma, ...this.streaks, ...this.arrows, this.beacon);
    for (const jumper of this.jumpers) scene.add(jumper.root);
    this.plane.add(this.instructor);
    this.instructor.position.copy(this.plane.instructorSpot);
    this.instructor.rotation.y = -Math.PI / 2;
    this.grandma.visible = false;
    // Paťo's canopy always tangles; his spare is Mima's oversized bra, which she hands over.
    this.victim = 0;
    const pato = this.jumpers[0];
    pato.root.remove(pato.reserve);
    pato.reserve = new BraCanopy();
    pato.reserve.position.y = 0.42;
    pato.root.add(pato.reserve);
    const mima = this.jumpers[1];
    mima.pack.clear();
    mima.pack.add(miniBra());
    this.placePlane(0);
    this.seatJumpers();
    for (const jumper of this.jumpers) jumper.update(0);
    const renderer = this.world.renderer;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1));
    const canvas = renderer.domElement;
    renderer.setSize(canvas.clientWidth, canvas.clientHeight, false);
    this.sounds.start();
    this.sounds.load([grannyHurry, grannyOldDays, grannyBump, grannyBoy, grannyGirl, grannyBag, grannyHay, grannyAbove]);
  }

  /**
   * Grandma says a line: her recording plays and the bubble stays for as long as it lasts. Lines asked
   * for while she is still talking wait their turn; one that waited too long is dropped.
   */
  private granny(text: string, voice?: string, { wait = 8, now = false } = {}) {
    if (now) this.grannyBusyUntil = 0;
    const line = { text, voice, asked: this.clock, wait };
    if (now) this.grannyQueue.unshift(line);
    else this.grannyQueue.push(line);
    this.speakGranny();
  }

  private speakGranny() {
    if (this.clock < this.grannyBusyUntil) return;
    this.grannyQueue = this.grannyQueue.filter((line) => this.clock - line.asked < line.wait);
    const line = this.grannyQueue.shift();
    if (!line) return;
    const length = line.voice ? this.sounds.play(line.voice) : 0;
    const seconds = length > 0 ? length + 0.3 : 3.6;
    this.say('grandma', line.text, seconds);
    this.grannyBusyUntil = this.clock + seconds;
  }

  /** Whether grandma has said everything she was asked to. */
  private get grannyDone() {
    return this.grannyQueue.length === 0 && this.clock >= this.grannyBusyUntil;
  }

  // ——— Helpers ———

  private key(i: 0 | 1) {
    return this.devices[i] === 'keyboard' ? 'E' : 'A';
  }

  private other(i: 0 | 1): 0 | 1 {
    return i === 0 ? 1 : 0;
  }

  /** True once, in the frame the phase clock passes `t`. */
  private at(t: number) {
    return this.lastPt < t && this.pt >= t;
  }

  private go(phase: Phase) {
    this.phase = phase;
    this.pt = 0;
    this.lastPt = -1;
    const from = descent.findIndex(([name]) => name === phase);
    if (from >= 0) {
      const rest = descent.slice(from).reduce((sum, [, seconds, speed]) => sum + seconds * speed, 0);
      const base = Math.max(0, this.alt - CENTER - 2) / rest;
      this.landSpeed = base * descent[descent.length - 1][2];
      this.vyTarget = MathUtils.clamp(base * descent[from][2], 1.2, 18);
    }
  }

  /** How fast the last part, to the ground, falls: set by `go`. */
  private landSpeed = 5;

  private say(speaker: Speaker, text: string, seconds = 3.6) {
    this.lines = this.lines.filter((line) => line.speaker !== speaker);
    this.lines.push({ key: this.lineKey++, speaker, text, until: this.clock + seconds });
  }

  private input(i: 0 | 1) {
    const device = this.devices[i];
    const raw = this.devices_.input(device);
    return {
      steer: raw.steer,
      push: raw.throttle ? 1 : raw.brake ? -1 : 0,
      hold: this.devices_.holding(device, 'confirm'),
      press: this.devices_.presses(device).confirm,
    };
  }

  private devices_!: Devices;

  // ——— The plane ———

  private placePlane(dt: number) {
    if (this.phase === 'cabin' || this.phase === 'count') {
      this.planeAngle += (PLANE_SPEED / CIRCLE) * dt;
      const a = this.planeAngle;
      this.plane.position.set(Math.cos(a) * CIRCLE, EXIT_HEIGHT, Math.sin(a) * CIRCLE);
      this.planeVelocity.set(-Math.sin(a), 0, Math.cos(a)).multiplyScalar(PLANE_SPEED);
      this.plane.rotation.set(0, Math.atan2(this.planeVelocity.x, this.planeVelocity.z), 0);
      this.plane.rotateZ(-0.08);
    } else {
      // It flies on and climbs away.
      this.planeVelocity.y = Math.min(6, this.planeVelocity.y + dt * 2);
      this.plane.position.addScaledVector(this.planeVelocity, dt);
      this.plane.visible = this.plane.position.distanceTo(this.jumpers[0].position) < 3500;
    }
    this.plane.spin(dt);
    this.plane.updateMatrixWorld(true);
  }

  private planeYaw() {
    return Math.atan2(this.planeVelocity.x, this.planeVelocity.z);
  }

  /** The jumpers on the bench (cabin) or walking to the door (count). */
  private seatJumpers() {
    const doorSpots = [new Vector3(0.6, 0, -1.45), new Vector3(0.6, 0, -1.95)];
    for (const [i, jumper] of this.jumpers.entries()) {
      let local = this.plane.seats[i].clone();
      if (this.phase === 'count') {
        const walk = MathUtils.smoothstep(this.pt, 0.3 + i * 0.3, 1.9 + i * 0.3);
        local = local.lerp(doorSpots[i], walk);
        jumper.pose = walk > 0.05 ? 'stand' : 'sit';
      } else jumper.pose = 'sit';
      local.y += CENTER;
      jumper.position.copy(this.plane.localToWorld(local));
      jumper.heading = this.planeYaw() + Math.PI / 2;
    }
  }

  // ——— Each frame ———

  frame(dt: number, devices: Devices) {
    if (this.disposed) return;
    this.devices_ = devices;
    if (this.menu) {
      this.navigateMenu(devices);
      this.render();
      return;
    }
    for (const device of this.devices) {
      if (devices.presses(device).pause) {
        this.pause();
        return;
      }
    }
    if (!this.devices.every((device) => devices.connected(device))) {
      this.pause('Pripoj ovládač a stlač na ňom tlačidlo.');
      return;
    }
    dt = Math.min(dt, 0.05);
    // Q on the keyboard or Y on a controller switches the top view on and off.
    for (const i of [0, 1] as const) {
      if (this.guiding(i) && devices.presses(this.devices[i]).ult) this.topView[i] = !this.topView[i];
    }
    for (let k = 0; k < this.turbo && !this.menu; k++) {
      this.clock += dt;
      this.lastPt = this.pt;
      this.pt += dt;
      this.lines = this.lines.filter((line) => line.until > this.clock);
      this.speakGranny();
      this.step(dt);
    }
    this.render();
  }

  private step(dt: number) {
    const [p0, p1] = this.jumpers;
    this.placePlane(dt);
    this.instructorPose(dt);
    const prompts: [string, string] = ['', ''];
    let center = '';
    this.hud.centerRing.hide();
    for (const half of this.hud.halves) half.ring.hide();

    switch (this.phase) {
      case 'cabin': {
        this.seatJumpers();
        this.plane.open(MathUtils.smoothstep(this.pt, 3, 5));
        if (this.at(0.8)) this.say('instructor', lines.cabinHeight, 5.5);
        if (this.pt > 6.5) {
          if (this.at(6.5)) this.say('instructor', lines.cabinReady, 60);
          for (const i of [0, 1] as const) if (this.input(i).press) this.ready[i] = true;
          center = `Obaja stlačte tlačidlo: ${JUMPERS.map((j, i) => `${j.name} (${this.key(i as 0 | 1)}) ${this.ready[i] ? '✔' : '…'}`).join(' · ')}`;
          if (this.ready.every(Boolean)) this.go('count');
        }
        break;
      }
      case 'count': {
        this.seatJumpers();
        this.plane.open(1);
        if (this.at(0.1)) this.say('instructor', lines.cabinCount, 2.6);
        if (this.at(2.6)) this.say('instructor', lines.cabinPush, 2.5);
        if (this.pt > 3.0) this.exitPlane();
        break;
      }
      case 'exit':
      case 'freefall':
      case 'geese':
      case 'deploy':
      case 'handover':
        this.fall(dt, prompts);
        break;
      case 'calm':
      case 'grandma':
      case 'wind':
        this.glide(dt, prompts);
        break;
      case 'collapse':
      case 'tooFast':
      case 'decision':
        center = this.together(dt, prompts);
        break;
      case 'cut':
        this.afterCut(dt, prompts);
        break;
      case 'hay':
        this.hay(dt);
        break;
      case 'results':
        break;
    }

    // The shared altitude, for everyone still falling together.
    this.vy = MathUtils.damp(this.vy, this.vyTarget, 1.2, dt);
    if (!['cabin', 'count', 'results', 'hay'].includes(this.phase) && !(this.phase === 'cut' && this.landedAt >= 0)) {
      this.alt = Math.max(CENTER, this.alt - this.vy * dt);
    }
    // Wind and streaks.
    for (const [i, streak] of this.streaks.entries()) streak.update(dt, this.jumpers[i].position, this.wind, this.windStrength);
    // Loose canopies drift away.
    for (const item of this.loose) {
      item.age += dt;
      item.canopy.position.addScaledVector(item.velocity, dt);
      item.canopy.rotation.z += dt * 0.6;
      item.canopy.update(dt);
    }
    this.loose = this.loose.filter((item) => {
      if (item.age < 8) return true;
      item.canopy.removeFromParent();
      return false;
    });
    for (const flock of this.flocks) flock.update(dt);
    if (this.grandma.visible) this.grandma.update(dt);
    p0.update(dt);
    p1.update(dt);
    for (const jumper of this.jumpers) jumper.updateCamera(dt);
    this.guide(dt);
    this.updateDirector(dt);
    this.updateHud(prompts, center);
    this.sounds.ambience(
      this.phase === 'cabin' || this.phase === 'count' ? 0.15 : Math.min(1, this.vy / FREEFALL) * 0.9 + this.windStrength * 0.3,
      this.phase === 'cabin' || this.phase === 'count' ? 1 : Math.max(0, 1 - this.pt / 4) * (this.phase === 'exit' ? 1 : 0),
    );
  }

  private instructorPose(_dt: number) {
    const arm = this.instructor.userData.arm as Group;
    const push = this.phase === 'count' ? MathUtils.smoothstep(this.pt, 2.4, 2.7) * (1 - MathUtils.smoothstep(this.pt, 3.2, 3.8)) : 0;
    arm.rotation.x = -push * 1.3 - (this.phase === 'cabin' && this.pt > 6.5 ? 0.3 + Math.sin(this.clock * 4) * 0.2 : 0);
    const head = this.instructor.userData.head as Group;
    head.rotation.y = Math.sin(this.clock * 0.8) * 0.25;
  }

  // ——— Leaving the plane ———

  private exitPlane() {
    const outward = new Vector3(1, 0, 0).applyQuaternion(this.plane.quaternion).setY(0).normalize();
    for (const [i, jumper] of this.jumpers.entries()) {
      this.throws[i].copy(this.planeVelocity).addScaledVector(outward, 3.5);
      jumper.velocity.set(0, 0, 0);
      jumper.pose = 'freefall';
      jumper.heading = Math.atan2(outward.x, outward.z);
    }
    this.alt = (this.jumpers[0].position.y + this.jumpers[1].position.y) / 2;
    this.vy = 3;
    this.vyTarget = FREEFALL;
    // The director camera leaves with them from where the cabin shot was.
    this.exitOffset.copy(this.director.position).sub(this.mid());
    this.go('exit');
  }

  /** Where player i is heading: the target, or the partner while the task is to get to them. */
  private goal(i: 0 | 1) {
    const partner = (this.phase === 'handover' && i !== this.victim) || (this.phase === 'collapse' && !this.caught);
    return { partner, at: partner ? this.jumpers[this.other(i)].position.clone() : new Vector3() };
  }

  /** Whether the guide arrow and the top view are on offer for player i now. */
  private guiding(i: 0 | 1) {
    const jumper = this.jumpers[i];
    return !['cabin', 'count', 'exit', 'results', 'hay'].includes(this.phase) && jumper.pose !== 'ride' && jumper.pose !== 'land' && !(this.phase === 'cut' && this.cutIndex === i);
  }

  /** The 3D arrows and the top view, after the jumpers have moved. */
  private guide(dt: number) {
    for (const i of [0, 1] as const) {
      const jumper = this.jumpers[i];
      const arrow = this.arrows[i];
      const on = this.guiding(i);
      if (!on) this.topView[i] = false;
      this.topBlend[i] = MathUtils.damp(this.topBlend[i], this.topView[i] ? 1 : 0, 4, dt);
      arrow.visible = on;
      if (!on) continue;
      const { at } = this.goal(i);
      const flat = at.clone().sub(jumper.position).setY(0);
      const distance = flat.length();
      this.topHeight[i] = MathUtils.damp(this.topHeight[i], MathUtils.clamp(distance * 1.7 + 35, 60, 1200), 2, dt);
      const falling = jumper.pose === 'freefall' || jumper.pose === 'flail';
      const top = this.topBlend[i];
      // Over the head (under the canopy) or over the back (free fall); bigger from the top view.
      arrow.position.copy(jumper.position).add(new Vector3(0, (falling ? 1.5 : 2.4) + Math.sin(this.clock * 3) * 0.08, 0));
      // From above it floats over the canopy, which would hide it.
      arrow.position.y += top * 6;
      arrow.scale.setScalar(MathUtils.lerp(1, this.topHeight[i] / 18, top));
      // Along the ground to the goal, tipped down a little as it gets close.
      const drop = Math.min(0.55, Math.atan2(Math.max(0, jumper.position.y - at.y), Math.max(1, distance)));
      const direction = distance > 0.5 ? flat.normalize() : jumper.forward();
      direction.y = -Math.tan(drop * (1 - top));
      arrow.lookAt(arrow.position.clone().add(direction));
    }
  }

  private mid() {
    return this.jumpers[0].position.clone().add(this.jumpers[1].position).multiplyScalar(0.5);
  }

  // ——— Free fall: geese, the tangled canopy and the handover ———

  private fall(dt: number, prompts: [string, string]) {
    const v = this.victim,
      o = this.other(v);
    if (this.phase === 'exit') {
      this.split = MathUtils.smoothstep(this.pt, 0.9, 3.0);
      this.blend = MathUtils.smoothstep(this.pt, 0.4, 3.0);
      if (this.pt > 3.2) this.go('freefall');
    } else this.split = this.blend = 1;

    if (this.phase === 'freefall') {
      for (const i of [0, 1] as const) prompts[i] = `${this.devices[i] === 'keyboard' ? '← →' : '◀ ▶'} otáčanie · ↑ dopredu · ↓ brzda`;
      if (this.pt > 3.5) this.go('geese');
    }

    if (this.phase === 'geese') {
      for (const t of [0.3, 4.6]) if (this.at(t)) for (const i of [0, 1] as const) this.spawnFlock(i);
      if (this.at(1.4)) this.say(1, lines.geeseSpotted, 2.8);
      if (this.at(3.6)) this.say(0, lines.geeseDodge, 2.8);
      for (const i of [0, 1] as const) prompts[i] = 'Pozor, husi! Uhni im.';
      if (this.pt > 9.5) {
        this.flocks.forEach((flock) => flock.removeFromParent());
        this.flocks = [];
        this.go('deploy');
      }
    }

    if (this.phase === 'deploy') {
      if (!this.opened) {
        for (const i of [0, 1] as const) {
          const jumper = this.jumpers[i];
          if (!jumper.canopy && (this.input(i).press || this.pt > 3.5)) {
            jumper.main.state = i === v ? 'tangled' : 'open';
            jumper.canopy = jumper.main;
            jumper.pose = 'canopy';
            this.sounds.whump();
          }
          prompts[i] = jumper.canopy ? '' : `Otvor padák! Stlač ${this.key(i)}`;
        }
        if (this.jumpers.every((jumper) => jumper.canopy)) {
          this.opened = true;
          this.vyTarget = 10;
          this.pt = 0;
          this.lastPt = -1;
        }
      } else {
        for (const jumper of this.jumpers) if (jumper.canopy) jumper.canopy.inflate = Math.min(1, jumper.canopy.inflate + dt * 1.5);
        if (this.at(0.7)) this.say(o, lines.tangled(v), 3.2);
        if (this.at(3.4)) this.say(v, lines.spare, 3);
        if (this.at(6.0)) this.say(o, lines.idea, 3);
        prompts[v] = 'Padák je zamotaný!';
        prompts[o] = this.pt > 6 ? 'Máš nápad…' : '';
        if (this.pt > 6.6) this.go('handover');
      }
    }

    if (this.phase === 'handover') {
      const giver = this.jumpers[o],
        taker = this.jumpers[v];
      for (const jumper of this.jumpers) if (jumper.canopy) jumper.canopy.inflate = Math.min(1, jumper.canopy.inflate + dt * 1.5);
      // Mima reaches into her clothes first.
      giver.chestReach = MathUtils.smoothstep(this.pt, 0, 0.5) * (1 - MathUtils.smoothstep(this.pt, 0.9, 1.3));
      giver.holdingPack = this.pt > 1.0;
      taker.dizzy = Math.max(taker.dizzy, 0.3);
      const gap = new Vector3().subVectors(taker.position, giver.position).setY(0);
      const near = gap.length() < 4.5;
      if (near && this.input(o).hold) this.handProgress += dt / 1.2;
      else this.handProgress = Math.max(0, this.handProgress - dt * (near ? 0.5 : 2));
      if (near) this.hud.halves[o].ring.show(this.key(o), 'Podaj mu ju', this.handProgress);
      prompts[o] = near ? '' : `Doleť k ${v === 0 ? 'Paťovi' : 'Mime'}! Sleduj šípku.`;
      prompts[v] = `Počkaj na ${o === 0 ? 'Paťa' : 'Mimu'}… môžeš sa priblížiť.`;
      // They drift together a little by themselves, and more after a while, so the jump goes on.
      if (!near) {
        // Closing speed grows with the distance, so even far apart they meet within a few seconds.
        const closing = Math.max(this.pt > 8 ? 6 : 1.5, gap.length() / (this.pt > 8 ? 2 : 6));
        const step = gap.clone().normalize().multiplyScalar(Math.min(closing * dt, gap.length() - 2.5));
        giver.position.addScaledVector(step, 0.75);
        taker.position.addScaledVector(step, -0.25);
      }
      if (this.handProgress >= 1 || this.pt > 16) this.handOver();
    }

    // Steering in free fall; the victim under the tangled canopy only drifts.
    for (const i of [0, 1] as const) {
      const jumper = this.jumpers[i];
      const control = this.input(i);
      const tangled = jumper.canopy?.state === 'tangled';
      const scale = tangled ? 0.35 : this.phase === 'exit' ? MathUtils.smoothstep(this.pt, 1, 2.5) : 1;
      jumper.steer = control.steer * scale;
      jumper.push = control.push * scale;
      if (jumper.canopy && !tangled) this.steerCanopy(jumper, dt);
      else this.steerFreefall(jumper, dt, scale);
    }
    this.keepApart();
    this.placeFalling(dt);
    this.checkGeese();
  }

  private steerFreefall(jumper: Jumper, dt: number, scale: number) {
    jumper.heading -= jumper.steer * 1.8 * dt;
    // While one waits for the spare canopy, nobody drifts off by themselves.
    const waiting = this.phase === 'deploy' || this.phase === 'handover';
    const speed = (waiting ? 0 : 4) + jumper.push * 8 * scale;
    const want = jumper.forward().multiplyScalar(speed);
    jumper.velocity.lerp(want, 1 - Math.exp(-2.2 * dt));
  }

  private steerCanopy(jumper: Jumper, dt: number) {
    jumper.heading -= jumper.steer * 1.1 * dt;
    // Slow while flying to Paťo with the bra, or it is too hard to stay beside him.
    const slow = this.phase === 'handover' ? 0.45 : 1;
    const speed = (8 + jumper.push * 2.5) * (1 - 0.65 * jumper.flare) * slow;
    const want = jumper.forward().multiplyScalar(speed);
    jumper.velocity.lerp(want, 1 - Math.exp(-1.6 * dt));
  }

  private placeFalling(dt: number) {
    for (const [i, jumper] of this.jumpers.entries()) {
      this.throws[i].multiplyScalar(Math.exp(-0.9 * dt));
      jumper.position.addScaledVector(jumper.velocity, dt).addScaledVector(this.throws[i], dt).addScaledVector(this.wind, dt);
      jumper.position.y = this.alt;
    }
  }

  private keepApart() {
    const [a, b] = this.jumpers;
    const gap = new Vector3().subVectors(b.position, a.position).setY(0);
    const d = gap.length();
    if (d < 2 && d > 0.001) {
      gap.multiplyScalar((2 - d) / d / 2);
      a.position.sub(gap);
      b.position.add(gap);
    }
  }

  private spawnFlock(i: 0 | 1) {
    const jumper = this.jumpers[i];
    const arrive = 4.2;
    const flock = new GooseFlock();
    const angle = Math.random() * Math.PI * 2;
    flock.velocity.set(Math.sin(angle), 0, Math.cos(angle)).multiplyScalar(3);
    flock.rotation.y = angle;
    const meet = jumper.position.clone().addScaledVector(jumper.velocity, arrive);
    meet.x += (Math.random() - 0.5) * 3;
    meet.z += (Math.random() - 0.5) * 3;
    flock.position.copy(meet).addScaledVector(flock.velocity, -arrive);
    flock.position.y = this.alt - this.vy * arrive - 2;
    flock.userData.hitBy = [false, false];
    flock.userData.honked = false;
    this.flocks.push(flock);
    this.scenery.scene.add(flock);
  }

  private checkGeese() {
    for (const flock of this.flocks) {
      const hitBy = flock.userData.hitBy as boolean[];
      for (const jumper of this.jumpers) {
        const dy = Math.abs(flock.position.y - jumper.position.y);
        if (!flock.userData.honked && dy < 45 && flock.position.distanceTo(jumper.position) < 60) {
          flock.userData.honked = true;
          this.sounds.honk();
        }
        if (hitBy[jumper.index] || dy > 2.5) continue;
        if (flock.nearest(jumper.position) < 2.6) {
          hitBy[jumper.index] = true;
          jumper.dizzy = 1.3;
          this.geeseHits[jumper.index]++;
          this.sounds.bump();
          this.sounds.honk();
          const say = lines.geeseHit[this.geeseHits[jumper.index] % 2];
          this.say(jumper.index, say, 2.6);
        }
      }
    }
  }

  private handOver() {
    const v = this.victim,
      o = this.other(v);
    const taker = this.jumpers[v],
      giver = this.jumpers[o];
    giver.holdingPack = false;
    giver.chestReach = 0;
    this.say(o, lines.dontLook, 2.6);
    this.sounds.ding();
    // The tangled canopy is cut away and the bra opens over Paťo.
    this.cutAway(taker.main, new Vector3(Math.random() - 0.5, 9, Math.random() - 0.5));
    taker.reserve.state = 'open';
    taker.canopy = taker.reserve;
    for (const jumper of this.jumpers) jumper.pose = 'canopy';
    this.sounds.whump();
    this.vy = 9;
    this.go('calm');
  }

  /** Lets a canopy go: it keeps its place in the world and drifts away. */
  private cutAway(canopy: Canopy, velocity: Vector3) {
    const world = canopy.getWorldPosition(new Vector3());
    const turn = canopy.getWorldQuaternion(new Quaternion());
    this.scenery.scene.add(canopy);
    canopy.position.copy(world);
    canopy.quaternion.copy(turn);
    this.loose.push({ canopy, velocity, age: 0 });
  }

  // ——— Under the canopies: grandma and the wind ———

  private glide(dt: number, prompts: [string, string]) {
    this.split = this.blend = 1;
    for (const jumper of this.jumpers) {
      if (jumper.canopy) jumper.canopy.inflate = Math.min(1, jumper.canopy.inflate + dt * 0.9);
    }
    if (this.phase === 'calm') {
      if (this.at(1.4)) this.say(0, lines.isThatABra, 3);
      if (this.at(4.4)) this.say(1, lines.oversized, 3.4);
      for (const i of [0, 1] as const) prompts[i] = `${this.devices[i] === 'keyboard' ? '← →' : '◀ ▶'} zatáčanie · ↓ brzda · leť k terču`;
      if (this.pt > 7.8) {
        this.startGrandma();
        this.go('grandma');
      }
    }
    if (this.phase === 'grandma') {
      this.flyGrandma(dt);
      for (const i of [0, 1] as const) prompts[i] = this.grandmaActive && !this.grandmaPassed[i] ? 'Pozor, babka na metle! Uhni jej.' : '';
      if (this.at(0.6)) this.say(0, lines.fliesBetter, 2.6);
      if (!this.grandmaActive || this.pt > 26) {
        this.grandma.visible = false;
        this.grandmaActive = false;
        this.windAngle = Math.random() * Math.PI * 2;
        this.wind.set(0, 0, 0);
        this.go('wind');
      }
    }
    if (this.phase === 'wind') {
      const angle = this.windAngle;
      this.windStrength = MathUtils.smoothstep(this.pt, 0.3, 1.8) * (1 - MathUtils.smoothstep(this.pt, 8, 10));
      this.wind.set(Math.sin(angle), 0, Math.cos(angle)).multiplyScalar(7 * this.windStrength);
      if (this.at(1.2)) this.say(0, lines.windAustria, 2.8);
      if (this.at(3.8)) {
        // Which way Mima has to pull to turn against the wind.
        const mima = this.jumpers[1];
        const right = new Vector3().crossVectors(mima.forward(), up);
        const against = this.wind.clone().negate();
        this.say(1, lines.windPull(right.dot(against) > 0 ? 'doprava' : 'doľava'), 3.2);
      }
      for (const i of [0, 1] as const) prompts[i] = this.windStrength > 0.3 ? 'Vietor! Leť proti nemu.' : '';
      if (this.pt > 10.5) {
        this.wind.set(0, 0, 0);
        this.windStrength = 0;
        this.go('collapse');
      }
    }
    for (const i of [0, 1] as const) {
      const jumper = this.jumpers[i];
      const control = this.input(i);
      jumper.steer = control.steer;
      jumper.push = control.push;
      this.steerCanopy(jumper, dt);
    }
    this.keepApart();
    this.placeFalling(dt);
  }

  private startGrandma() {
    const mid = this.mid();
    const angle = Math.random() * Math.PI * 2;
    this.grandma.position.set(mid.x + Math.sin(angle) * 160, this.alt - 0.9, mid.z + Math.cos(angle) * 160);
    this.grandma.visible = true;
    this.grandma.bag.visible = false;
    this.grandmaActive = true;
    // She goes for the nearer one first.
    const d0 = this.grandma.position.distanceTo(this.jumpers[0].position),
      d1 = this.grandma.position.distanceTo(this.jumpers[1].position);
    this.grandmaTarget = d0 < d1 ? 0 : 1;
    this.grandmaCommitted = false;
    this.grandmaPassed = [false, false];
    this.grandmaHitBy = [false, false];
    this.grandmaStopFrom = -1;
    this.grandmaSaidAbove = false;
    const toward = this.jumpers[this.grandmaTarget].position.clone().sub(this.grandma.position).setY(0).normalize();
    this.grandmaVelocity.copy(toward).multiplyScalar(26);
  }

  private flyGrandma(dt: number) {
    if (!this.grandmaActive) return;
    const grandma = this.grandma;
    const allPassed = this.grandmaPassed.every(Boolean);
    const target = this.jumpers[this.grandmaTarget];
    const to = target.position.clone().sub(grandma.position).setY(0);
    const distance = to.length();
    let hovering = false;
    if (!allPassed && this.grandmaStopFrom !== -2) {
      const passing = this.grandmaCommitted && to.dot(this.grandmaVelocity) < 0;
      if (this.grandmaStopFrom === -1 && (distance < 15 || passing)) {
        this.grandmaStopFrom = this.clock;
        if (this.grandmaTarget === 0) this.sayAbove();
      }
      if (this.grandmaStopFrom >= 0) {
        const stopped = this.clock - this.grandmaStopFrom;
        if (stopped < 3 || (!this.grannyDone && stopped < 9)) {
          // She brakes and hovers in front of them, facing them, and talks.
          hovering = true;
          // Ahead of them, where both can see her from behind their backs.
          const spot = target.position.clone().addScaledVector(target.forward(), 6.5);
          spot.y = this.alt + 1.4;
          grandma.position.lerp(spot, 1 - Math.exp(-2.5 * dt));
          this.grandmaVelocity.multiplyScalar(Math.exp(-4 * dt));
        } else {
          // Off again, past them to one side.
          this.grandmaStopFrom = -2;
          this.grandmaCommitted = true;
          const toward = target.position.clone().sub(grandma.position).setY(0).normalize().applyAxisAngle(up, 0.55);
          this.grandmaVelocity.copy(toward).multiplyScalar(26);
        }
      }
    }
    if (!allPassed && !hovering) {
      if (distance < 28) this.grandmaCommitted = true;
      if (!this.grandmaCommitted) {
        // Turns towards her target, but not too sharply.
        const want = Math.atan2(to.x, to.z);
        const now = Math.atan2(this.grandmaVelocity.x, this.grandmaVelocity.z);
        const turn = MathUtils.clamp(MathUtils.euclideanModulo(want - now + Math.PI, Math.PI * 2) - Math.PI, -1.4 * dt, 1.4 * dt);
        this.grandmaVelocity.applyAxisAngle(up, turn);
      }
      if (distance < 75 && !grandma.userData[`shout${this.grandmaTarget}`]) {
        grandma.userData[`shout${this.grandmaTarget}`] = true;
        if (this.grandmaPassed.some(Boolean)) this.granny(lines.grandmaOldDays, grannyOldDays);
        else this.granny(lines.grandmaHurry, grannyHurry);
      }
      // Past her target: on to the other one.
      if (this.grandmaCommitted && to.dot(this.grandmaVelocity) < 0 && distance > 6) {
        this.grandmaPassed[this.grandmaTarget] = true;
        if (this.grandmaTarget === 0) this.sayAbove();
        this.sounds.whoosh();
        this.grandmaCommitted = false;
        const next = this.other(this.grandmaTarget as 0 | 1);
        if (!this.grandmaPassed[next]) this.grandmaTarget = next;
      }
    } else if (grandma.position.distanceTo(this.mid()) > 260) {
      this.grandmaActive = false;
    }
    grandma.shout = MathUtils.damp(grandma.shout, (distance < 60 && !allPassed) || hovering ? 1 : 0, 4, dt);
    grandma.position.addScaledVector(this.grandmaVelocity, dt);
    if (!hovering) grandma.position.y = MathUtils.damp(grandma.position.y, this.alt - 0.9, 2, dt);
    const face = target.position.clone().sub(grandma.position);
    grandma.rotation.y = hovering ? Math.atan2(face.x, face.z) : Math.atan2(this.grandmaVelocity.x, this.grandmaVelocity.z);
    grandma.lookAt2(target.position);
    // Bumping into her.
    const body = grandma.position.clone().add(new Vector3(0, 0.9, 0));
    for (const jumper of this.jumpers) {
      if (this.grandmaHitBy[jumper.index]) continue;
      if (body.distanceTo(jumper.position) < 2.4) {
        this.grandmaHitBy[jumper.index] = true;
        this.grandmaHits[jumper.index]++;
        jumper.dizzy = 1.6;
        jumper.velocity.addScaledVector(jumper.position.clone().sub(body).setY(0).normalize(), 8);
        this.sounds.bump();
        // A bump cuts her short: this she says at once.
        this.granny(lines.grandmaBump(jumper.index), grannyBump, { now: true });
      }
    }
  }

  /** Grandma about the bra over Paťo's head, once. */
  private sayAbove() {
    if (this.grandmaSaidAbove) return;
    this.grandmaSaidAbove = true;
    this.granny(lines.grandmaAbove, grannyAbove);
  }

  // ——— Together: the second canopy fails, too fast, the decision ———

  private together(dt: number, prompts: [string, string]): string {
    this.split = this.blend = 1;
    // Paťo's bra gives way (b) and he grabs Mima (a), who keeps her canopy.
    const b = this.victim,
      a = this.other(b);
    const holder = this.jumpers[a],
      hanger = this.jumpers[b];
    let center = '';
    if (holder.canopy) holder.canopy.inflate = Math.min(1, holder.canopy.inflate + dt);

    if (this.phase === 'collapse') {
      if (this.at(0.05)) {
        if (hanger.canopy) hanger.canopy.state = 'collapsing';
        this.say(b, lines.again, 3.8);
        this.sounds.beep();
      }
      if (this.at(4.0)) this.say(a, lines.grabMe, 2.4);
      const gap = new Vector3().subVectors(hanger.position, holder.position).setY(0);
      if (!this.caught) {
        prompts[a] = `Prileť k ${b === 0 ? 'Paťovi' : 'Mime'}!`;
        prompts[b] = `Drž sa blízko ${a === 0 ? 'Paťa' : 'Mimy'}!`;
        // They drift together by themselves, faster when far apart, so the catch comes in a few seconds.
        const closing = Math.max(this.pt > 7 ? 5 : 1.5, gap.length() / (this.pt > 7 ? 1.5 : 5));
        const step = gap.clone().normalize().multiplyScalar(Math.min(closing * dt, Math.max(0, gap.length() - 1)));
        hanger.position.addScaledVector(step, -0.5);
        holder.position.addScaledVector(step, 0.5);
        if ((gap.length() < 3.5 && this.pt > 4.2) || this.pt > 12) {
          this.caught = true;
          if (hanger.canopy) this.cutAway(hanger.canopy, new Vector3(0, 6, 0));
          hanger.canopy = null;
          hanger.pose = 'hang';
          this.sounds.bump();
          this.go('tooFast');
        }
      }
      for (const i of [0, 1] as const) {
        const jumper = this.jumpers[i];
        const control = this.input(i);
        jumper.steer = control.steer;
        jumper.push = control.push;
        this.steerCanopy(jumper, dt);
      }
      this.placeFalling(dt);
      return center;
    }

    // Hanging together under one canopy: the holder steers.
    const control = this.input(a);
    holder.steer = control.steer * 0.6;
    holder.push = 0;
    hanger.steer = 0;
    this.steerCanopy(holder, dt);
    holder.position.addScaledVector(holder.velocity, dt);
    holder.position.y = this.alt;
    hanger.heading = holder.heading;
    hanger.position.copy(holder.position).add(new Vector3(0, -1.95, 0));

    if (this.phase === 'tooFast') {
      this.hud.setBanner(lines.tooFast, true);
      if (this.clock > this.beepAt) {
        this.beepAt = this.clock + 0.45;
        this.sounds.beep();
      }
      if (this.at(1.0)) this.say(0, lines.oneMust, 3);
      if (this.at(3.2)) this.say(1, lines.knife, 3);
      if (this.pt > 5.5) {
        this.holds = [0, 0];
        this.go('decision');
      }
    }

    if (this.phase === 'decision') {
      const left = DECISION_TIME - this.pt;
      this.hud.setTimer(Math.max(0, left));
      this.hud.setBanner('');
      center = 'Kto sa odpojí? Dohodnite sa!';
      if (this.clock > this.beepAt) {
        this.beepAt = this.clock + 1;
        this.sounds.beep();
      }
      for (const i of [0, 1] as const) {
        const holding = this.input(i).hold;
        this.holds[i] = MathUtils.clamp(this.holds[i] + (holding ? dt / HOLD_TIME : -dt * 0.6), 0, 1);
        this.hud.halves[i].ring.show(this.key(i), 'Odpojím sa ja', this.holds[i]);
        prompts[i] = `Podrž ${this.key(i)}, ak sa odpojíš ty`;
      }
      const full = this.holds.findIndex((hold) => hold >= 1);
      if (full >= 0) {
        this.hud.setTimer(null);
        this.cut(full as 0 | 1);
      } else if (left <= 0) {
        this.hud.setTimer(null);
        this.startHay();
      }
    }
    return center;
  }

  private cut(index: 0 | 1) {
    this.cutIndex = index;
    this.sounds.snip();
    const a = this.other(this.victim);
    const holder = this.jumpers[a];
    const stay = this.jumpers[this.other(index)];
    const falling = this.jumpers[index];
    if (index === a) {
      // The one with the canopy lets go of it: the other keeps it.
      const canopy = holder.canopy!;
      stay.root.add(canopy);
      stay.canopy = canopy;
      holder.canopy = null;
    }
    stay.pose = 'canopy';
    falling.pose = 'flail';
    falling.velocity.multiplyScalar(0.3);
    this.fallSpeed = 2;
    this.go('cut');
    this.vy = Math.min(this.vy, this.vyTarget * 1.5);
  }

  // ——— After the cut: grandma's rescue and the landing ———

  private afterCut(dt: number, prompts: [string, string]) {
    const c = this.cutIndex!;
    const s = this.other(c);
    const falling = this.jumpers[c],
      stay = this.jumpers[s];
    // The one still under the canopy steers to the target.
    if (this.landedAt < 0) {
      const control = this.input(s);
      stay.steer = control.steer;
      stay.push = control.push;
      const low = stay.position.y - CENTER < 14;
      if (low) {
        const holding = control.hold;
        this.flaring = MathUtils.damp(this.flaring, holding ? 1 : 0, 6, dt);
        stay.flare = this.flaring;
        this.hud.halves[s].ring.show(this.key(s), 'Brzdi!', this.flaring);
        prompts[s] = `Tesne nad zemou podrž ${this.key(s)}!`;
      } else prompts[s] = 'Leť k terču!';
      this.vyTarget = Math.max(1.5, this.landSpeed) * (1 - 0.6 * this.flaring);
      this.steerCanopy(stay, dt);
      stay.position.addScaledVector(stay.velocity, dt);
      stay.position.y = this.alt;
      if (stay.position.y <= CENTER + 0.01) this.touchDown(stay);
    }

    // The fall and grandma's catch.
    if (this.rescueAt < 0) {
      this.fallSpeed = Math.min(20, this.fallSpeed + dt * 9.8);
      // Never all the way down: grandma always gets there first.
      falling.position.y = Math.max(9, falling.position.y - this.fallSpeed * dt);
      falling.position.addScaledVector(falling.velocity, dt);
      if (this.at(0.3)) this.say(c, 'Aaaaaa!', 1.8);
      if (this.at(0.5)) {
        const side = new Vector3().crossVectors(falling.forward(), up);
        this.grandma.position.copy(falling.position).addScaledVector(side, 32).add(new Vector3(0, -10, 0));
        this.grandma.visible = true;
        this.grandma.bag.visible = true;
        this.grandma.shout = 0;
      }
      if (this.pt > 0.5) {
        // She flies to meet the faller.
        const meet = falling.position.clone().add(new Vector3(0, -this.fallSpeed * 0.4, 0));
        const to = meet.sub(this.grandma.position);
        const step = Math.min(to.length(), 55 * dt);
        this.grandma.position.addScaledVector(to.normalize(), step);
        this.grandma.rotation.y = Math.atan2(to.x, to.z);
        const seat = this.grandma.localToWorld(this.grandma.pillion.clone().add(new Vector3(0, CENTER, 0)));
        if (seat.distanceTo(falling.position) < 2.5 || this.pt > 3.5 || falling.position.y < 12) {
          this.rescueAt = this.clock;
          this.rescueFrom.copy(this.grandma.position);
          // She lands a few metres beside where the other one is heading.
          const ahead = stay.position.clone().addScaledVector(stay.velocity, Math.min(12, stay.position.y / Math.max(1, this.vyTarget)));
          this.rescueSpot.copy(ahead).add(new Vector3(5, 0, 4)).setY(0);
          const offset = this.rescueFrom.clone().sub(this.rescueSpot).setY(0);
          this.rescueAngle = Math.atan2(offset.x, offset.z);
          falling.pose = 'ride';
          falling.dizzy = 0;
          this.sounds.bump();
        }
      }
      prompts[c] = 'Aaaa!';
    } else {
      const t = this.clock - this.rescueAt;
      const cross = (x: number) => t - dt < x && t >= x;
      if (cross(0.4)) {
        this.grannyQueue = [];
        this.granny(lines.rescueButter(c), JUMPERS[c].male ? grannyBoy : grannyGirl);
        this.granny(lines.rescueHold, grannyBag, { wait: Infinity });
        this.rescueStep = 0;
      }
      if (this.rescueStep === 0 && t > 1 && this.grannyDone) this.rescueStep = 2;
      // A slow spiral down to the meadow next to the target, long enough for the whole conversation.
      const span = 19;
      const u = Math.min(1, t / span);
      const radius0 = MathUtils.clamp(this.rescueFrom.clone().sub(this.rescueSpot).setY(0).length(), 10, 45);
      const radius = MathUtils.lerp(radius0, 0, u);
      const angle = this.rescueAngle + t * 0.45;
      const height = MathUtils.lerp(this.rescueFrom.y, 0.05, 1 - (1 - u) ** 1.6);
      const before = this.grandma.position.clone();
      this.grandma.position.set(
        this.rescueSpot.x + Math.sin(angle) * radius,
        height,
        this.rescueSpot.z + Math.cos(angle) * radius,
      );
      const move = this.grandma.position.clone().sub(before).setY(0);
      if (move.lengthSq() > 1e-6) this.grandma.rotation.y = Math.atan2(move.x, move.z);
      this.grandma.shout = this.clock < this.grannyBusyUntil ? 0.6 : MathUtils.damp(this.grandma.shout, 0, 3, dt);
      this.grandma.updateMatrixWorld(true);
      if (u < 1) {
        falling.position.copy(this.grandma.localToWorld(this.grandma.pillion.clone().add(new Vector3(0, CENTER, 0))));
        falling.heading = this.grandma.rotation.y;
      } else if (!this.grandmaLanded) {
        this.grandmaLanded = true;
        falling.pose = 'land';
        falling.position.copy(this.grandma.position).add(new Vector3(1.2, CENTER, 0.8));
      }
      prompts[c] = '';
    }
    if (this.grandma.visible) this.grandma.lookAt2(stay.position);

    const done = this.landedAt >= 0 && this.grandmaLanded && this.rescueStep === 2 && this.grannyDone;
    if (done && this.clock - this.landedAt > 3.5 && !this.finished) this.showResults();
  }

  private touchDown(jumper: Jumper) {
    this.landedAt = this.clock;
    jumper.position.y = CENTER;
    jumper.velocity.set(0, 0, 0);
    jumper.pose = 'land';
    jumper.flare = 0;
    if (jumper.canopy) jumper.canopy.state = 'collapsing';
    this.sounds.bump();
    const distance = Math.hypot(jumper.position.x, jumper.position.z);
    this.landDistance = distance;
    this.say(
      'instructor',
      distance < 3.5 ? lines.landBullseye : distance < TARGET_RADIUS * 1.8 ? lines.landClose : lines.landFar,
      4,
    );
    if (distance < 3.5) this.sounds.ding();
  }

  // ——— Nobody let go: the haystack ———

  private startHay() {
    this.cutIndex = null;
    const holder = this.jumpers[this.other(this.victim)];
    if (holder.canopy) holder.canopy.state = 'collapsing';
    for (const jumper of this.jumpers) jumper.pose = 'flail';
    this.say(0, 'Aaaaaa!', 2);
    this.say(1, 'Aaaaaa!', 2);
    this.vyTarget = 28;
    this.go('hay');
  }

  private hay(dt: number) {
    const [p0, p1] = this.jumpers;
    if (this.pt < 2.4) {
      this.alt = Math.max(CENTER + 3, this.alt - this.vy * dt);
      for (const jumper of this.jumpers) {
        jumper.position.addScaledVector(jumper.velocity, dt);
        jumper.position.y = this.alt + (jumper.index === this.other(this.victim) ? 0 : -1.95);
      }
      this.hud.setFade('#ffffff', MathUtils.smoothstep(this.pt, 1.0, 2.3));
      return;
    }
    if (this.at(2.4)) {
      this.sounds.crunch();
      for (const jumper of this.jumpers) {
        jumper.canopy?.removeFromParent();
        jumper.canopy = null;
        jumper.pose = 'hay';
        jumper.velocity.set(0, 0, 0);
        jumper.dizzy = 0;
      }
      p0.position.copy(HAYSTACK).add(new Vector3(-0.8, 3.3, 0.4));
      p1.position.copy(HAYSTACK).add(new Vector3(0.9, 3.1, -0.3));
      p0.heading = 0.4;
      p1.heading = -0.6;
      this.split = 0;
      this.director.position.copy(HAYSTACK).add(new Vector3(4.2, 4.6, 6.2));
      this.directorLook.copy(HAYSTACK).add(new Vector3(0, 3.6, 0));
    }
    this.hud.setFade('#ffffff', 1 - MathUtils.smoothstep(this.pt, 2.5, 3.8));
    if (this.at(4.6)) this.say(0, lines.hayAlive, 2.8);
    if (this.at(7.2)) this.say(1, lines.hayStink, 3);
    if (this.at(8.6)) {
      this.grandma.visible = true;
      this.grandma.bag.visible = true;
      // Behind the haystack as the camera sees it, across the picture while she talks.
      this.grandma.position.copy(HAYSTACK).add(new Vector3(-26, 5, -7));
      this.grandmaVelocity.set(6.5, 0, 0.4);
    }
    if (this.pt > 8.6) {
      this.grandma.position.addScaledVector(this.grandmaVelocity, dt);
      this.grandma.rotation.y = Math.atan2(this.grandmaVelocity.x, this.grandmaVelocity.z);
      this.grandma.lookAt2(HAYSTACK);
      this.grandma.shout = this.clock < this.grannyBusyUntil ? 1 : 0;
    }
    if (this.at(9.3)) this.granny(lines.hayGrandma, grannyHay);
    if (this.pt > 12 && this.grannyDone && !this.finished) this.showResults();
  }

  // ——— Cameras and drawing ———

  private updateDirector(dt: number) {
    if (this.phase === 'cabin' || this.phase === 'count') {
      const from = this.plane.localToWorld(this.plane.cabinCamera.clone());
      const look = this.plane.localToWorld(this.plane.cabinLook.clone());
      if (this.phase === 'count') {
        // Following them to the door.
        const k = MathUtils.smoothstep(this.pt, 0.8, 2.8);
        from.lerp(this.plane.localToWorld(new Vector3(-0.3, 1.45, -0.6)), k);
        look.lerp(this.plane.localToWorld(new Vector3(2.5, 0.4, -1.9)), k);
      }
      this.director.position.copy(from);
      this.director.lookAt(look);
      this.director.near = 0.05;
      return;
    }
    if (this.phase === 'exit') {
      // The camera jumps after them, easing out and back from the door.
      const k = MathUtils.smoothstep(this.pt, 0, 1.6);
      const outward = this.throws[0].clone().setY(0).normalize();
      const away = new Vector3(0, 2.5, 0).addScaledVector(outward, -4);
      const offset = this.exitOffset.clone().lerp(away, k);
      this.director.position.copy(this.mid()).add(offset);
      this.directorLook.copy(this.mid()).add(new Vector3(0, -2, 0));
      this.director.lookAt(this.directorLook);
      return;
    }
    if (this.phase === 'hay' && this.split === 0) {
      const sway = Math.sin(this.clock * 0.3) * 0.6;
      this.director.position.x += (HAYSTACK.x + 4.2 + sway - this.director.position.x) * (1 - Math.exp(-dt));
      this.director.lookAt(this.directorLook);
    }
  }

  private render() {
    const renderer = this.world.renderer;
    const canvas = renderer.domElement;
    const width = canvas.clientWidth,
      height = canvas.clientHeight;
    if (!width || !height) return;
    const views: { camera: PerspectiveCamera; x: number; w: number; focus: Vector3; index: number }[] = [];
    if (this.split <= 0.001) {
      views.push({ camera: this.director, x: 0, w: width, focus: this.mid(), index: -1 });
    } else {
      const divide = width - (this.split * width) / 2;
      for (const i of [0, 1] as const) {
        const view = this.views[i];
        const jumper = this.jumpers[i];
        const own = jumper.camera;
        view.position.copy(this.director.position).lerp(own.position, this.blend);
        view.quaternion.copy(this.director.quaternion).slerp(own.quaternion, this.blend);
        // The top view: straight down over the jumper, their heading up the screen.
        const top = this.topBlend[i];
        const forward = jumper.forward();
        if (top > 0.001) {
          const topCamera = this.topCamera;
          topCamera.position.copy(jumper.position).add(new Vector3(0, this.topHeight[i], 0));
          topCamera.up.copy(forward);
          topCamera.lookAt(jumper.position);
          const k = MathUtils.smoothstep(top, 0, 1);
          view.position.lerp(topCamera.position, k);
          view.quaternion.slerp(topCamera.quaternion, k);
        }
        const look = new Vector3();
        own.getWorldDirection(look).setY(0);
        if (look.lengthSq() < 1e-6) look.copy(forward);
        this.screenUp[i].copy(top > 0.5 ? forward : look.normalize());
        view.layers.set(0);
        view.layers.enable(2 + i);
        if (top > 0.3) view.layers.enable(4);
        const x = i === 0 ? 0 : divide;
        const w = i === 0 ? divide : width - divide;
        if (w >= 1) views.push({ camera: view, x, w, focus: this.jumpers[i].position, index: i });
      }
    }
    renderer.setScissorTest(true);
    for (const view of views) {
      const camera = view.camera;
      camera.aspect = view.w / height;
      camera.fov = camera.aspect < 0.8 ? 78 : 68;
      const inCabin = this.phase === 'cabin' || this.phase === 'count';
      camera.near = inCabin ? 0.05 : MathUtils.clamp(camera.position.y * 0.002, 0.1, 3);
      camera.updateProjectionMatrix();
      renderer.setViewport(view.x, 0, view.w, height);
      renderer.setScissor(view.x, 0, view.w, height);
      this.scenery.prepare(camera.position, view.focus);
      if (view.index >= 0) this.beacon.scale.setScalar(Math.max(TARGET_RADIUS * 1.3, this.topHeight[view.index] / 9));
      renderer.render(this.scenery.scene, camera);
    }
    renderer.setScissorTest(false);
    this.placeBubbles(views, height);
    for (const i of [0, 1] as const) {
      const view = views.find((v) => v.index === i);
      this.hud.halves[i].cloud.style.opacity = view ? String(this.scenery.cloudiness(view.camera.position) * 0.85) : '0';
    }
  }

  private anchor(speaker: Speaker): Vector3 | null {
    if (typeof speaker === 'number') return this.jumpers[speaker].head.add(new Vector3(0, 0.45, 0));
    if (speaker === 'instructor') {
      if (this.phase !== 'cabin' && this.phase !== 'count') return null;
      return (this.instructor.userData.head as Group).getWorldPosition(new Vector3()).add(new Vector3(0, 0.35, 0));
    }
    if (speaker === 'grandma') return this.grandma.visible ? this.grandma.head.getWorldPosition(new Vector3()).add(new Vector3(0, 0.45, 0)) : null;
    return null;
  }

  private placeBubbles(views: { camera: PerspectiveCamera; x: number; w: number; index: number }[], height: number) {
    this.hud.beginBubbles();
    for (const line of this.lines) {
      const anchor = this.anchor(line.speaker);
      for (const view of views) {
        let x = view.x + view.w / 2,
          y = height * 0.28;
        if (anchor) {
          const point = anchor.clone().project(view.camera);
          if (point.z < 1) {
            x = view.x + ((point.x + 1) / 2) * view.w;
            y = ((1 - point.y) / 2) * height - 6;
            x = MathUtils.clamp(x, view.x + 20, view.x + view.w - 20);
            y = MathUtils.clamp(y, 150, height - 40);
          }
        }
        this.hud.bubble(`${line.key}:${view.index}`, line.speaker, line.text, x, y, view.x, view.x + view.w);
      }
    }
    this.hud.endBubbles();
  }

  private updateHud(prompts: [string, string], center: string) {
    this.hud.setSplit(this.split);
    this.hud.setCenterPrompt(center);
    if (this.phase !== 'tooFast') this.hud.setBanner('');
    const target = new Vector3();
    for (const i of [0, 1] as const) {
      const jumper = this.jumpers[i];
      // Mostly the target; the partner when the task is to get to them.
      const { partner, at } = this.goal(i);
      const to = target.copy(at).sub(jumper.position).setY(0);
      const distance = to.length();
      // The arrow is relative to what is up on this player's screen.
      const look = this.screenUp[i];
      const bearing = Math.atan2(look.x, look.z) - Math.atan2(to.x, to.z);
      const showArrow = this.guiding(i);
      const danger = this.phase === 'tooFast' || this.phase === 'decision' || (this.phase === 'cut' && this.cutIndex === i && this.rescueAt < 0);
      const label = partner ? `${i === 0 ? 'Mima' : 'Paťo'} ${Math.round(distance)} m` : `terč ${Math.round(distance)} m`;
      this.hud.halves[i].update(jumper.position.y - CENTER, danger, showArrow ? bearing : null, label, prompts[i]);
      const key = this.devices[i] === 'keyboard' ? 'Q' : 'Y';
      this.hud.halves[i].setViewHint(showArrow ? (this.topView[i] ? `${key}: späť za chrbát` : `${key}: pohľad zhora`) : '');
    }
  }

  // ——— Results and menus ———

  private showResults() {
    this.finished = true;
    const c = this.cutIndex;
    const names = JUMPERS.map((j) => j.name);
    let title: string;
    let story: string;
    if (c === null) {
      title = 'Kopa sena';
      story = 'Nikto sa neodpojil, a tak ste padli obaja… do kopy sena. Babka sa ešte stále smeje.';
    } else {
      const other = names[this.other(c)];
      title = `${names[c]} ${g(c, 'sa obetoval', 'sa obetovala')}`;
      story = `${names[c]} ${g(c, 'sa odpojil', 'sa odpojila')}, aby ${other} ${g(this.other(c), 'pristál', 'pristála')} bezpečne. Babka s maslom ${g(c, 'ho', 'ju')} chytila na metlu.`;
    }
    const rows: string[] = [];
    if (this.landDistance !== null) rows.push(`Pristátie: ${Math.round(this.landDistance)} m od stredu terča`);
    for (const i of [0, 1] as const) {
      rows.push(`${names[i]}: husi ${this.geeseHits[i]}× · babka ${this.grandmaHits[i]}×`);
    }
    // Achievements.
    const earn = (i: 0 | 1, id: string) => {
      // Mima is not one of the story's drivers: her achievements are kept under her own name.
      const name = unlock((i === 0 ? 'patrik' : 'mima') as DriverId, id);
      if (name) this.earned.push(`${names[i]}: ${name}`);
    };
    if (c !== null) earn(c, 'skydive-sacrifice');
    else for (const i of [0, 1] as const) earn(i, 'skydive-hay');
    if (c !== null && this.landDistance !== null && this.landDistance < 3.5) earn(this.other(c), 'skydive-bullseye');
    for (const i of [0, 1] as const) if (this.geeseHits[i] === 0) earn(i, 'skydive-geese');
    const text =
      `<p>${story}</p><ul class="sd-stats">${rows.map((row) => `<li>${row}</li>`).join('')}</ul>` +
      (this.earned.length ? `<p class="sd-earned">🏆 ${this.earned.join('<br>🏆 ')}</p>` : '');
    this.phase = 'results';
    const results: Menu = {
      title,
      text,
      focus: 0,
      items: [
        { label: 'Skočiť znova', action: () => this.done('again') },
        { label: 'Koniec', action: () => this.done('exit') },
      ],
    };
    // First the real present: the voucher for the wind tunnel.
    this.sounds.ding();
    this.openMenu({
      title: '🎁 Paťo a Mima, toto je váš darček!',
      className: 'sd-gift',
      text:
        `<p>Tento skok bol len zahrievačka. Ten skutočný na vás čaká v Hurricane Factory Tatralandia.</p>` +
        `<div class="sd-gift-box"><img src="${voucher}" alt="Poukážka Hurricane Duo: vstup do veterného tunela pre 2 osoby"></div>` +
        `<p class="sd-gift-note">Veselé Vianoce! 🎄</p>`,
      focus: 0,
      items: [{ label: 'Pokračovať na výsledky', action: () => this.openMenu(results) }],
    });
  }

  private pause(text?: string) {
    this.paused = true;
    this.openMenu({
      title: 'Pauza',
      text,
      focus: 0,
      items: [
        { label: 'Pokračovať', action: () => this.resume() },
        { label: 'Skočiť znova', action: () => this.done('again') },
        { label: 'Koniec', action: () => this.done('exit') },
      ],
    });
  }

  private resume() {
    if (!this.devices.every((device) => this.devices_.connected(device))) return;
    this.paused = false;
    this.menu = null;
    this.menuNode?.remove();
    this.menuNode = null;
  }

  private openMenu(menu: Menu) {
    this.menu = menu;
    this.menuNode?.remove();
    const node = document.createElement('section');
    node.className = `sd-panel ${menu.className ?? ''}`;
    const title = document.createElement('h2');
    title.textContent = menu.title;
    node.append(title);
    if (menu.text) {
      const text = document.createElement('div');
      text.className = 'sd-panel-text';
      if (menu.text.startsWith('<')) text.innerHTML = menu.text;
      else text.textContent = menu.text;
      node.append(text);
    }
    const actions = document.createElement('div');
    actions.className = 'sd-panel-actions';
    for (const [i, item] of menu.items.entries()) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'action';
      button.textContent = item.label;
      button.addEventListener('click', () => item.action());
      button.addEventListener('mouseenter', () => this.focusMenu(i));
      actions.append(button);
    }
    node.append(actions);
    this.root.append(node);
    this.menuNode = node;
    this.focusMenu(menu.focus);
  }

  private focusMenu(index: number) {
    if (!this.menu || !this.menuNode) return;
    this.menu.focus = (index + this.menu.items.length) % this.menu.items.length;
    for (const [i, button] of this.menuNode.querySelectorAll('button').entries()) button.classList.toggle('focused', i === this.menu.focus);
  }

  private navigateMenu(devices: Devices) {
    if (!this.menu) return;
    for (const device of devices.list()) {
      const presses = devices.presses(device);
      if (presses.up || presses.left) this.focusMenu(this.menu.focus - 1);
      else if (presses.down || presses.right) this.focusMenu(this.menu.focus + 1);
      else if (presses.confirm) {
        this.menu.items[this.menu.focus].action();
        return;
      } else if ((presses.back || presses.pause) && this.paused) {
        this.resume();
        return;
      }
    }
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.menuNode?.remove();
    this.hud.dispose();
    this.scenery.scene.clear();
  }
}
