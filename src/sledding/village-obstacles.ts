import { CylinderGeometry, Group, MathUtils, Mesh, MeshStandardMaterial, Vector3, type Object3D } from 'three';
import type { Danger, Entity, RaceWorld } from '../versus/entities';
import type { Racer } from '../versus/racer';
import { trackSign } from '../versus/tracks';
import type { TeamDrive } from './dog-drive';
import type { DogTeam } from './dog-team';
import { SnowPuffs } from './hill-art';
import { COURSE, courseAt, sledCourse } from './sled-course';
import { SledPhysics } from './sled-physics';
import { awardStyle } from './style';
import {
  fenceSection,
  hen,
  henhouse,
  iceShard,
  laundry,
  linePole,
  neighbour,
  plough,
  postSign,
  ThinIce,
  yardFence,
  type LaundryKind,
} from './village-art';
import './village-obstacles.css';

/**
 * Five more twists of the dog run round the village (SANKOVACKA_PLAN.md, „Psie záprahy okolo dediny“):
 *
 * 1. „Sneh z odhŕňača“: on the last straight home the village plough comes the other way on the left half of the
 *    road, throwing a wave of snow onto the verge. Squeeze through on the right; the wave means snow in the face,
 *    the blade itself shoves the team aside.
 * 2. „Susedova sliepka“: past Pohľad 3 a hen bolts from a yard across the road. The lead dog goes after her:
 *    ↓ („Stoj!“) while the prompt is lit keeps the team in line, otherwise it follows her into the verge.
 * 3. „Šnúra s bielizňou“: after Pohľad 4 a washing line hangs across the street. ↓ at the prompt and the dogs
 *    duck; otherwise the lead dog comes out with a sheet (or grandad's underpants) over its head and runs blind.
 * 4. „Úzka ulička so skratkou“: at the bend by the bus stop a fenced lane runs along the inside of the corner,
 *    wide enough for one team. It is quicker; a second team that follows into it gets stuck behind the first.
 * 5. „Kaluž pri družstve“: by the farm cooperative after Pohľad 3, a frozen puddle. Its edge holds, its middle
 *    cracks under the dogs and breaks under a sled: a splash, „Brrr!“, the dogs stop to shake themselves off.
 *
 * Everything is placed by world coordinates, resolved onto the course at race start. ./dog-run.ts owns it.
 */

/** What this needs of a team in ./dog-run.ts. */
export type VillageTeam = { racer: Racer; drive: TeamDrive; team: DogTeam | null };

type XZ = [number, number];

/** The plough sets off from here (a little before Harry's) towards the racers… */
const PLOUGH_FROM: XZ = [-18.0, 19.2];
/** …and turns off the road here, after the sausage cart. */
const PLOUGH_TO: XZ = [66.9, 59.5];
/** It sets off once a racer passes this, past the bend. */
const PLOUGH_TRIGGER: XZ = [86.5, 69.6];
const PLOUGH_SPEED = 4.6;
/** The plough's line: this far left of the middle (in the racers' direction), its blade this wide. */
const PLOUGH_LANE = 1.05;
const BLADE_HALF = 1.55;
/** The hen's yard, on the right past Pohľad 3, and the washing line after Pohľad 4. */
const HEN_SPOT: XZ = [262.7, 62.6];
const LINE_SPOT: XZ = [175.7, 10.2];
/** The narrow lane along the inside of the bend by the bus stop. */
const LANE_FROM: XZ = [119.7, 73.0];
const LANE_TO: XZ = [95.3, 77.6];
/** The lane's width (to its fence), and how much quicker it is than the road. */
const LANE_WIDTH = 1.5;
const LANE_GAIN = 0.4;
/** The frozen puddle by the cooperative: centre, and its lane offset from there. */
const PUDDLE_SPOT: XZ = [319.2, 113.4];
const PUDDLE_LANE = -0.55;
const PUDDLE_ALONG = 5.2;
const PUDDLE_ACROSS = 2.5;
/** Within this (0–1 of the ellipse) the ice breaks under a sled. */
const PUDDLE_WEAK = 0.56;

type Hint = { text: string; key: string; hot: boolean; priority: number };

/** Each racer's own dealings with the five twists. */
type State = {
  v: VillageTeam;
  met: Set<string>;
  brakeWas: boolean;
  /** ↓ pressed this frame (a fresh press) or held. */
  brakeTap: boolean;
  brakeHeld: boolean;
  hint: Hint | null;
  prompt: Prompt | null;
  // The hen.
  henStart: number;
  henChase: number;
  henOk: boolean;
  // The washing line.
  ducked: boolean;
  duck: number;
  blind: number;
  blindPhase: number;
  blindItem: Group | null;
  blindKind: LaundryKind | null;
  // The narrow lane.
  inLane: boolean | null;
  jammed: boolean;
  // The puddle.
  onIce: boolean;
  iceMiddle: boolean;
  broke: boolean;
  crackClock: number;
  shake: number;
  // The plough.
  ploughWave: boolean;
  ploughHit: boolean;
  /** For the computer: whether it gets the timing right / sees the thin ice. */
  botSkill: number;
};

/** A danger for the computer driver, as a race entity that lives as long as the run. */
class Watch implements Entity {
  alive = true;
  constructor(readonly danger: (racer: Racer) => Danger | null) {}
  update() {
    return this.alive;
  }
  dispose() {
    this.alive = false;
  }
}

const pick = <T>(list: readonly T[]) => list[Math.floor(Math.random() * list.length)];
const dogNames = { raya: 'Raya', ela: 'Ela', penny: 'Penny' } as const;

export class VillageObstacles {
  readonly group = new Group();
  private readonly states: State[];
  private readonly sign: number;
  private readonly puffs = new SnowPuffs(320);
  private readonly watches: Watch[] = [];
  private time = 0;

  private readonly ploughState: ReturnType<VillageObstacles['buildPlough']>;
  private readonly henState: ReturnType<VillageObstacles['buildHen']>;
  private readonly line: ReturnType<VillageObstacles['buildLine']>;
  private readonly lane: ReturnType<VillageObstacles['buildLane']>;
  private readonly puddle: ReturnType<VillageObstacles['buildPuddle']>;

  constructor(
    private readonly world: RaceWorld,
    private readonly root: HTMLElement,
    teams: readonly VillageTeam[],
  ) {
    this.sign = trackSign(world.track);
    this.states = teams.map((v) => ({
      v,
      met: new Set<string>(),
      brakeWas: false,
      brakeTap: false,
      brakeHeld: false,
      hint: null,
      prompt: null,
      henStart: -1,
      henChase: 0,
      henOk: false,
      ducked: false,
      duck: 0,
      blind: 0,
      blindPhase: Math.random() * 6,
      blindItem: null,
      blindKind: null,
      inLane: null,
      jammed: false,
      onIce: false,
      iceMiddle: false,
      broke: false,
      crackClock: 0,
      shake: 0,
      ploughWave: false,
      ploughHit: false,
      botSkill: Math.random(),
    }));
    this.group.add(this.puffs.mesh);
    this.ploughState = this.buildPlough();
    this.henState = this.buildHen();
    this.line = this.buildLine();
    this.lane = this.buildLane();
    this.puddle = this.buildPuddle();
    this.group.traverse((node) => {
      if (node instanceof Mesh) node.receiveShadow = true;
    });
  }

  // ---------------------------------------------------------------- Helpers

  /** Course distance of a world spot on the dog run. */
  private at([x, z]: XZ) {
    return courseAt(x, z, COURSE.turn, COURSE.home);
  }

  /** A lane `across` metres to the left (+) or right (−) of the direction of the run. */
  private left(across: number) {
    return this.sign * across;
  }

  private hw(at: number) {
    return sledCourse.halfWidth(at);
  }

  /** Puts `object` on the road at (`at`, `lane`), its +Z along the run (or against it with `back`). */
  private put(object: Object3D, at: number, lane: number, lift = 0, turn = 0) {
    const point = sledCourse.coord(at, lane, lift);
    object.position.copy(point.position);
    object.rotation.y = point.yaw + (this.sign < 0 ? Math.PI : 0) + turn;
    return object;
  }

  private ahead(at: number, from: number) {
    return (at - from) * this.sign;
  }

  private watch(danger: (racer: Racer) => Danger | null) {
    const entity = new Watch(danger);
    this.watches.push(entity);
    this.world.spawn(entity);
  }

  private state(racer: Racer) {
    return this.states.find((s) => s.v.racer === racer);
  }

  private running(s: State) {
    return s.v.drive.phase === 'running';
  }

  private lead(s: State) {
    const kart = s.v.racer.kart;
    return s.v.team?.leadSpot ?? { at: kart.at + kart.sign * 3.2, lane: kart.lane };
  }

  private hintFor(s: State, hint: Hint) {
    if (!s.hint || hint.priority > s.hint.priority) s.hint = hint;
  }

  private keyDown(s: State) {
    return s.v.racer.device === 'keyboard' ? '↓' : 'LT';
  }

  /** Every dog holder of a team (the model groups straight under the team's group). */
  private dogs(s: State) {
    return (s.v.team?.group.children ?? []).filter((child): child is Group => child instanceof Group);
  }

  /** Bits of a bubble's text: the lead dog's name. */
  private dog(s: State) {
    return dogNames[s.v.drive.lead];
  }

  /** Points of the shortcut and the sausages-like spots the computer should drive for. */
  pickups() {
    const { from } = this.lane;
    if (from === null) return [];
    const q = this.lane.side;
    return [
      { at: from - this.sign * 5, lane: q * (this.hw(from) - 0.9) },
      { at: from + this.sign * 1.5, lane: q * (this.hw(from) - 0.85) },
    ];
  }

  update(dt: number) {
    this.time += dt;
    for (const s of this.states) {
      const sled = s.v.racer.kart instanceof SledPhysics ? s.v.racer.kart : null;
      const held = !s.v.racer.isBot && !!sled?.rawInput.brake;
      s.brakeTap = held && !s.brakeWas;
      s.brakeHeld = held;
      s.brakeWas = held;
      s.hint = null;
    }
    this.updatePlough(dt);
    this.updateHen(dt);
    this.updateLine(dt);
    this.updateLane(dt);
    this.updatePuddle(dt);
    this.updateDogs(dt);
    this.puffs.update(dt);
    for (const s of this.states) {
      if (s.v.racer.isBot) continue;
      if (!s.prompt && s.v.drive.phase !== 'sled') s.prompt = Prompt.attach(this.root, s.v.racer);
      s.prompt?.show(s.hint, s.blind > 0 ? s.blindKind : null);
    }
  }

  /** Ducking, shaking off water: what the dogs do on top of their running (./dog-team.ts sets their place first). */
  private updateDogs(dt: number) {
    for (const s of this.states) {
      s.duck = Math.max(0, s.duck - dt);
      s.shake = Math.max(0, s.shake - dt);
      const squash = s.duck > 0 ? Math.sin(Math.min(1, s.duck / 0.9) * Math.PI) : 0;
      for (const [i, dog] of this.dogs(s).entries()) {
        dog.scale.set(1 + squash * 0.12, 1 - squash * 0.42, 1 + squash * 0.1);
        dog.rotation.z = s.shake > 0 ? Math.sin(this.time * 46 + i) * 0.32 * Math.min(1, s.shake) : 0;
      }
      if (s.blind > 0) {
        s.blind = Math.max(0, s.blind - dt);
        if (s.blind === 0) this.endBlind(s);
      }
    }
  }

  // ---------------------------------------------------------------- 1. The snow plough

  private buildPlough() {
    const from = this.at(PLOUGH_FROM);
    const to = this.at(PLOUGH_TO);
    const trigger = this.at(PLOUGH_TRIGGER);
    const model = plough();
    const parked = this.left(this.hw(from) + 2.8);
    this.group.add(model.group);
    const sign = this.sign;
    const self = {
      model,
      from,
      to,
      trigger,
      at: from,
      lane: parked,
      parked,
      state: 'parked' as 'parked' | 'out' | 'leaving' | 'gone',
      clock: 0,
      sprayClock: 0,
      said: false,
    };
    this.place(self);
    // The computer steers round the blade and the wave in front of it.
    this.watch((racer) => {
      if (self.state !== 'out' || this.ahead(self.at, racer.kart.at) < -2) return null;
      return { at: self.at - sign * 2.2, lane: self.lane + this.left(0.45), halfAlong: 4.2, halfAcross: BLADE_HALF + 0.5 };
    });
    return self;
  }

  private place(p: VillageObstacles['ploughState']) {
    this.put(p.model.group, p.at, p.lane, 0.04, Math.PI);
  }

  private updatePlough(dt: number) {
    const p = this.ploughState;
    const sign = this.sign;
    p.clock += dt;
    const racers = this.states.map((s) => s.v.racer);
    switch (p.state) {
      case 'parked': {
        const go = this.states.some(
          (s) => this.running(s) && !s.met.has('plough') && this.ahead(s.v.racer.kart.at, p.trigger) >= 0 && this.ahead(p.from, s.v.racer.kart.at) > 30,
        );
        if (go) {
          p.state = 'out';
          p.clock = 0;
          p.said = false;
          this.world.sayAt(p.model.driver.group, pick(['Pozor, odhŕňam! 🚜', 'Uhnite, idem s pluhom!', 'Kto nemá kde byť, nech je vpravo!']), 2.4, 1.9);
          this.world.sound('honk');
        }
        break;
      }
      case 'out': {
        p.at -= sign * PLOUGH_SPEED * dt;
        p.lane = MathUtils.lerp(p.parked, this.left(PLOUGH_LANE), MathUtils.smoothstep(p.clock, 0, 1.8));
        if (this.ahead(p.at, p.to) <= 0) {
          p.state = 'leaving';
          p.clock = 0;
        }
        break;
      }
      case 'leaving': {
        p.at -= sign * PLOUGH_SPEED * 0.7 * dt;
        p.lane = MathUtils.lerp(this.left(PLOUGH_LANE), this.left(this.hw(p.at) + 6), MathUtils.smoothstep(p.clock, 0, 2.6));
        if (p.clock > 2.8) {
          p.state = 'gone';
          p.clock = 0;
          p.model.group.visible = false;
        }
        break;
      }
      case 'gone': {
        // Back to its side street once nobody is looking (nobody on the straight).
        const near = racers.some((r) => r.kart.at > p.to - 30 * sign && r.kart.at < p.from + 15 * sign);
        if (p.clock > 4 && !near) {
          p.state = 'parked';
          p.at = p.from;
          p.lane = p.parked;
          p.model.group.visible = true;
        }
        break;
      }
    }
    const moving = p.state === 'out' || p.state === 'leaving';
    this.place(p);
    if (p.state === 'leaving') p.model.group.rotation.y -= sign * 0.5 * MathUtils.smoothstep(p.clock, 0, 1.2);
    p.model.body.position.y = p.model.rig.animate(this.time, moving ? PLOUGH_SPEED : 0, 0) + (moving ? Math.sin(this.time * 17) * 0.012 : 0);
    for (const wheel of p.model.rig.wheels) wheel.rotation.x += ((moving ? PLOUGH_SPEED : 0) * dt) / p.model.rig.wheelRadius;
    const beacon = (p.model.beacon.material as MeshStandardMaterial);
    beacon.emissiveIntensity = Math.sin(this.time * 11) > 0 ? 2.6 : 0.25;
    p.model.pile.visible = p.state !== 'parked';

    // The wave of snow off the blade's left end onto the verge.
    if (p.state === 'out') {
      p.sprayClock += dt;
      const throwEnd = sledCourse.coord(p.at - sign * 2.4, p.lane + this.left(BLADE_HALF), 0.7);
      const out = throwEnd.side.clone().multiplyScalar(sign * 4.5).add(throwEnd.tangent.clone().multiplyScalar(-sign * 2.2));
      out.y = 3.2;
      while (p.sprayClock > 1 / 40) {
        p.sprayClock -= 1 / 40;
        this.puffs.burst(throwEnd.position, out, 1, 2.2, 0.12, 0.9);
      }
      if (Math.random() < dt * 12) {
        const front = sledCourse.coord(p.at - sign * 3.1, p.lane + this.left((Math.random() - 0.5) * 2.4), 0.3);
        this.puffs.burst(front.position, new Vector3(0, 1.6, 0).addScaledVector(front.tangent, -sign * 2.5), 2, 1.4, 0.09, 0.7);
      }
    }

    for (const s of this.states) {
      if (!this.running(s)) continue;
      const racer = s.v.racer;
      const kart = racer.kart;
      if (s.met.has('plough')) continue;
      if (p.state !== 'out') {
        if (p.state !== 'parked' && this.ahead(kart.at, p.at) > 3) s.met.add('plough');
        continue;
      }
      const toPlough = this.ahead(p.at, kart.at);
      if (toPlough < -3) {
        s.met.add('plough');
        if (!s.ploughWave && !s.ploughHit) {
          awardStyle(racer.index, 8, 'Okolo pluhu! 🚜');
          this.world.say(racer, 'Prešmykli sme sa! 😎', 1.4);
        }
        continue;
      }
      if (toPlough < 55 && !s.ploughHit) this.hintFor(s, { text: '🚜 Odhŕňač oproti! Uhni', key: racer.device === 'keyboard' ? '→ vpravo' : 'páčka → vpravo', hot: toPlough < 26, priority: 2 });
      // The wave: a cloud of snow ahead of the blade and over the left of the road.
      const lead = this.lead(s);
      const inWave = (at: number, lane: number) => {
        const d = this.ahead(p.at, at);
        const across = (lane - p.lane) * sign;
        return d > 1.8 && d < 5.6 && across > -BLADE_HALF + 0.2 && across < BLADE_HALF + 3;
      };
      const inBlade = (at: number, lane: number, half: number) => {
        const d = this.ahead(p.at, at);
        return d > -2.2 && d < 2.9 && Math.abs(lane - p.lane) < BLADE_HALF + half;
      };
      if (!s.ploughWave && (inWave(kart.at, kart.lane) || inWave(lead.at, lead.lane))) {
        s.ploughWave = true;
        kart.speed *= 0.7;
        kart.stunned = Math.max(kart.stunned, 1.4);
        this.world.screen(racer, 'snow', 2);
        this.world.sound('splat', racer);
        this.world.say(racer, pick(['Brrr, sneh za golierom! ❄️', 'Fuj! Psy sú celé biele! ❄️', 'Pfff… vidím len sneh! ❄️']), 1.8);
        const at = sledCourse.coord(lead.at, lead.lane, 0.6).position;
        this.puffs.burst(at, new Vector3(0, 2.5, 0), 26, 3, 0.11, 1);
      }
      if (!s.ploughHit && (inBlade(kart.at, kart.lane, racer.halfWidth) || inBlade(lead.at, lead.lane, 0.45))) {
        s.ploughHit = true;
        if (kart.bump()) {
          racer.crashes++;
          racer.rig.shake = 0.5;
        }
        // The blade shoves the team over to the free side.
        kart.lane = kart.clampLane(kart.at, p.lane - this.left(BLADE_HALF + racer.halfWidth + 0.25));
        kart.slide = 0;
        s.v.drive.stopped = Math.max(s.v.drive.stopped, 0.5);
        this.world.sound('hit', racer);
        this.world.say(racer, 'Bum! Pluh nás odhrnul aj so psami! 😵', 2);
        this.world.sayAt(p.model.driver.group, 'Veď som trúbil!', 1.6, 1.9);
      }
    }
  }

  // ---------------------------------------------------------------- 2. The neighbour's hen

  private buildHen() {
    const at = this.at(HEN_SPOT);
    const hw = this.hw(at);
    const yardSide = -1;
    const model = hen();
    model.group.scale.setScalar(1.25);
    this.group.add(model.group);
    // The yard: its gate open in the garden fence, the henhouse behind, the neighbour at the gate.
    const fence = this.put(yardFence(3.2), at, this.left(yardSide * (hw + 1.25)));
    this.group.add(fence);
    const coop = this.put(henhouse(), at - this.sign * 2.5, this.left(yardSide * (hw + 3.4)), 0, (yardSide * Math.PI) / 2);
    this.group.add(coop);
    const lady = neighbour();
    this.put(lady.group, at - this.sign * 1.3, this.left(yardSide * (hw + 1.6)), 0, (-yardSide * Math.PI) / 2 * this.sign);
    this.group.add(lady.group);
    // The hen runs between her yard (A) and the far verge a little further on (B), and back.
    const spotA = { at, lane: this.left(yardSide * (hw + 2.2)) };
    const spotB = { at: at + this.sign * 9, lane: this.left(-yardSide * (hw + 1.8)) };
    const self = {
      model,
      lady,
      at,
      from: spotA,
      to: spotB,
      pos: { ...spotA },
      state: 'idle' as 'idle' | 'run',
      t: 0,
      flap: 0,
      yaw: 0,
    };
    return self;
  }

  private updateHen(dt: number) {
    const h = this.henState;
    const sign = this.sign;
    h.flap = Math.max(0, h.flap - dt);
    let speed = 0;
    if (h.state === 'run') {
      h.t += dt / 1.9;
      const t = MathUtils.smootherstep(Math.min(1, h.t), 0, 1);
      const before = { ...h.pos };
      h.pos.at = MathUtils.lerp(h.from.at, h.to.at, t);
      h.pos.lane = MathUtils.lerp(h.from.lane, h.to.lane, t);
      const a = sledCourse.coord(before.at, before.lane).position;
      const b = sledCourse.coord(h.pos.at, h.pos.lane).position;
      speed = a.distanceTo(b) / Math.max(dt, 1e-3);
      if (speed > 0.05) h.yaw = Math.atan2(b.x - a.x, b.z - a.z);
      if (h.t >= 1) {
        h.state = 'idle';
        [h.from, h.to] = [h.to, h.from];
      }
    }
    const point = sledCourse.coord(h.pos.at, h.pos.lane, 0);
    h.model.group.position.copy(point.position);
    h.model.group.rotation.y = h.yaw;
    const running = h.state === 'run';
    // Running flat out, wings going; idle, pecking about.
    h.model.body.position.y = running ? Math.abs(Math.sin(this.time * 22)) * 0.06 : 0;
    h.model.body.rotation.x = running ? 0.35 : Math.max(0, Math.sin(this.time * 3.1)) ** 6 * 0.6;
    for (const [i, leg] of h.model.legs.entries()) leg.rotation.x = running ? Math.sin(this.time * 22 + i * Math.PI) * 0.9 : 0;
    const flapping = running || h.flap > 0;
    for (const [i, wing] of h.model.wings.entries()) wing.rotation.z = flapping ? (i ? -1 : 1) * (0.3 + Math.sin(this.time * 30) * 0.5) : 0;
    h.lady.arm.rotation.x = Math.sin(this.time * 9) * (h.flap > 0 ? 1.2 : 0) - (h.flap > 0 ? 1.6 : 0);
    if (running && Math.random() < dt * 8) this.puffs.burst(point.position.clone().setY(point.position.y + 0.4), new Vector3(0, 1.2, 0), 1, 1.5, 0.04, 1.2);

    for (const s of this.states) {
      if (!this.running(s)) continue;
      const racer = s.v.racer;
      const drive = s.v.drive;
      const lead = this.lead(s);
      if (!s.met.has('hen') && this.ahead(h.at, lead.at) < 17 && this.ahead(h.at, lead.at) > -2) {
        s.met.add('hen');
        s.henStart = this.time;
        if (h.state === 'idle') {
          h.state = 'run';
          h.t = 0;
        }
        this.world.sayAt(h.model.group, 'Kot-kot-kodák! 🐔', 1.4, 0.8);
        s.v.team?.woof();
        this.world.sound('bark', racer);
      }
      if (!s.met.has('hen') || s.met.has('hen-over')) continue;
      const since = this.time - s.henStart;
      const lureLane = MathUtils.clamp(h.pos.lane, -this.hw(racer.kart.at), this.hw(racer.kart.at));
      const strength = MathUtils.clamp(0.6 * drive.personality.cats, 0.55, 1.05);
      const windowOpen = since > 0.4 && since < 1.75;
      if (since < 1.75) {
        this.hintFor(s, { text: windowOpen ? '🐔 Sliepka! Stoj!' : '🐔 Sliepka!', key: this.keyDown(s), hot: windowOpen, priority: 5 });
      }
      if (since > 0.25 && !s.henOk && s.henChase === 0) drive.lure = { lane: lureLane, strength };
      // „Stoj!“ in time: the dogs keep their line.
      const botStops = racer.isBot && windowOpen && s.botSkill < 0.6 && since > 0.55 + s.botSkill * 0.8;
      if (!s.henOk && s.henChase === 0 && windowOpen && (s.brakeTap || s.brakeHeld || botStops)) {
        s.henOk = true;
        s.met.add('hen-over');
        drive.lure.strength = 0;
        drive.hype = Math.min(1, drive.hype + 0.25);
        awardStyle(racer.index, 12, 'Stoj! Poslúchli 🐔');
        this.world.say(racer, `Stoj, ${this.dog(s)}! …Dobrí psíci! 🐕`, 1.8);
        this.world.sayAt(h.lady.group, 'Šikovní psíci! Ani pierko!', 1.8, 1.9);
        continue;
      }
      if (since >= 1.75 && s.henChase === 0) {
        s.henChase = this.time;
        this.world.say(racer, `${this.dog(s)} ide po sliepke! Nieee!`, 1.6);
      }
      if (s.henChase > 0) {
        drive.lure = { lane: lureLane, strength: Math.max(strength, 0.95) };
        const verge = this.hw(racer.kart.at) - Math.abs(racer.kart.lane);
        const towardHen = Math.sign(racer.kart.lane) === Math.sign(h.pos.lane);
        if ((towardHen && verge < 0.8) || this.time - s.henChase > 2.4) {
          s.met.add('hen-over');
          drive.lure.strength = 0;
          if (towardHen && verge < 1.2) {
            drive.stopped = Math.max(drive.stopped, 1.3);
            h.flap = 1.4;
            s.v.team?.woof();
            this.world.screen(racer, 'feathers', 1.4);
            this.world.sound('bark', racer);
            const at = sledCourse.coord(this.lead(s).at, this.lead(s).lane, 0.5).position;
            this.puffs.burst(at, new Vector3(0, 2, 0), 18, 2.4, 0.05, 1.4);
            this.world.say(racer, pick(['Psy v záhone! Perie všade! 🪶', `${this.dog(s)}, to nie je klobáska! 🐔`]), 2);
            this.world.sayAt(h.lady.group, pick(['Moja Kropenatá! Vy huncúti!', 'Nechajte mi sliepku na pokoji!', 'Ja vám dám, darebáci!']), 2.2, 1.9);
          } else {
            this.world.say(racer, 'Uff, sliepka ušla. 🐔', 1.4);
          }
        }
      }
    }
  }

  // ---------------------------------------------------------------- 3. The washing line

  private buildLine() {
    const at = this.at(LINE_SPOT);
    const hw = this.hw(at);
    const span = hw + 0.55;
    const poles: Vector3[] = [];
    for (const s of [-1, 1]) {
      const pole = this.put(linePole(2.05), at, s * span, 0, Math.PI / 2);
      this.group.add(pole);
      poles.push(pole.position.clone().setY(pole.position.y + 1.98));
    }
    const sag = (t: number) => -0.55 * Math.sin(t * Math.PI);
    const pointAt = (t: number) => poles[0].clone().lerp(poles[1], t).add(new Vector3(0, sag(t), 0));
    // The line itself, a few straight bits of rope.
    const rope = new Group();
    const steps = 10;
    for (let i = 0; i < steps; i++) {
      const a = pointAt(i / steps),
        b = pointAt((i + 1) / steps);
      ropeBit(rope, a, b);
    }
    this.group.add(rope);
    const kinds: LaundryKind[] = ['sheet', 'trenky', 'shirt', 'sweater', 'sheet', 'socks'];
    const items: { group: Group; lane: number; kind: LaundryKind; taken: boolean; swing: number }[] = [];
    const made = kinds.map((kind) => ({ kind, ...laundry(kind) }));
    const total = made.reduce((sum, m) => sum + m.width, 0) + (made.length - 1) * 0.15;
    let x = -total / 2;
    const yaw = sledCourse.coord(at).yaw + (this.sign < 0 ? Math.PI : 0);
    for (const m of made) {
      const lane = x + m.width / 2;
      x += m.width + 0.15;
      const t = (lane + span) / (2 * span);
      m.group.position.copy(pointAt(t));
      m.group.rotation.y = yaw;
      this.group.add(m.group);
      items.push({ group: m.group, lane, kind: m.kind, taken: false, swing: 0 });
    }
    // Whoever hung it out shouts from behind the pole on the left.
    const voice = new Group();
    voice.position.copy(poles[1]);
    this.group.add(voice);
    return { at, items, voice };
  }

  private updateLine(dt: number) {
    const line = this.line;
    for (const item of line.items) {
      item.swing = Math.max(0, item.swing - dt * 0.6);
      if (!item.taken) item.group.rotation.x = Math.sin(this.time * 1.7 + item.lane) * 0.08 + Math.sin(this.time * 9) * item.swing * 0.5;
    }
    for (const s of this.states) {
      if (!this.running(s) || s.met.has('line')) continue;
      const racer = s.v.racer;
      const lead = this.lead(s);
      const toLine = this.ahead(line.at, lead.at);
      if (toLine > 18) continue;
      const windowOpen = toLine < 7.5 && toLine > -0.3;
      if (!s.ducked) this.hintFor(s, { text: '🧺 Bielizeň! Hlavy dole!', key: this.keyDown(s), hot: windowOpen, priority: 4 });
      const botDucks = racer.isBot && s.botSkill < 0.62 && toLine < 3 + s.botSkill * 4;
      if (!s.ducked && windowOpen && (s.brakeTap || s.brakeHeld || botDucks)) {
        s.ducked = true;
        s.duck = 1.1;
        this.world.say(racer, 'Hlavy dole! 🐕', 1.1);
      }
      if (toLine > 0) continue;
      s.met.add('line');
      // Already well past it (put there by a teleport, say): nothing to catch.
      if (toLine < -3) continue;
      // The piece of laundry over the lead dog's lane.
      const free = line.items.filter((item) => !item.taken);
      const item = free.sort((a, b) => Math.abs(a.lane - lead.lane) - Math.abs(b.lane - lead.lane))[0];
      if (s.ducked) {
        if (item) item.swing = 1;
        awardStyle(racer.index, 10, 'Pod bielizňou! 🧺');
        this.world.say(racer, 'Ani sme sa nedotkli! 🧺', 1.4);
        continue;
      }
      if (!item || Math.abs(item.lane - lead.lane) > 1.6 || !s.v.team) {
        this.world.say(racer, 'Uff, tesne pod šnúrou!', 1.2);
        continue;
      }
      // Off the line and over the lead dog's head: three seconds running blind.
      item.taken = true;
      const leader = s.v.team.leader;
      leader.add(item.group);
      item.group.position.set(0, item.kind === 'sheet' ? 0.95 : 0.85, 0.3);
      item.group.rotation.set(-1.25, 0, 0);
      item.group.scale.setScalar(item.kind === 'sheet' ? 0.75 : 0.85);
      s.blind = 2.8;
      s.blindItem = item.group;
      s.blindKind = item.kind;
      s.v.drive.hype = Math.min(s.v.drive.hype, 0.3);
      this.world.sound('splat', racer);
      const name = this.dog(s);
      const lines: Record<LaundryKind, string> = {
        sheet: `Strašidlo! 👻 ${name} nič nevidí!`,
        trenky: `Dedove trenky na hlave! 🩲 ${name}, stoj!`,
        shirt: `${name} v košeli! Kam to bežíme?! 👔`,
        sweater: `Vianočný sveter na psovi! 🎄 Nevidí!`,
        socks: `Ponožky na ušiach! 🧦`,
      };
      this.world.say(racer, lines[item.kind], 2.4);
      this.world.sayAt(line.voice, 'Moje prádlo! Práve som ho vyvesila!', 2.2, 0.3);
    }
    // Blind teams weave across the road after nothing.
    for (const s of this.states) {
      if (s.blind <= 0 || !s.blindItem) continue;
      const hw = this.hw(s.v.racer.kart.at);
      s.v.drive.lure = { lane: Math.sin(this.time * 2.4 + s.blindPhase) * hw, strength: 0.62 };
      s.blindItem.rotation.x = -1.25 + Math.sin(this.time * 14) * 0.12;
      s.blindItem.rotation.z = Math.sin(this.time * 9) * 0.15;
    }
  }

  private endBlind(s: State) {
    s.v.drive.lure.strength = 0;
    const item = s.blindItem;
    s.blindItem = null;
    if (!item) return;
    // Shaken off: it lands on the road where the dog was.
    const world = item.getWorldPosition(new Vector3());
    item.removeFromParent();
    this.group.add(item);
    world.y = sledCourse.terrainHeight(world.z) + 0.05;
    item.position.copy(world);
    item.rotation.set(-Math.PI / 2, Math.random() * Math.PI, 0);
    item.scale.setScalar(0.8);
    this.world.say(s.v.racer, 'Už vidíme! Hija! 🐕', 1.2);
  }

  // ---------------------------------------------------------------- 4. The narrow lane with the shortcut

  private buildLane() {
    const from = this.at(LANE_FROM);
    const to = this.at(LANE_TO);
    // The inside of the bend: where the chord between the lane's ends passes the road's middle.
    const a = sledCourse.coord(from).position,
      b = sledCourse.coord(to).position;
    const middle = sledCourse.coord((from + to) / 2);
    const mid = a.clone().lerp(b, 0.5).sub(middle.position);
    const side = Math.sign(mid.x * middle.side.x + mid.z * middle.side.z) || -1;
    const fenceU = (at: number) => this.hw(at) - LANE_WIDTH;
    const fences = new Group();
    const length = Math.abs(to - from);
    const posts = Math.round(length / 1.6);
    for (let i = 0; i < posts; i++) {
      const s0 = from + ((to - from) * i) / posts,
        s1 = from + ((to - from) * (i + 1)) / posts;
      // The divider between the lane and the road, and the yard fence along the far side of the lane.
      fenceSection(fences, sledCourse.coord(s0, side * fenceU(s0)).position, sledCourse.coord(s1, side * fenceU(s1)).position, 0.95);
      fenceSection(fences, sledCourse.coord(s0, side * (this.hw(s0) + 0.25)).position, sledCourse.coord(s1, side * (this.hw(s1) + 0.25)).position, 1.2);
    }
    fences.traverse((node) => {
      if (node instanceof Mesh) node.castShadow = true;
    });
    this.group.add(fences);
    const sign = this.put(postSign('SKRATKA ↘ len pre jedny sane!', 1.9), from - this.sign * 3, side * (this.hw(from) + 0.7), 0, Math.PI);
    this.group.add(sign);
    // The computer sees the divider as a wall in a few pieces (unless it is in the lane already).
    const pieces = 4;
    for (let i = 0; i < pieces; i++) {
      const s0 = from + ((to - from) * i) / pieces,
        s1 = from + ((to - from) * (i + 1)) / pieces;
      const c = (s0 + s1) / 2;
      this.watch((racer) => {
        const s = this.state(racer);
        if (!s || s.inLane === true || this.ahead(c, racer.kart.at) < -6) return null;
        return { at: c, lane: side * fenceU(c), halfAlong: Math.abs(s1 - s0) / 2 + 0.3, halfAcross: 0.08 };
      });
    }
    return { from, to, side, fenceU };
  }

  private updateLane(dt: number) {
    const { from, to, side, fenceU } = this.lane;
    const sign = this.sign;
    const inside: State[] = [];
    for (const s of this.states) {
      const racer = s.v.racer;
      const kart = racer.kart;
      if (!this.running(s)) continue;
      const toEntry = this.ahead(from, kart.at);
      if (s.inLane === null && toEntry < 40 && toEntry > 0) {
        this.hintFor(s, { text: '↘ Úzka ulička: skratka', key: racer.device === 'keyboard' ? 'drž sa vpravo' : 'páčka vpravo', hot: false, priority: 1 });
      }
      if (toEntry > 0 || this.ahead(kart.at, to) > 0) {
        if (s.inLane !== null && this.ahead(kart.at, to) > 0 && !s.met.has('lane')) {
          s.met.add('lane');
          if (s.inLane && !s.jammed) {
            awardStyle(racer.index, 8, 'Skratka! ↘');
            this.world.say(racer, 'Skratka cez uličku! 😎', 1.4);
          }
        }
        continue;
      }
      const u = kart.lane * side;
      const wall = fenceU(kart.at);
      if (s.inLane === null) s.inLane = u > wall;
      const half = racer.halfWidth + 0.05;
      if (s.inLane) {
        if (u < wall + half) {
          kart.lane = side * (wall + half);
          kart.slide = 0;
        }
        inside.push(s);
        if (s.v.drive.stopped <= 0) kart.at += sign * kart.speed * dt * LANE_GAIN;
      } else if (u > wall - half) {
        kart.lane = side * (wall - half);
        kart.slide = 0;
      }
    }
    // Two teams in the lane: the one behind runs into the back of the first and gets stuck.
    if (inside.length >= 2) {
      inside.sort((a, b) => (b.v.racer.kart.at - a.v.racer.kart.at) * sign);
      for (let i = 1; i < inside.length; i++) {
        const front = inside[i - 1].v.racer.kart;
        const back = inside[i];
        const kart = back.v.racer.kart;
        const gap = (front.at - kart.at) * sign;
        if (gap < 3.8) {
          kart.at = front.at - sign * 3.8;
          kart.speed = Math.min(kart.speed, front.speed * 0.8);
          if (!back.jammed) {
            back.jammed = true;
            back.v.drive.stopped = Math.max(back.v.drive.stopped, 1.6);
            kart.speed = 0;
            back.v.team?.woof();
            this.world.sound('denied', back.v.racer);
            this.world.say(back.v.racer, 'Zasekli sme sa! 😵', 1.8);
            this.world.say(inside[i - 1].v.racer, 'Prepáč, tu je jednosmerka! 😜', 1.6);
          }
        }
      }
    }
  }

  // ---------------------------------------------------------------- 5. The frozen puddle by the cooperative

  private buildPuddle() {
    const at = this.at(PUDDLE_SPOT);
    const lane = this.left(PUDDLE_LANE);
    const holder = new Group();
    this.put(holder, at, lane, 0.0);
    const ice = new ThinIce();
    ice.group.scale.set(PUDDLE_ACROSS, 1, PUDDLE_ALONG);
    holder.add(ice.group);
    this.group.add(holder);
    // The ground falls across the road as well as along it here: the ice follows it.
    ice.drape((_x, z) => sledCourse.terrainHeight(z));
    // A sign by the cooperative's gate.
    const sign = this.put(postSign('POZOR! Tenký ľad · JRD', 1.5), at - this.sign * 6.5, this.left(this.hw(at) + 0.8), 0, Math.PI);
    this.group.add(sign);
    const shards: { group: Group; t: number }[] = [];
    this.watch((racer) => {
      const s = this.state(racer);
      if (!s || s.botSkill > 0.7 || s.met.has('puddle')) return null;
      return { at, lane, halfAlong: PUDDLE_ALONG * PUDDLE_WEAK + 0.4, halfAcross: PUDDLE_ACROSS * PUDDLE_WEAK };
    });
    return { at, lane, ice, holder, shards };
  }

  /** Where world point `p` is on the ice: local (x, z), −1…1 across the ellipse. */
  private onIce(p: Vector3) {
    const local = this.puddle.ice.group.worldToLocal(p.clone());
    return { x: local.x, z: local.z, r: Math.hypot(local.x, local.z) };
  }

  private updatePuddle(dt: number) {
    const puddle = this.puddle;
    puddle.ice.group.updateWorldMatrix(true, false);
    for (const s of this.states) {
      if (!this.running(s) || s.met.has('puddle')) continue;
      const racer = s.v.racer;
      const kart = racer.kart;
      const lead = this.lead(s);
      const toPuddle = this.ahead(puddle.at, kart.at);
      if (toPuddle > 40) continue;
      if (toPuddle > PUDDLE_ALONG) this.hintFor(s, { text: '🧊 Tenký ľad! Choď po kraji', key: '', hot: false, priority: 1 });
      // The dogs crack it as they run over (they are too light to go through).
      const dogSpot = this.onIce(sledCourse.coord(lead.at, lead.lane).position);
      s.crackClock -= dt;
      if (dogSpot.r < 1 && s.crackClock <= 0) {
        s.crackClock = 0.18;
        puddle.ice.crack(dogSpot.x, dogSpot.z, dogSpot.r < PUDDLE_WEAK ? 0.6 : 0.2);
        if (dogSpot.r < PUDDLE_WEAK && !s.met.has('creak')) {
          s.met.add('creak');
          this.world.sound('shatter', racer);
          this.world.say(racer, 'Ľad praská! 😬', 1);
        }
      }
      const spot = this.onIce(sledCourse.coord(kart.at, kart.lane).position);
      if (spot.r < 1 && kart.height < 0.25) {
        s.onIce = true;
        if (spot.r < PUDDLE_WEAK) s.iceMiddle = true;
        if (Math.random() < dt * 6) puddle.ice.crack(spot.x, spot.z, 0.25);
      }
      if (spot.r < PUDDLE_WEAK && kart.height < 0.25 && !s.broke) {
        // Through the ice: a splash, wet and cold, and the dogs stop to shake it off.
        s.broke = true;
        s.met.add('puddle');
        puddle.ice.hole(spot.x, spot.z, 0.3);
        kart.speed = Math.min(kart.speed, 1.8);
        kart.stunned = Math.max(kart.stunned, 1.0);
        kart.slide = 0;
        if (kart instanceof SledPhysics) {
          kart.wet = Math.max(kart.wet, 6);
          kart.splashes++;
        }
        racer.rig.shake = 0.6;
        s.v.drive.stopped = Math.max(s.v.drive.stopped, 1.3);
        s.shake = 1.3;
        this.world.sound('shatter', racer);
        this.world.sound('splat', racer);
        this.world.screen(racer, 'flash', 0.3);
        const p = sledCourse.coord(kart.at, kart.lane, 0.2).position;
        this.puffs.burst(p, new Vector3(0, 3.4, 0), 34, 3.2, 0.08, 1.1);
        for (let i = 0; i < 4; i++) {
          const shard = iceShard();
          shard.position.copy(p).add(new Vector3((Math.random() - 0.5) * 1.2, -0.12, (Math.random() - 0.5) * 1.2));
          this.group.add(shard);
          puddle.shards.push({ group: shard, t: Math.random() * 6 });
        }
        this.world.say(racer, pick(['Žbluňk! Brrr! 🥶', 'Brrr! Mokrý až po uši! 🥶', 'Ľad nevydržal! Brrr! 🥶']), 2);
        continue;
      }
      if (this.ahead(kart.at, puddle.at) > PUDDLE_ALONG + 0.5) {
        s.met.add('puddle');
        if (s.onIce && !s.iceMiddle) {
          awardStyle(racer.index, 6, 'Po krajíčku! 🧊');
          this.world.say(racer, 'Po krajíčku ľadu! 🧊', 1.2);
        }
      }
    }
    for (const shard of puddle.shards) {
      shard.t += dt;
      shard.group.position.y += Math.sin(shard.t * 2.2) * 0.0015;
      shard.group.rotation.y += dt * 0.2;
    }
    puddle.ice.update();
  }

  dispose() {
    for (const s of this.states) {
      s.prompt?.dispose();
      for (const dog of this.dogs(s)) {
        dog.scale.set(1, 1, 1);
        dog.rotation.z = 0;
      }
    }
    for (const watch of this.watches) watch.dispose();
    this.puddle.ice.dispose();
    this.puffs.dispose();
    this.group.removeFromParent();
  }
}

const ropeMaterial = new MeshStandardMaterial({ color: 0xe8e2d0, roughness: 0.9 });
const up = new Vector3(0, 1, 0);

/** A bit of washing line between two world points. */
function ropeBit(parent: Group, a: Vector3, b: Vector3) {
  const span = b.clone().sub(a);
  const mesh = new Mesh(ropeGeometry, ropeMaterial);
  mesh.position.copy(a).addScaledVector(span, 0.5);
  mesh.quaternion.setFromUnitVectors(up, span.clone().normalize());
  mesh.scale.set(1, span.length(), 1);
  parent.add(mesh);
}
const ropeGeometry = new CylinderGeometry(0.012, 0.012, 1, 5);

/** A prompt for the twists, in a player's half of the screen; and the flapping sheet over the view when blind. */
class Prompt {
  private readonly node: HTMLElement;
  private readonly text: HTMLElement;
  private readonly key: HTMLElement;
  private readonly sheet: HTMLElement;

  static attach(root: HTMLElement, racer: Racer) {
    const half = root.querySelector<HTMLElement>(`.vs-half.vs-player-${racer.index}`);
    return half ? new Prompt(half) : null;
  }

  private constructor(half: HTMLElement) {
    this.node = document.createElement('div');
    this.node.className = 'vo-prompt';
    this.node.hidden = true;
    this.text = document.createElement('span');
    this.text.className = 'vo-text';
    this.key = document.createElement('b');
    this.key.className = 'vo-key';
    this.node.append(this.text, this.key);
    this.sheet = document.createElement('div');
    this.sheet.className = 'vo-sheet';
    this.sheet.hidden = true;
    half.append(this.node, this.sheet);
  }

  show(hint: Hint | null, blind: LaundryKind | null) {
    this.sheet.hidden = !blind;
    if (blind && this.sheet.dataset.kind !== blind) this.sheet.dataset.kind = blind;
    this.node.hidden = !hint;
    if (!hint) return;
    if (this.text.textContent !== hint.text) this.text.textContent = hint.text;
    if (this.key.textContent !== hint.key) this.key.textContent = hint.key;
    this.key.hidden = !hint.key;
    this.node.classList.toggle('vo-hot', hint.hot);
  }

  dispose() {
    this.node.remove();
    this.sheet.remove();
  }
}
