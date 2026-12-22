import { Euler, MathUtils, type Object3D, PerspectiveCamera, Quaternion, Vector3 } from 'three';
import { unlock } from '../achievements';
import type { DriverId } from '../driver-options';
import type { World } from '../world';
import type { DeviceId, Devices } from '../versus/devices';
import grannyHurry from '../../assets/audio/parachute-game/granny-butter-kaufland.mp3';
import grannyAbove from '../../assets/audio/parachute-game/grann-whats-above-your-head.mp3';
import grannyBump from '../../assets/audio/parachute-game/granny-prednost-zlava.mp3';
import grannyBoy from '../../assets/audio/parachute-game/granny-boy-you-also-went-for-butter.mp3';
import grannyGirl from '../../assets/audio/parachute-game/granny-girl-you-also-went-for-butter.mp3';
import grannyBag from '../../assets/audio/parachute-game/granny-full-bag-of-butter.mp3';
import grannyHay from '../../assets/audio/parachute-game/granny-if-you-went-for-butter-with-me.mp3';
import voucher from '../../assets/skydive/hurricane-duo-voucher.webp';
import { BroomGrandma } from '../skydive/grandma';
import { jumperColors, SkydiveHud } from '../skydive/hud';
import { Jumper } from '../skydive/jumper';
import type { JumpOutcome } from '../skydive/jump';
import { WindStreaks } from '../skydive/jump';
import { g, JUMPERS, type Speaker } from '../skydive/lines';
import { createMima } from '../skydive/mima-model';
import type { SkydiveSounds } from '../skydive/sounds';
import { CanyonScenery, type Obstacle } from './canyon';
import {
  baseY,
  bounds,
  CAVE_START,
  caveShare,
  ceilingY,
  floorY,
  headingAt,
  HILL,
  MARKS,
  point,
  right,
  STAND_S,
  TARGET,
  TARGET_RADIUS,
  TARGET_S,
  tangent,
} from './course';
import { BraWing, HangGlider, miniBra } from './glider';
import { lines } from './lines';

type Phase =
  | 'hill'
  | 'run'
  | 'warmup'
  | 'obstacles'
  | 'breakdown'
  | 'bra'
  | 'grandma'
  | 'approach'
  | 'cave'
  | 'wind'
  | 'snap'
  | 'tooLow'
  | 'decision'
  | 'cut'
  | 'hay'
  | 'results';

type Line = { key: number; speaker: Speaker; text: string; until: number };
type GrannyLine = { text: string; voice?: string; asked: number; wait: number };
type Menu = { title: string; text?: string; items: { label: string; action: () => void }[]; focus: number; className?: string };
type Control = { steer: number; push: number; hold: boolean; press: boolean };
/** Where a glider is on the course: d ahead of the shared progress, u to the right, h over `baseY`. */
type Place = { d: number; u: number; h: number; vu: number; vd: number; kick: number; bumpAt: number };
/** Something let go of: it keeps flying on its own for a while. */
type Loose = { object: Object3D; velocity: Vector3; spin: number; age: number };

const CENTER = 1.0;
/** Cruising speed along the course. */
const SPEED = 20;
const DECISION_TIME = 10;
const HOLD_TIME = 3;

/**
 * The hang-glider flight: from the hill through the canyon and the cave to the home in Dolné Otrokovce.
 * The course sets the pace: both move along it at a shared speed, and steer left and right, and down
 * (faster) or up (slower). The events come one after the other, each with a time limit.
 */
export class GlideFlight {
  private readonly scenery = new CanyonScenery();
  private readonly grandma = new BroomGrandma();
  private readonly hud: SkydiveHud;
  private readonly director = new PerspectiveCamera(68, 1, 0.1, 9000);
  private readonly directorLook = new Vector3();
  private readonly views = [new PerspectiveCamera(68, 1, 0.1, 9000), new PerspectiveCamera(68, 1, 0.1, 9000)];
  private readonly streaks = [new WindStreaks(), new WindStreaks()];
  private jumpers!: [Jumper, Jumper];
  private readonly gliders = [new HangGlider(jumperColors[0], '#f6d35b'), new HangGlider(jumperColors[1], '#f6f3ea')];
  /** The glider each one flies now, if any. */
  private wings: (HangGlider | null)[] = [this.gliders[0], this.gliders[1]];
  private readonly bra = new BraWing();
  private readonly handBra = miniBra();
  private readonly places: [Place, Place] = [
    { d: 0, u: -4, h: 0, vu: 0, vd: 0, kick: 0, bumpAt: 0 },
    { d: 0, u: 4, h: 0, vu: 0, vd: 0, kick: 0, bumpAt: 0 },
  ];
  private phase: Phase = 'hill';
  private pt = 0;
  private lastPt = 0;
  private clock = 0;
  /** The shared progress along the course, and its speed now. */
  private progress = STAND_S;
  private speed = 0;
  private split = 0;
  private splitTarget = 0;
  private lines: Line[] = [];
  private lineKey = 0;
  private menu: Menu | null = null;
  private menuNode: HTMLElement | null = null;
  private paused = false;
  private disposed = false;
  private finished = false;
  private devices_!: Devices;
  // The events.
  private holds = [0, 0];
  private handProgress = 0;
  private wind = 0;
  private windSide = 1;
  private loose: Loose[] = [];
  private hits = [0, 0];
  private caveHits = [0, 0];
  private grandmaHits = [0, 0];
  private collected = [0, 0];
  private readonly struck = new Set<string>();
  private grandmaActive = false;
  private grandmaAt = { s: 0, u: 0, h: 0 };
  private grandmaTarget: 0 | 1 = 0;
  private grandmaCommitted = false;
  private grandmaPassed = [false, false];
  private grandmaHitBy = [false, false];
  private caught = false;
  private togetherFrom = 0;
  private togetherY = 0;
  private cutIndex: 0 | 1 | null = null;
  private landY = 0;
  private landSink = 0;
  private flaring = 0;
  private landedAt = -1;
  private landDistance: number | null = null;
  private fallSpeed = 0;
  private readonly fallVelocity = new Vector3();
  private rescueAt = -1;
  private readonly rescueFrom = new Vector3();
  private readonly rescueSpot = new Vector3();
  private rescueAngle = 0;
  private rescueStep = -1;
  private rescueReply = 0;
  private grandmaLanded = false;
  private readonly grandmaVelocity = new Vector3();
  private beepAt = 0;
  private earned: string[] = [];
  private grannyQueue: GrannyLine[] = [];
  private grannyBusyUntil = 0;
  private readonly camPos = [new Vector3(), new Vector3()];
  private readonly camLook = [new Vector3(), new Vector3()];
  private readonly screenUp = [new Vector3(0, 0, 1), new Vector3(0, 0, 1)];
  /** Steps per frame: more than one only for testing during development. */
  turbo = 1;

  private constructor(
    private readonly world: World,
    private readonly devices: [DeviceId, DeviceId],
    private readonly root: HTMLElement,
    private readonly sounds: SkydiveSounds,
    private readonly done: (outcome: JumpOutcome) => void,
  ) {
    this.hud = new SkydiveHud(root, 1);
  }

  static async create(world: World, devices: [DeviceId, DeviceId], root: HTMLElement, sounds: SkydiveSounds, done: (outcome: JumpOutcome) => void) {
    const flight = new GlideFlight(world, devices, root, sounds, done);
    await flight.build();
    return flight;
  }

  private async build() {
    const models = await Promise.all([this.world.createDriver('patrik'), createMima(this.world.currentTheme === 'cartoon')]);
    this.jumpers = [new Jumper(0, models[0], jumperColors[0]), new Jumper(1, models[1], jumperColors[1])];
    const scene = this.scenery.scene;
    scene.add(this.grandma, ...this.streaks, this.handBra);
    for (const [i, jumper] of this.jumpers.entries()) {
      scene.add(jumper.root);
      jumper.model.setRucksack(false);
      jumper.root.add(this.gliders[i]);
      jumper.pose = 'carry';
    }
    this.handBra.visible = false;
    this.bra.position.y = 0.42;
    this.grandma.visible = false;
    this.placeOnHill(0);
    for (const jumper of this.jumpers) jumper.update(0);
    this.attachWings(0);
    const renderer = this.world.renderer;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1));
    const canvas = renderer.domElement;
    renderer.setSize(canvas.clientWidth, canvas.clientHeight, false);
    this.sounds.start();
    this.sounds.load([grannyHurry, grannyAbove, grannyBump, grannyBoy, grannyGirl, grannyBag, grannyHay]);
  }

  // ——— Helpers ———

  private key(i: 0 | 1) {
    return this.devices[i] === 'keyboard' ? 'E' : 'A';
  }

  private arrows(i: 0 | 1) {
    return this.devices[i] === 'keyboard' ? '← →' : '◀ ▶';
  }

  private other(i: 0 | 1): 0 | 1 {
    return i === 0 ? 1 : 0;
  }

  private at(t: number) {
    return this.lastPt < t && this.pt >= t;
  }

  private go(phase: Phase) {
    this.phase = phase;
    this.pt = 0;
    this.lastPt = -1;
  }

  private say(speaker: Speaker, text: string, seconds = 3.6) {
    this.lines = this.lines.filter((line) => line.speaker !== speaker);
    this.lines.push({ key: this.lineKey++, speaker, text, until: this.clock + seconds });
  }

  private input(i: 0 | 1): Control {
    const device = this.devices[i];
    const raw = this.devices_.input(device);
    return {
      steer: raw.steer,
      push: raw.throttle && !this.devices_.holding(device, 'confirm') ? 1 : raw.brake ? -1 : 0,
      hold: this.devices_.holding(device, 'confirm'),
      press: this.devices_.presses(device).confirm,
    };
  }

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

  private get grannyDone() {
    return this.grannyQueue.length === 0 && this.clock >= this.grannyBusyUntil;
  }

  /** Where glider i is along the course. */
  private sOf(i: 0 | 1) {
    return this.progress + this.places[i].d;
  }

  private mid() {
    return this.jumpers[0].position.clone().add(this.jumpers[1].position).multiplyScalar(0.5);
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
    const prompts: [string, string] = ['', ''];
    let center = '';
    this.hud.centerRing.hide();
    for (const half of this.hud.halves) half.ring.hide();
    if (this.phase !== 'tooLow') this.hud.setBanner('');

    switch (this.phase) {
      case 'hill':
        center = this.hill(dt);
        break;
      case 'run':
        this.run(dt);
        break;
      case 'warmup':
      case 'obstacles':
      case 'breakdown':
      case 'bra':
      case 'grandma':
      case 'approach':
      case 'cave':
      case 'wind':
      case 'snap':
        this.cruise(dt, prompts);
        break;
      case 'tooLow':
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

    this.split = Math.abs(this.split - this.splitTarget) < 0.01 ? this.splitTarget : MathUtils.damp(this.split, this.splitTarget, 3.2, dt);
    // Loose things fly off.
    for (const item of this.loose) {
      item.age += dt;
      item.velocity.y -= dt * 2;
      item.object.position.addScaledVector(item.velocity, dt);
      item.object.rotation.z += dt * item.spin;
      item.object.rotation.x += dt * item.spin * 0.6;
      if (item.object instanceof HangGlider || item.object instanceof BraWing) item.object.update(dt);
    }
    this.loose = this.loose.filter((item) => {
      if (item.age < 7) return true;
      item.object.removeFromParent();
      return false;
    });
    if (this.grandma.visible) this.grandma.update(dt);
    for (const jumper of this.jumpers) jumper.update(dt);
    this.attachWings(dt);
    this.scenery.update(dt, Math.max(this.sOf(0), this.sOf(1)));
    for (const [i, jumper] of this.jumpers.entries()) {
      const flying = this.speed > 1 && !['hay', 'results'].includes(this.phase);
      const inside = caveShare(this.sOf(i as 0 | 1), 20);
      this.streaks[i].update(dt, jumper.position, tangent(this.sOf(i as 0 | 1)).multiplyScalar(-SPEED * 0.6), flying ? 0.45 - inside * 0.33 : 0);
      this.scenery.lamps[i].position.copy(jumper.position).add(new Vector3(0, 1.2, 0)).addScaledVector(tangent(this.sOf(i as 0 | 1)), 2);
    }
    for (const i of [0, 1] as const) this.chase(i, dt);
    this.updateDirector(dt);
    this.updateHud(prompts, center);
    this.sounds.ambience(Math.min(1, this.speed / SPEED) * 0.75 + Math.abs(this.wind) * 0.04, 0);
  }

  // ——— The hill ———

  private placeOnHill(run: number) {
    for (const [i, jumper] of this.jumpers.entries()) {
      const p = this.places[i];
      const s = STAND_S + run;
      jumper.position.copy(point(s, p.u, HILL + CENTER));
      jumper.heading = headingAt(0);
    }
  }

  private hill(dt: number) {
    this.splitTarget = 0;
    this.speed = 0;
    this.placeOnHill(0);
    if (this.at(0.8)) this.say(0, lines.brakes, 3);
    if (this.at(3.6)) this.say(1, lines.pray, 3.8);
    let center = '';
    if (this.pt > 4) {
      for (const i of [0, 1] as const) {
        const holding = this.input(i).hold;
        this.holds[i] = MathUtils.clamp(this.holds[i] + (holding ? dt / 1.2 : -dt * 1.5), 0, 1);
      }
      const mark = (i: 0 | 1) => (this.holds[i] >= 1 ? '✔' : `${Math.round(this.holds[i] * 100)} %`);
      center = `Rozbehnite sa! Podržte obaja tlačidlo: ${JUMPERS[0].name} (${this.key(0)}) ${mark(0)} · ${JUMPERS[1].name} (${this.key(1)}) ${mark(1)}`;
      this.hud.centerRing.show('', 'Rozbeh', Math.min(this.holds[0], this.holds[1]));
      if ((this.holds[0] >= 1 && this.holds[1] >= 1) || this.pt > 30) {
        for (const jumper of this.jumpers) jumper.pose = 'run';
        this.go('run');
      }
    }
    return center;
  }

  /** The run down to the edge, the take-off, and the view splitting in two. */
  private run(dt: number) {
    const RUN = 2.3;
    if (this.pt < RUN) {
      const s = STAND_S + 0.5 * ((-STAND_S * 2) / (RUN * RUN)) * this.pt * this.pt;
      this.progress = s;
      this.speed = ((-STAND_S * 2) / (RUN * RUN)) * this.pt;
      for (const [i, jumper] of this.jumpers.entries()) {
        jumper.position.copy(point(s, this.places[i].u, HILL + CENTER));
        jumper.heading = headingAt(0);
      }
      return;
    }
    if (this.at(RUN)) {
      for (const [i, jumper] of this.jumpers.entries()) {
        jumper.pose = 'prone';
        const p = this.places[i];
        p.d = 0;
        p.h = HILL + CENTER - baseY(0);
      }
      this.progress = 0;
      this.sounds.whoosh();
      this.say(1, lines.takeoff, 2);
    }
    this.speed = MathUtils.damp(this.speed, SPEED, 1, dt);
    this.progress += this.speed * dt;
    this.splitTarget = this.pt > RUN + 0.8 ? 1 : 0;
    for (const i of [0, 1] as const) this.fly(i, dt, this.input(i), { settle: 0.9 });
    if (this.pt > RUN + 2.5) this.go('warmup');
  }

  // ——— Through the canyon and the cave ———

  /**
   * Moves glider i along the course: `control` from the player, or flown to `auto` by itself. Down is
   * faster and lower, up is slower and higher; with nothing pressed it settles back to the middle.
   */
  private fly(
    i: 0 | 1,
    dt: number,
    control: Control | null,
    { auto, scale = 1, sink = 0, settle = 0.12 }: { auto?: { d: number; u: number; h: number }; scale?: number; sink?: number; settle?: number } = {},
  ) {
    const p = this.places[i];
    const jumper = this.jumpers[i];
    let steer: number, push: number;
    if (control) {
      steer = control.steer * scale;
      push = control.push * scale;
    } else {
      const target = auto ?? { d: p.d, u: p.u, h: p.h };
      steer = MathUtils.clamp((target.u - p.u) * 0.3, -1, 1);
      push = MathUtils.clamp((target.d - p.d) * 0.25, -1, 1);
    }
    p.vu = MathUtils.damp(p.vu, steer * 9 + this.wind, 3, dt);
    p.u += (p.vu + p.kick) * dt;
    p.kick *= Math.exp(-3 * dt);
    p.vd = MathUtils.damp(p.vd, push * 6, 2.5, dt);
    p.d += p.vd * dt;
    if (Math.abs(push) < 0.1) p.d *= Math.exp(-0.12 * dt);
    if (control) {
      p.h += (push > 0 ? -push * 4.5 : -push * 3.4) * dt;
      if (Math.abs(push) < 0.1) p.h = MathUtils.damp(p.h, 0, settle, dt);
    } else if (auto) p.h = MathUtils.damp(p.h, auto.h, 0.9, dt);
    p.h -= sink * dt;
    p.d = MathUtils.clamp(p.d, -16, 16);
    // The walls, the floor and the cave's ceiling.
    const s = this.sOf(i);
    const b = bounds(s);
    if (Math.abs(p.u) > b.u) {
      const hard = Math.abs(p.vu) > 3;
      p.u = Math.sign(p.u) * b.u;
      p.vu *= -0.4;
      if (hard) this.bump(i, caveShare(s, 0) > 0.5);
    }
    if (p.h < b.low) p.h = b.low;
    if (p.h > b.high) {
      if (ceilingY(s) < Infinity && p.h > b.high + 0.3) this.bump(i, true);
      p.h = b.high;
    }
    this.placeGlider(i, steer, push);
    jumper.dizzy = Math.max(0, jumper.dizzy);
  }

  /** Puts glider i's pilot where its place says. */
  private placeGlider(i: 0 | 1, steer: number, push: number) {
    const p = this.places[i];
    const jumper = this.jumpers[i];
    const s = this.sOf(i);
    point(s, p.u, baseY(s) + p.h, jumper.position);
    jumper.heading = headingAt(s) - Math.atan2(p.vu - this.wind * 0.5, Math.max(6, this.speed)) * 0.8;
    jumper.steer = steer;
    jumper.push = push;
  }

  /** A knock against a wall or the ceiling. */
  private bump(i: 0 | 1, cave: boolean) {
    const p = this.places[i];
    if (this.clock < p.bumpAt) return;
    p.bumpAt = this.clock + 1.2;
    this.jumpers[i].dizzy = 0.6;
    this.sounds.bump();
    this.hits[i]++;
    if (cave) {
      this.caveHits[i]++;
      this.say(i, lines.echo, 2.4);
    }
  }

  /** The gliders and the bra over their pilots, swinging with them, and the hands on the bar. */
  private attachWings(dt: number) {
    for (const [i, jumper] of this.jumpers.entries()) {
      const wing = this.wings[i];
      const lean = jumper.lean;
      if (wing) {
        if (wing.parent !== jumper.root) jumper.root.add(wing);
        const flat = lean.flat;
        wing.position.set(0, MathUtils.lerp(0.95, 1.6, flat), MathUtils.lerp(-0.25, 0, flat));
        wing.quaternion.setFromEuler(new Euler(lean.pitch * 0.5 - (1 - flat) * 0.12, 0, lean.bank * 0.9, 'ZXY'));
        wing.speed = Math.min(1, this.speed / SPEED);
        wing.update(dt);
        wing.updateMatrix();
        if (jumper.pose === 'prone') {
          jumper.grip = [wing.bar[0].clone().setX(-0.36).applyMatrix4(wing.matrix), wing.bar[1].clone().setX(0.36).applyMatrix4(wing.matrix)];
        } else {
          // Carrying it: hands on the uprights of the A-frame.
          const upright = (k: 0 | 1) => new Vector3(0, 0, 0.25).lerp(wing.bar[k], 0.42).applyMatrix4(wing.matrix);
          jumper.grip = [upright(0), upright(1)];
        }
      } else if (jumper.pose === 'prone' || jumper.pose === 'carry' || jumper.pose === 'run') jumper.grip = null;
    }
    // The bra over Paťo swings like a canopy.
    const pato = this.jumpers[0];
    if (this.bra.parent === pato.root) {
      const lean = pato.lean;
      this.bra.quaternion.setFromEuler(new Euler(lean.pitch * 0.6, 0, lean.bank * 0.6, 'ZXY'));
      this.bra.update(dt);
    }
    // The small bra in Mima's hand.
    if (this.handBra.visible) {
      const hand = this.jumpers[1].model.skeleton.arms[0].hand.getWorldPosition(new Vector3());
      this.handBra.position.copy(hand);
      this.handBra.rotation.y = this.jumpers[1].heading;
    }
  }

  /** Lets a glider or the bra go: it keeps its place in the world and falls behind. */
  private letGo(object: Object3D, velocity: Vector3) {
    const at = object.getWorldPosition(new Vector3());
    const turn = object.getWorldQuaternion(new Quaternion());
    this.scenery.scene.add(object);
    object.position.copy(at);
    object.quaternion.copy(turn);
    this.loose.push({ object, velocity, spin: (Math.random() - 0.5) * 2, age: 0 });
  }

  private cruise(dt: number, prompts: [string, string]) {
    const phase = this.phase;
    this.speed = MathUtils.damp(this.speed, SPEED, 1, dt);
    this.progress += this.speed * dt;
    const S = this.progress;
    this.splitTarget = 1;
    let auto: [{ d: number; u: number; h: number } | null, { d: number; u: number; h: number } | null] = [null, null];
    const opts: [{ scale?: number; sink?: number }, { scale?: number; sink?: number }] = [{}, {}];

    if (phase === 'warmup') {
      for (const i of [0, 1] as const) prompts[i] = `${this.arrows(i)} zatáčanie · ↑ dole a rýchlejšie · ↓ hore a pomalšie · zbieraj ozdoby`;
      if (S >= MARKS.obstacles) this.go('obstacles');
    }

    if (phase === 'obstacles') {
      for (const i of [0, 1] as const) prompts[i] = 'Pozor na skaly a cencúle! Leť okolo, pod nimi alebo nad nimi.';
      if (this.at(0.4)) this.say(1, lines.obstacles, 2.2);
      if (S >= MARKS.breakdown) {
        this.gliders[0].torn = true;
        this.sounds.beep();
        this.handProgress = 0;
        this.go('breakdown');
      }
    }

    if (phase === 'breakdown') {
      opts[0] = { scale: 0.65, sink: 0.9 };
      this.jumpers[0].dizzy = Math.max(this.jumpers[0].dizzy, 0.15);
      if (this.at(0.3)) this.say(0, lines.clapping, 3.6);
      if (this.at(3.4)) this.say(1, lines.idea, 3);
      if (this.pt > 3.2) {
        const gap = this.jumpers[0].position.distanceTo(this.jumpers[1].position);
        const near = gap < 6.5;
        if (near && this.input(1).hold) this.handProgress += dt / 1.1;
        else this.handProgress = Math.max(0, this.handProgress - dt * (near ? 0.5 : 2));
        if (near) this.hud.halves[1].ring.show(this.key(1), 'Podaj mu niečo', this.handProgress);
        prompts[0] = near ? `Si pri Mime! Počkaj…` : 'Leť k Mime! Sleduj šípku.';
        prompts[1] = near ? '' : `Paťo k tebe letí. Keď bude pri tebe, podrž ${this.key(1)}.`;
        // They drift together by themselves after a while, so the flight goes on.
        if (!near && this.pt > 8) this.pull(0, 1, dt, 0.6);
        if (this.handProgress >= 1 || this.pt > 15) {
          this.handProgress = 0;
          this.go('bra');
        }
      } else prompts[0] = 'Rogalo sa trhá!';
    }

    if (phase === 'bra') {
      // Side by side, in one picture, for the handover.
      this.splitTarget = 0;
      auto = [{ d: 0, u: -3.4, h: 0 }, { d: 0, u: 3.4, h: 0.6 }];
      const mima = this.jumpers[1];
      mima.chestReach = MathUtils.smoothstep(this.pt, 0.2, 0.9) * (1 - MathUtils.smoothstep(this.pt, 1.5, 2.0));
      if (this.at(0.3)) this.say(1, lines.dontLook, 2.4);
      if (this.at(1.5)) this.handBra.visible = true;
      if (this.at(2.4)) {
        this.handBra.visible = false;
        const torn = this.gliders[0];
        this.wings[0] = null;
        this.letGo(torn, tangent(S).multiplyScalar(SPEED * 0.4).add(new Vector3(0, 3, 0)));
        const pato = this.jumpers[0];
        pato.root.add(this.bra);
        this.bra.inflate = 0;
        pato.pose = 'canopy';
        this.sounds.whump();
      }
      if (this.pt > 2.4) this.bra.inflate = Math.min(1, this.bra.inflate + dt * 1.4);
      if (this.at(3.0)) this.say(0, lines.isThatABra, 3);
      if (this.at(5.8)) this.say(1, lines.oversized, 3.6);
      if (this.at(9.0)) this.say(0, lines.fliesBetter, 2.8);
      if (this.pt > 9.5) this.startGrandma();
    }

    if (phase === 'grandma') {
      this.flyGrandma(dt);
      for (const i of [0, 1] as const) prompts[i] = this.grandmaActive && !this.grandmaPassed[i] ? 'Babka na metle letí zozadu! Uhni jej.' : '';
      // She flies on ahead until she is far away; the approach does not wait for her.
      if (S >= MARKS.approach) this.go('approach');
    }

    if (phase === 'approach') {
      // One picture: they line up and fly in, Paťo first.
      this.splitTarget = 0;
      auto = [{ d: 9, u: 0, h: 0 }, { d: -9, u: 0, h: 0 }];
      if (this.at(1.0)) this.say(0, lines.ladiesFirst, 2.8);
      if (this.at(3.6)) this.say(1, lines.thenFly, 2.8);
      if (S >= CAVE_START + 14) this.go('cave');
    }

    if (phase === 'cave') {
      for (const i of [0, 1] as const) prompts[i] = this.pt < 6 ? 'Uhýbaj sa stalaktitom, stalagmitom a netopierom!' : '';
      const batsOut = this.scenery.swarms[0].flying >= 0;
      if (batsOut && !this.cave.bats) {
        this.cave.bats = true;
        this.say(0, lines.bats, 3.4);
        this.cave.vampireAt = this.clock + 3.6;
      }
      if (this.cave.vampireAt > 0 && this.clock >= this.cave.vampireAt) {
        this.cave.vampireAt = 0;
        this.say(1, lines.vampire, 3.2);
      }
      if (!this.cave.light && S > MARKS.wind - 110) {
        this.cave.light = true;
        this.say(1, lines.light, 3.2);
      }
      if (S >= MARKS.wind) {
        this.windSide = Math.random() < 0.5 ? -1 : 1;
        this.go('wind');
      }
    }

    if (phase === 'wind') {
      const strength = MathUtils.smoothstep(this.pt, 0.3, 1.6) * (1 - MathUtils.smoothstep(S, MARKS.snap - 40, MARKS.snap));
      this.wind = this.windSide * 7 * strength;
      if (this.at(1.0)) this.say(0, lines.windAustria, 2.8);
      // Mima has to pull against the wind.
      if (this.at(3.6)) this.say(1, lines.windPull(this.windSide > 0 ? 'doľava' : 'doprava'), 3.2);
      for (const i of [0, 1] as const) prompts[i] = strength > 0.3 ? `Bočný vietor! Riaď ${this.windSide > 0 ? 'doľava ←' : 'doprava →'}.` : '';
      if (S >= MARKS.snap) {
        this.wind = 0;
        this.bra.snapped = true;
        this.sounds.beep();
        this.caught = false;
        this.go('snap');
      }
    }

    if (phase === 'snap') {
      opts[0] = { scale: 0.5, sink: 1.3 };
      this.jumpers[0].dizzy = Math.max(this.jumpers[0].dizzy, 0.12);
      if (this.at(0.2)) this.say(0, lines.again, 3.8);
      if (this.at(4.2)) this.say(0, lines.strapSnapped, 3);
      prompts[1] = 'Prileť k Paťovi, nech sa ťa chytí!';
      prompts[0] = 'Drž sa blízko Mimy!';
      const gap = this.jumpers[0].position.distanceTo(this.jumpers[1].position);
      if (this.pt > 6) this.pull(1, 0, dt, 0.5);
      if ((gap < 6 && this.pt > 4.4) || this.pt > 13) this.catchMima();
    }

    // After her part grandma just flies on ahead until she is gone.
    if (this.grandmaActive && phase !== 'grandma') {
      this.grandmaPassed = [true, true];
      this.flyGrandma(dt);
    }
    if (phase === 'bra' || phase === 'approach') {
      for (const i of [0, 1] as const) this.fly(i, dt, null, { auto: auto[i] ?? undefined });
    } else if (this.phase === phase) {
      for (const i of [0, 1] as const) this.fly(i, dt, this.input(i), opts[i]);
    } else {
      // The phase changed this frame: keep everyone moving.
      for (const i of [0, 1] as const) this.fly(i, dt, null);
    }
    if (!['breakdown', 'snap', 'bra'].includes(phase)) this.keepApart();
    this.checkHits();
  }

  private readonly cave = { bats: false, vampireAt: 0, light: false };

  /** Brings glider `mover` towards `to`, faster when far apart. */
  private pull(mover: 0 | 1, to: 0 | 1, dt: number, share: number) {
    const a = this.places[mover],
      b = this.places[to];
    const k = 1 - Math.exp(-share * 2 * dt);
    a.d += (b.d - a.d) * k;
    a.u += (b.u + (mover === 0 ? -2.5 : 2.5) - a.u) * k;
    a.h += (b.h - (mover === 0 ? 2.5 : -2.5) - a.h) * k;
  }

  /** Keeps the two wings from going through each other. */
  private keepApart() {
    const [a, b] = this.places;
    const ds = Math.abs(a.d - b.d),
      dh = Math.abs(a.h - b.h);
    const du = b.u - a.u;
    if (ds < 4.5 && dh < 2.2 && Math.abs(du) < 7) {
      const push = (7 - Math.abs(du)) / 2;
      const dir = du >= 0 ? 1 : -1;
      a.u -= dir * push * 0.5;
      b.u += dir * push * 0.5;
    }
  }

  /** Rocks, icicles, the cave's stones and bats, and baubles to collect. */
  private checkHits() {
    for (const i of [0, 1] as const) {
      if (this.phase === 'approach' || this.phase === 'bra') continue;
      const s = this.sOf(i);
      const p = this.places[i];
      const y = baseY(s) + p.h;
      for (const [k, o] of this.scenery.obstacles.entries()) {
        if (Math.abs(s - o.s) > o.rs + 1) continue;
        const id = `${i}:${k}`;
        if (this.struck.has(id)) continue;
        const base = baseY(o.s);
        if (Math.abs(p.u - o.u) < o.ru + 1.6 && y > base + o.h0 - 1 && y < base + o.h1 + 1) {
          this.struck.add(id);
          this.hitObstacle(i, o);
        }
      }
      for (const [k, swarm] of this.scenery.swarms.entries()) {
        if (swarm.flying < 0 || swarm.flying > 4.5) continue;
        const id = `${i}:bats${k}`;
        if (this.struck.has(id)) continue;
        for (let b = 0; b < swarm.bats.length; b++) {
          const at = swarm.place(b);
          if (Math.abs(at.x - s) < 1.6 && Math.abs(at.y - p.u) < 1.8 && Math.abs(at.z - p.h) < 1.6) {
            this.struck.add(id);
            this.jumpers[i].dizzy = 1;
            this.sounds.bump();
            this.hits[i]++;
            this.caveHits[i]++;
            this.say(i, lines.echo, 2.4);
            break;
          }
        }
      }
      for (const bauble of this.scenery.baubles) {
        if (bauble.taken || Math.abs(bauble.s - s) > 1.8) continue;
        if (Math.abs(bauble.u - p.u) < 2.3 && Math.abs(baseY(bauble.s) + bauble.h - y) < 2.2) {
          bauble.taken = true;
          this.collected[i]++;
          this.sounds.ding();
          if (this.collected[i] % 2 === 1) this.say(i, lines.baubleTaken[(this.collected[i] >> 1) % lines.baubleTaken.length], 2);
        }
      }
    }
  }

  private hitObstacle(i: 0 | 1, o: Obstacle) {
    const p = this.places[i];
    this.jumpers[i].dizzy = 1.1;
    p.kick = (p.u >= o.u ? 1 : -1) * 7;
    this.sounds.bump();
    this.hits[i]++;
    if (o.kind === 'cave') {
      this.caveHits[i]++;
      this.say(i, lines.echo, 2.4);
    } else {
      const say = o.kind === 'ice' ? lines.iceHit : lines.rockHit;
      this.say(i, say[this.hits[i] % say.length], 2.6);
    }
  }

  // ——— Grandma overtakes ———

  private startGrandma() {
    const S = this.progress;
    this.grandmaAt = { s: S - 70, u: (Math.random() < 0.5 ? -1 : 1) * 8, h: 4 };
    this.grandma.visible = true;
    this.grandma.bag.visible = false;
    this.grandmaActive = true;
    this.grandmaTarget = 0;
    this.grandmaCommitted = false;
    this.grandmaPassed = [false, false];
    this.grandmaHitBy = [false, false];
    this.grannyQueue = [];
    this.granny(lines.grandmaHurry, grannyHurry);
    this.go('grandma');
  }

  private flyGrandma(dt: number) {
    if (!this.grandmaActive) return;
    const ga = this.grandmaAt;
    ga.s += (this.speed + 15) * dt;
    const t = this.grandmaTarget;
    const target = this.places[t];
    const ahead = this.sOf(t) - ga.s;
    if (!this.grandmaPassed.every(Boolean)) {
      if (ahead < 24) this.grandmaCommitted = true;
      if (!this.grandmaCommitted) {
        ga.u += MathUtils.clamp(target.u - ga.u, -6 * dt, 6 * dt);
        ga.h += MathUtils.clamp(target.h - ga.h, -3 * dt, 3 * dt);
      }
      if (this.grandmaCommitted && ahead < -4) {
        this.grandmaPassed[t] = true;
        this.sounds.whoosh();
        if (t === 0) this.granny(lines.grandmaAbove, grannyAbove);
        this.grandmaCommitted = false;
        const next = this.other(t);
        if (!this.grandmaPassed[next]) this.grandmaTarget = next;
      }
    } else if (ga.s > this.progress + 220) {
      this.grandmaActive = false;
      this.grandma.visible = false;
    }
    this.grandma.shout = MathUtils.damp(this.grandma.shout, ahead > -10 && ahead < 40 ? 1 : 0, 4, dt);
    const b = bounds(ga.s);
    ga.u = MathUtils.clamp(ga.u, -b.u, b.u);
    point(ga.s, ga.u, baseY(ga.s) + ga.h - 0.9, this.grandma.position);
    this.grandma.rotation.y = headingAt(ga.s);
    this.grandma.lookAt2(this.jumpers[t].position);
    const body = this.grandma.position.clone().add(new Vector3(0, 0.9, 0));
    for (const jumper of this.jumpers) {
      if (this.grandmaHitBy[jumper.index]) continue;
      if (body.distanceTo(jumper.position) < 2.6) {
        this.grandmaHitBy[jumper.index] = true;
        this.grandmaHits[jumper.index]++;
        jumper.dizzy = 1.4;
        const p = this.places[jumper.index];
        p.kick = (p.u >= ga.u ? 1 : -1) * 8;
        this.sounds.bump();
        this.granny(lines.grandmaBump(jumper.index), grannyBump, { now: true });
      }
    }
  }

  // ——— Together on one glider ———

  private catchMima() {
    this.caught = true;
    this.bra.snapped = true;
    this.letGo(this.bra, tangent(this.progress).multiplyScalar(SPEED * 0.3).add(new Vector3(0, 4, 0)));
    this.jumpers[0].pose = 'hang';
    this.jumpers[0].dizzy = 0;
    this.sounds.bump();
    this.say(1, lines.tooHeavy, 3);
    this.togetherFrom = this.progress;
    this.togetherY = this.jumpers[1].position.y;
    this.go('tooLow');
  }

  private together(dt: number, prompts: [string, string]) {
    let center = '';
    this.splitTarget = 1;
    const decision = this.phase === 'decision';
    this.speed = MathUtils.damp(this.speed, decision ? 12 : 17, 1, dt);
    this.progress += this.speed * dt;
    // Down towards the valley floor: low, but still in the air when the time is up.
    const total = 15;
    const done = MathUtils.clamp(((decision ? 5 : 0) + this.pt) / total, 0, 1);
    const ground = floorY(this.sOf(1));
    const goal = ground + 7 + CENTER;
    const y = MathUtils.lerp(this.togetherY, goal, MathUtils.smoothstep(done, 0, 1));
    const mima = this.places[1];
    const control = this.input(1);
    this.fly(1, dt, { ...control, push: 0, steer: control.steer * 0.6 });
    mima.h = y - baseY(this.sOf(1));
    this.placeGlider(1, control.steer * 0.6, 0);
    this.hangPato();

    if (this.phase === 'tooLow') {
      this.hud.setBanner(lines.tooLow, true);
      if (this.clock > this.beepAt) {
        this.beepAt = this.clock + 0.45;
        this.sounds.beep();
      }
      if (this.at(1.2)) this.say(0, lines.oneMust, 3);
      if (this.at(3.6)) this.say(1, lines.knife, 3);
      if (this.pt > 5.5) {
        this.holds = [0, 0];
        this.go('decision');
      }
    }

    if (decision) {
      const left = DECISION_TIME - this.pt;
      this.hud.setTimer(Math.max(0, left));
      center = 'Kto sa pustí? Dohodnite sa!';
      if (this.clock > this.beepAt) {
        this.beepAt = this.clock + 1;
        this.sounds.beep();
      }
      for (const i of [0, 1] as const) {
        const holding = this.input(i).hold;
        this.holds[i] = MathUtils.clamp(this.holds[i] + (holding ? dt / HOLD_TIME : -dt * 0.6), 0, 1);
        this.hud.halves[i].ring.show(this.key(i), 'Pustím sa ja', this.holds[i]);
        prompts[i] = `Podrž ${this.key(i)}, ak sa pustíš ty`;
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

  /** Paťo hanging from the bar of Mima's glider. */
  private hangPato() {
    const mima = this.jumpers[1];
    const wing = this.wings[1];
    const pato = this.jumpers[0];
    mima.root.updateMatrixWorld(true);
    const bar = wing ? wing.localToWorld(new Vector3(0, -1.72, 0.95)) : mima.position.clone();
    pato.position.copy(bar).add(new Vector3(0, -1.25, 0));
    pato.heading = mima.heading;
    pato.steer = 0;
    pato.push = 0;
  }

  private cut(index: 0 | 1) {
    this.cutIndex = index;
    this.sounds.snip();
    const stay = this.other(index);
    const falling = this.jumpers[index];
    if (index === 1) {
      // Mima lets go of her glider: Paťo keeps it.
      const glider = this.gliders[1];
      this.wings = [glider, null];
      this.jumpers[0].root.add(glider);
      this.jumpers[0].pose = 'prone';
      this.places[0] = { ...this.places[1] };
    }
    falling.pose = 'flail';
    this.fallVelocity.copy(tangent(this.progress)).multiplyScalar(this.speed * 0.4);
    this.fallSpeed = 2;
    this.landY = this.jumpers[stay].position.y;
    const remaining = Math.max(30, TARGET_S - this.sOf(stay));
    this.landSink = (this.landY - CENTER) / (remaining / this.speed);
    this.go('cut');
  }

  // ——— After letting go: grandma's rescue and the landing at home ———

  private afterCut(dt: number, prompts: [string, string]) {
    const c = this.cutIndex!;
    const s = this.other(c);
    const falling = this.jumpers[c],
      stay = this.jumpers[s];
    if (this.landedAt < 0) {
      const control = this.input(s);
      const low = this.landY - CENTER < 6;
      if (low) {
        this.flaring = MathUtils.damp(this.flaring, control.hold ? 1 : 0, 6, dt);
        this.hud.halves[s].ring.show(this.key(s), 'Brzdi!', this.flaring);
        prompts[s] = `Tesne nad zemou podrž ${this.key(s)}!`;
      } else prompts[s] = `Leť k terču pred domom! ${this.arrows(s)} zatáčanie`;
      this.speed = MathUtils.damp(this.speed, 12 * (1 - 0.6 * this.flaring), 2, dt);
      this.progress += this.speed * dt;
      const sink = this.landSink * (1 + 0.35 * control.push) * (1 - 0.6 * this.flaring) * (this.speed / 12);
      this.landY = Math.max(CENTER, this.landY - sink * dt);
      this.fly(s, dt, { ...control, push: 0 });
      this.places[s].h = this.landY - baseY(this.sOf(s));
      this.placeGlider(s, control.steer, control.push);
      stay.flare = this.flaring;
      if (this.landY <= CENTER + 0.01) this.touchDown(s);
    }

    if (this.rescueAt < 0) {
      this.fallSpeed = Math.min(20, this.fallSpeed + dt * 9.8);
      falling.position.y = Math.max(4, falling.position.y - this.fallSpeed * dt);
      falling.position.addScaledVector(this.fallVelocity, dt);
      if (this.at(0.3)) this.say(c, 'Aaaaaa!', 1.8);
      if (this.at(0.4)) {
        const side = right(this.progress);
        this.grandma.position.copy(falling.position).addScaledVector(side, -30).add(new Vector3(0, -4, 0));
        this.grandma.visible = true;
        this.grandma.bag.visible = true;
        this.grandma.shout = 0;
      }
      if (this.pt > 0.4) {
        const meet = falling.position.clone().add(new Vector3(0, -this.fallSpeed * 0.3, 0));
        const to = meet.sub(this.grandma.position);
        this.grandma.position.addScaledVector(to.clone().normalize(), Math.min(to.length(), 50 * dt));
        this.grandma.rotation.y = Math.atan2(to.x, to.z);
        const seat = this.grandma.localToWorld(this.grandma.pillion.clone().add(new Vector3(0, CENTER, 0)));
        if (seat.distanceTo(falling.position) < 2.5 || this.pt > 2.6 || falling.position.y < 5) {
          this.rescueAt = this.clock;
          this.rescueFrom.copy(this.grandma.position);
          this.rescueSpot.copy(TARGET).addScaledVector(right(TARGET_S), -12).add(new Vector3(0, 0, -4));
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
      if (this.rescueStep === 0 && t > 1 && this.grannyDone) {
        this.rescueStep = 1;
        this.say(c, lines.rescueAngel, 3);
        this.rescueReply = this.clock + 3;
      }
      if (this.rescueStep === 1 && this.clock >= this.rescueReply) {
        this.rescueStep = 2;
        this.granny(lines.rescueRetired);
      }
      const span = 17;
      const u = Math.min(1, t / span);
      const radius0 = MathUtils.clamp(this.rescueFrom.clone().sub(this.rescueSpot).setY(0).length(), 10, 40);
      const radius = MathUtils.lerp(radius0, 0, u);
      const angle = this.rescueAngle + t * 0.45;
      const height = MathUtils.lerp(this.rescueFrom.y, 0.05, 1 - (1 - u) ** 1.6);
      const before = this.grandma.position.clone();
      this.grandma.position.set(this.rescueSpot.x + Math.sin(angle) * radius, height, this.rescueSpot.z + Math.cos(angle) * radius);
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

  private touchDown(i: 0 | 1) {
    const jumper = this.jumpers[i];
    this.landedAt = this.clock;
    this.speed = 0;
    jumper.pose = 'land';
    jumper.flare = 0;
    jumper.grip = null;
    const glider = this.wings[i];
    if (glider) {
      // The glider is put down beside them.
      this.wings[i] = null;
      this.scenery.scene.add(glider);
      glider.position.copy(jumper.position).addScaledVector(right(this.sOf(i)), 3).setY(1.75);
      glider.rotation.set(0, jumper.heading, 0.1);
    }
    this.sounds.bump();
    const p = this.places[i];
    const distance = Math.hypot(this.sOf(i) - TARGET_S, p.u);
    this.landDistance = distance;
    this.say(i, distance < 2.5 ? lines.landBullseye : distance < TARGET_RADIUS * 1.6 ? lines.landClose : lines.landFar, 4);
    if (distance < 2.5) this.sounds.ding();
  }

  // ——— Nobody let go: the haystack by the home ———

  private startHay() {
    this.cutIndex = null;
    for (const jumper of this.jumpers) jumper.pose = 'flail';
    this.say(0, 'Aaaaaa!', 2);
    this.say(1, 'Aaaaaa!', 2);
    this.go('hay');
  }

  private hay(dt: number) {
    const [p0, p1] = this.jumpers;
    const spot = this.scenery.haySpot;
    if (this.pt < 2.4) {
      this.progress += this.speed * dt;
      for (const jumper of this.jumpers) jumper.position.addScaledVector(tangent(this.progress), this.speed * dt).add(new Vector3(0, -6 * dt, 0));
      this.hud.setFade('#ffffff', MathUtils.smoothstep(this.pt, 1.0, 2.3));
      return;
    }
    if (this.at(2.4)) {
      this.sounds.crunch();
      this.speed = 0;
      for (const [i, jumper] of this.jumpers.entries()) {
        const wing = this.wings[i];
        if (wing) {
          this.wings[i] = null;
          this.scenery.scene.add(wing);
          wing.position.copy(spot).add(new Vector3(-6, 1.2, 3));
          wing.rotation.set(0.5, 0.8, 0.6);
        }
        jumper.grip = null;
        jumper.pose = 'hay';
        jumper.dizzy = 0;
      }
      p0.position.copy(spot).add(new Vector3(-0.8, 3.3, 0.4));
      p1.position.copy(spot).add(new Vector3(0.9, 3.1, -0.3));
      p0.heading = 0.4 + headingAt(TARGET_S) + Math.PI;
      p1.heading = -0.6 + headingAt(TARGET_S) + Math.PI;
      this.splitTarget = 0;
      this.split = 0;
      const back = tangent(TARGET_S).multiplyScalar(-1);
      this.director.position.copy(spot).addScaledVector(back, 8).add(new Vector3(2.5, 4.6, 0));
      this.directorLook.copy(spot).add(new Vector3(0, 3.4, 0));
    }
    this.hud.setFade('#ffffff', 1 - MathUtils.smoothstep(this.pt, 2.5, 3.8));
    if (this.at(4.6)) this.say(0, lines.hayAlive, 2.8);
    if (this.at(7.2)) this.say(1, lines.hayStink, 3);
    if (this.at(8.6)) {
      this.grandma.visible = true;
      this.grandma.bag.visible = true;
      const side = right(TARGET_S);
      this.grandma.position.copy(spot).addScaledVector(side, 26).add(new Vector3(0, 5, 0)).addScaledVector(tangent(TARGET_S), 8);
      this.grandmaVelocity.copy(side).multiplyScalar(-6.5);
    }
    if (this.pt > 8.6) {
      this.grandma.position.addScaledVector(this.grandmaVelocity, dt);
      this.grandma.rotation.y = Math.atan2(this.grandmaVelocity.x, this.grandmaVelocity.z);
      this.grandma.lookAt2(spot);
      this.grandma.shout = this.clock < this.grannyBusyUntil ? 1 : 0;
    }
    if (this.at(9.3)) this.granny(lines.hayGrandma, grannyHay);
    if (this.pt > 12 && this.grannyDone && !this.finished) this.showResults();
  }

  // ——— Cameras and drawing ———

  /** Player i's own camera: behind and a little above their glider, lower in the cave. */
  private chase(i: 0 | 1, dt: number) {
    // Hanging on, Paťo sees what Mima sees.
    const followed = this.phase === 'tooLow' || this.phase === 'decision' ? this.jumpers[1] : this.jumpers[i];
    const s = followed.index === i ? this.sOf(i) : this.sOf(followed.index);
    const forward = tangent(s);
    const at = followed.position;
    const cave = caveShare(s, 25);
    const want = new Vector3();
    const look = new Vector3();
    const fell = this.phase === 'cut' && this.cutIndex === i;
    if (fell) {
      want.copy(at).addScaledVector(forward, -6).add(new Vector3(0, 5, 0));
      look.copy(at);
    } else if (this.phase === 'hay') {
      want.copy(this.director.position);
      look.copy(this.directorLook);
    } else {
      const back = MathUtils.lerp(10.5, 7.5, cave);
      const lift = MathUtils.lerp(3.8, 2.0, cave);
      want.copy(at).addScaledVector(forward, -back).add(new Vector3(0, lift, 0));
      look.copy(at).addScaledVector(forward, 16).add(new Vector3(0, MathUtils.lerp(0.6, 0.8, cave), 0));
      // Under the cave's ceiling, and over the ground at the end.
      const ceiling = ceilingY(s - back);
      if (ceiling < Infinity) want.y = Math.min(want.y, ceiling - 1);
      want.y = Math.max(want.y, floorY(s - back) + 1.2);
    }
    const pos = this.camPos[i],
      aim = this.camLook[i];
    if (pos.lengthSq() === 0) {
      pos.copy(want);
      aim.copy(look);
    } else {
      pos.lerp(want, 1 - Math.exp(-5 * dt));
      aim.lerp(look, 1 - Math.exp(-7 * dt));
    }
    const camera = this.jumpers[i].camera;
    camera.position.copy(pos);
    camera.lookAt(aim);
  }

  private updateDirector(dt: number) {
    const k = 1 - Math.exp(-3 * dt);
    if (this.phase === 'hill' || (this.phase === 'run' && this.pt < 1.2)) {
      point(STAND_S - 13, 3, HILL + 4.4, this.director.position);
      point(STAND_S + 40, 0, HILL - 9, this.directorLook);
    } else if (this.phase === 'run' || this.phase === 'warmup') {
      const mid = this.mid();
      const forward = tangent(this.progress);
      const want = mid.clone().addScaledVector(forward, -14).add(new Vector3(0, 5, 0));
      this.director.position.lerp(want, k);
      this.directorLook.lerp(mid.clone().addScaledVector(forward, 10), k * 1.5);
    } else if (this.phase === 'bra') {
      const mid = this.mid();
      const forward = tangent(this.progress);
      const want = mid.clone().addScaledVector(forward, 13).add(new Vector3(0, 2.6, 0));
      this.director.position.lerp(want, this.pt < 0.1 ? 1 : k * 2);
      this.directorLook.copy(mid).add(new Vector3(0, 1.9, 0));
    } else if (this.phase === 'approach') {
      const mima = this.jumpers[1].position;
      const forward = tangent(this.progress);
      const want = mima.clone().addScaledVector(forward, -16).add(new Vector3(0, 5.5, 0));
      if (this.pt < 0.1) this.director.position.copy(this.jumpers[1].camera.position);
      this.director.position.lerp(want, k);
      this.directorLook.lerp(this.jumpers[0].position.clone().addScaledVector(forward, 18), k * 2);
    } else if (this.phase === 'hay' && this.split === 0) {
      return this.director.lookAt(this.directorLook);
    } else {
      // Between shots: stay where the players' views are, so a merge starts from there.
      this.director.position.lerp(this.jumpers[0].camera.position.clone().lerp(this.jumpers[1].camera.position, 0.5), k);
      this.directorLook.lerp(this.mid(), k);
    }
    this.director.lookAt(this.directorLook);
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
        const own = this.jumpers[i].camera;
        view.position.copy(this.director.position).lerp(own.position, this.split);
        view.quaternion.copy(this.director.quaternion).slerp(own.quaternion, this.split);
        const look = new Vector3();
        own.getWorldDirection(look).setY(0);
        if (look.lengthSq() > 1e-6) this.screenUp[i].copy(look.normalize());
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
      camera.near = 0.1;
      camera.updateProjectionMatrix();
      renderer.setViewport(view.x, 0, view.w, height);
      renderer.setScissor(view.x, 0, view.w, height);
      this.scenery.prepare(camera.position, view.focus, camera.position.z);
      renderer.render(this.scenery.scene, camera);
    }
    renderer.setScissorTest(false);
    this.placeBubbles(views, height);
    for (const half of this.hud.halves) half.cloud.style.opacity = '0';
  }

  private anchor(speaker: Speaker): Vector3 | null {
    if (typeof speaker === 'number') return this.jumpers[speaker].head.add(new Vector3(0, 0.45, 0));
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
          const projected = anchor.clone().project(view.camera);
          if (projected.z < 1) {
            x = MathUtils.clamp(view.x + ((projected.x + 1) / 2) * view.w, view.x + 20, view.x + view.w - 20);
            y = MathUtils.clamp(((1 - projected.y) / 2) * height - 6, 150, height - 40);
          }
        }
        this.hud.bubble(`${line.key}:${view.index}`, line.speaker, line.text, x, y, view.x, view.x + view.w);
      }
    }
    this.hud.endBubbles();
  }

  /** Where the arrow in player i's corner points: the partner during the tasks, else home. */
  private goal(i: 0 | 1) {
    const partner = (this.phase === 'breakdown' && this.pt > 3.2 && i === 0) || (this.phase === 'snap' && i === 1);
    return { partner, at: partner ? this.jumpers[this.other(i)].position.clone() : TARGET.clone() };
  }

  private updateHud(prompts: [string, string], center: string) {
    this.hud.setSplit(this.split);
    this.hud.setCenterPrompt(center);
    for (const i of [0, 1] as const) {
      const jumper = this.jumpers[i];
      const { partner, at } = this.goal(i);
      const to = at.sub(jumper.position).setY(0);
      const distance = to.length();
      const look = this.screenUp[i];
      const bearing = Math.atan2(look.x, look.z) - Math.atan2(to.x, to.z);
      const flying = !['hill', 'run', 'hay', 'results'].includes(this.phase) && !(this.phase === 'cut' && this.cutIndex === i) && this.landedAt < 0;
      const danger = this.phase === 'tooLow' || this.phase === 'decision' || (this.phase === 'cut' && this.cutIndex === i && this.rescueAt < 0);
      const label = partner
        ? `${JUMPERS[this.other(i)].name} ${Math.round(distance)} m`
        : distance > 1000
          ? `domov ${(distance / 1000).toLocaleString('sk-SK', { maximumFractionDigits: 1 })} km`
          : `domov ${Math.round(distance)} m`;
      const ground = floorY(this.sOf(i));
      this.hud.halves[i].update(jumper.position.y - CENTER - ground, danger, flying ? bearing : null, label, prompts[i]);
      this.hud.halves[i].setViewHint('');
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
      story = 'Nikto sa nepustil, a tak ste padli obaja… do kopy sena pri dome. Babka sa ešte stále smeje.';
    } else {
      const other = names[this.other(c)];
      title = `${names[c]} ${g(c, 'sa obetoval', 'sa obetovala')}`;
      story = `${names[c]} ${g(c, 'sa pustil', 'sa pustila')}, aby ${other} ${g(this.other(c), 'doletel', 'doletela')} domov. Babka s maslom ${g(c, 'ho', 'ju')} chytila na metlu.`;
    }
    const rows: string[] = [];
    if (this.landDistance !== null) rows.push(`Pristátie: ${Math.round(this.landDistance)} m od stredu terča pred domom`);
    for (const i of [0, 1] as const) rows.push(`${names[i]}: ozdoby ${this.collected[i]} · nárazy ${this.hits[i]} · babka ${this.grandmaHits[i]}×`);
    const earn = (i: 0 | 1, id: string) => {
      const name = unlock((i === 0 ? 'patrik' : 'mima') as DriverId, id);
      if (name) this.earned.push(`${names[i]}: ${name}`);
    };
    if (c !== null) earn(c, 'glide-sacrifice');
    else for (const i of [0, 1] as const) earn(i, 'glide-hay');
    if (c !== null && this.landDistance !== null && this.landDistance < 2.5) earn(this.other(c), 'glide-bullseye');
    for (const i of [0, 1] as const) if (this.caveHits[i] === 0) earn(i, 'glide-cave');
    const text =
      `<p>${story}</p><ul class="sd-stats">${rows.map((row) => `<li>${row}</li>`).join('')}</ul>` +
      (this.earned.length ? `<p class="sd-earned">🏆 ${this.earned.join('<br>🏆 ')}</p>` : '');
    this.phase = 'results';
    const results: Menu = {
      title,
      text,
      focus: 0,
      items: [
        { label: 'Letieť znova', action: () => this.done('again') },
        { label: 'Koniec', action: () => this.done('exit') },
      ],
    };
    this.sounds.ding();
    this.openMenu({
      title: '🎁 Paťo a Mima, toto je váš darček!',
      className: 'sd-gift',
      text:
        `<p>Tento let bol len zahrievačka. Ten skutočný na vás čaká v Hurricane Factory Tatralandia.</p>` +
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
        { label: 'Letieť znova', action: () => this.done('again') },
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

