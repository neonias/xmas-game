import {
  AdditiveBlending,
  Color,
  DynamicDrawUsage,
  Group,
  InstancedMesh,
  MathUtils,
  Matrix4,
  MeshBasicMaterial,
  OctahedronGeometry,
  Quaternion,
  Vector3,
} from 'three';
import type { RacerInput } from '../versus/devices';
import type { Danger, RaceWorld } from '../versus/entities';
import type { Racer } from '../versus/racer';
import { COURSE } from './sled-course';
import { driftFeel } from './sled-drift';
import type { SledPhysics } from './sled-physics';
import { sledOf } from './specials';
import { awardStyle, onStyle, type StyleAward } from './style';
import './sled-tricks.css';

/** What the race lends the tricks: its DOM root (the HUD halves) and what the computer sees on the road. */
export type SledTricksHost = {
  root: HTMLElement;
  dangers?: (racer: Racer) => Danger[];
};

/** Style points that fill the sled's trick (B) completely, whatever its cooldown. */
const FULL_CHARGE = 100;

/** Drafting: how far behind and how far across a rival still shelters, and the time to a full charge. */
const DRAFT_BEHIND = [1.4, 10] as const;
const DRAFT_ACROSS = 1.0;
const DRAFT_TIME = 1.4;
const DRAFT_BOOST = { multiplier: 1.1, seconds: 1.1 };

/** A near miss: passing this close (m, edge to edge) beside an obstacle without touching it. */
const NEAR = 0.6;
const NEAR_BOOST = { multiplier: 1.06, seconds: 0.6 };

/** Landing on a rival: how long they are dazed and what is left of their speed. */
const SQUASH_TIME = 2;
const SQUASH_SPEED = 0.78;

const driftLabels = ['', 'Šmyk!', 'Super šmyk!', 'Mega šmyk! 🔥'];
const driftPoints = [0, 5, 10, 20];
/** Spark colours: plain snow before the first level, then blue, orange, purple. */
const sparkColors = [0xf2f8ff, 0x4fb3ff, 0xff9b2e, 0xc04dff].map((hex) => new Color(hex));

type Pending = { at: number; lane: number; time: number };
type RacerState = {
  style: number;
  draft: number;
  draftLock: number;
  /** Obstacles passed close by lately (where they were), not counted twice. */
  passed: { at: number; lane: number; time: number }[];
  pending: Pending[];
  sparkTime: number;
  hud: TricksHud | null;
};

/** The computer's slides in sharp bends (./sled-drift.ts `pilot`). */
class BotSlides {
  private sliding = 0;
  private dir = 0;
  private skipUntil = Number.NaN;

  pilot = (input: RacerInput, sled: SledPhysics): RacerInput => {
    const route = sled.route;
    const feel = driftFeel(sled.design.stats);
    if (this.sliding > 0) {
      this.sliding -= 1 / 120;
      // Its own line-keeping steer stays; the brake holds the slide until the time it chose.
      if (this.sliding > 0 && sled.drift.active) return { ...input, brake: true };
      this.sliding = 0;
      return { ...input, brake: false };
    }
    if (sled.airborne || sled.speed < feel.enter + 1.5 || (sled.at - this.skipUntil) * sled.sign < 0) return input;
    // Only on the hill and behind the running dogs, not while they come or are hitched.
    if (sled.at > COURSE.streamOut - 6 && sled.at < COURSE.streamBack + 6) return input;
    const ahead = (d: number) => route.coord(sled.at + sled.sign * d).yaw;
    const bend = Math.atan2(Math.sin(ahead(14) - ahead(2)), Math.cos(ahead(14) - ahead(2)));
    if (Math.abs(bend) < 0.33) return input;
    // Not every bend, and never with the stream ramp coming up.
    this.skipUntil = sled.at + sled.sign * 25;
    const ramp = route.moats.some((moat) => {
      const d = (moat.at - sled.at) * sled.sign;
      return d > -4 && d < 35;
    });
    if (ramp || Math.random() > 0.75) return input;
    // The race's yaw turns against the stick: a bend to smaller yaw is taken with the stick to +.
    this.dir = -Math.sign(bend);
    this.sliding = 0.9 + Math.random() * 1.7;
    return { ...input, brake: true, steer: this.dir * 0.6 };
  };
}

/**
 * The sled run's skill moves on top of ./sled-physics.ts (SANKOVACKA_PLAN.md): the slide's sparks and
 * mini-turbo (./sled-drift.ts), drafting behind a rival, near misses by obstacles („Tesne!“) and landing on
 * a rival after a jump. Every one of them, and anything else in src/sledding that calls `awardStyle`, earns
 * style points: a popup in the player's half, a running score (in the results too) and a faster charge of
 * the sled's trick (B), FULL_CHARGE points filling it at once.
 */
export class SledTricks {
  readonly group = new Group();
  private readonly states = new Map<Racer, RacerState>();
  private readonly sparks = new Sparks();
  private readonly unsubscribe: () => void;
  private readonly squashed = new Map<string, number>();

  constructor(
    private readonly world: RaceWorld,
    private readonly host: SledTricksHost,
  ) {
    this.group.add(this.sparks.mesh);
    for (const racer of world.racers) {
      this.states.set(racer, { style: 0, draft: 0, draftLock: 0, passed: [], pending: [], sparkTime: 0, hud: null });
      const sled = sledOf(racer);
      if (sled && racer.isBot) sled.drift.pilot = new BotSlides().pilot;
    }
    this.unsubscribe = onStyle((award) => this.award(award));
  }

  /** The racer's style points so far. */
  style(racer: Racer) {
    return Math.round(this.states.get(racer)?.style ?? 0);
  }

  private award({ racer: index, points, label }: StyleAward) {
    const racer = this.world.racers[index];
    const state = racer && this.states.get(racer);
    if (!state || racer.kart.finished) return;
    state.style += points;
    state.hud?.pop(label, points);
    // The points charge the sled's trick: FULL_CHARGE of them skip the whole cooldown.
    const slot = racer.loadout.ability;
    if (slot && points > 0) slot.wait = Math.max(0, slot.wait - (points / FULL_CHARGE) * slot.ability.cooldown);
  }

  update(dt: number, raceTime: number) {
    const running = raceTime >= 0;
    for (const [racer, state] of this.states) {
      const sled = sledOf(racer);
      if (!sled) continue;
      this.drift(racer, sled, state, dt);
      if (running && !sled.finished) {
        this.draft(racer, sled, state, dt);
        this.nearMisses(racer, sled, state, dt);
        this.landing(racer, sled);
      } else {
        state.draft = 0;
      }
      // The race builds its HUD after the stage: the halves are found on the first frames.
      if (!state.hud && !racer.isBot) {
        const half = this.host.root.querySelector<HTMLElement>(`.vs-half.vs-player-${racer.index}`);
        if (half) state.hud = new TricksHud(half);
      }
      state.hud?.update(state.style, state.draft, sled.drift.active ? sled.drift.level : -1);
    }
    for (const [key, left] of this.squashed) {
      if (left - dt <= 0) this.squashed.delete(key);
      else this.squashed.set(key, left - dt);
    }
    this.sparks.update(dt);
  }

  /** Sparks from the runners while sliding; points and a whoosh when the turbo fires. */
  private drift(racer: Racer, sled: SledPhysics, state: RacerState, dt: number) {
    const drift = sled.drift;
    for (const level of drift.releases.splice(0)) {
      awardStyle(racer.index, driftPoints[level], driftLabels[level]);
      if (level >= 2) this.world.sound('boost', racer);
      if (level === 3) racer.rig.shake = Math.max(racer.rig.shake, 0.25);
    }
    if (!drift.active || sled.airborne) return;
    state.sparkTime += dt;
    const level = drift.level;
    const color = sparkColors[level];
    const design = racer.sled;
    if (!design) return;
    const body = racer.rig.body;
    body.updateMatrixWorld(true);
    // Hotter sparks come thicker.
    const every = level === 0 ? 0.03 : level === 1 ? 0.022 : 0.016;
    while (state.sparkTime > every) {
      state.sparkTime -= every;
      for (const side of [-1, 1]) {
        const origin = body.localToWorld(new Vector3((side * design.width) / 2, 0.06, -design.length / 2 + 0.1));
        const out = new Vector3(side * 1.2 + (Math.random() - 0.5), 1.2 + Math.random() * 1.6, -1.5 - Math.random() * 2).transformDirection(body.matrixWorld);
        this.sparks.emit(origin, out.multiplyScalar(1.6 + Math.random() * 1.6), color, level === 0 ? 0.05 : 0.05 + level * 0.022);
      }
    }
  }

  /** Riding in a rival's wake fills the slipstream; full, it slings the sled past. */
  private draft(racer: Racer, sled: SledPhysics, state: RacerState, dt: number) {
    state.draftLock = Math.max(0, state.draftLock - dt);
    let shelter = 0;
    if (state.draftLock === 0 && !sled.airborne && sled.speed > 6 && sled.held === 0) {
      for (const rival of this.world.racers) {
        if (rival === racer || rival.kart.finished || rival.kart.airborne) continue;
        const behind = (rival.kart.at - sled.at) * sled.sign;
        const across = Math.abs(rival.kart.lane - sled.lane);
        if (behind < DRAFT_BEHIND[0] || behind > DRAFT_BEHIND[1] || across > DRAFT_ACROSS || rival.kart.speed < 5) continue;
        // Closer behind, and more squarely in line, shelters more.
        shelter = Math.max(shelter, (1 - (behind - DRAFT_BEHIND[0]) / (DRAFT_BEHIND[1] - DRAFT_BEHIND[0]) * 0.6) * (1 - (across / DRAFT_ACROSS) * 0.5));
      }
    }
    if (shelter > 0) state.draft += (dt / DRAFT_TIME) * shelter;
    else state.draft = Math.max(0, state.draft - dt * 0.7);
    if (state.draft >= 1) {
      state.draft = 0;
      state.draftLock = 2.5;
      sled.addBoost(DRAFT_BOOST.multiplier, DRAFT_BOOST.seconds, true);
      awardStyle(racer.index, 10, 'V závetrí! 💨');
      this.world.sound('boost', racer);
    }
  }

  /** Close by an obstacle without touching it: „Tesne!“ once it is behind and nothing hit. */
  private nearMisses(racer: Racer, sled: SledPhysics, state: RacerState, dt: number) {
    for (const passed of state.passed) passed.time -= dt;
    state.passed = state.passed.filter((passed) => passed.time > 0);
    // Counted a moment later, so a bump right after takes it back.
    for (const pending of state.pending) pending.time -= dt;
    for (const pending of state.pending.filter((p) => p.time <= 0)) {
      if (sled.stunned === 0 && sled.recovery < 0.4 && !sled.finished) {
        sled.addBoost(NEAR_BOOST.multiplier, NEAR_BOOST.seconds);
        awardStyle(racer.index, 8, 'Tesne!');
      }
    }
    state.pending = state.pending.filter((p) => p.time > 0);
    if (sled.speed < 5 || sled.height > 0.5 || sled.held > 0) return;
    const dangers: Danger[] = [
      ...(this.host.dangers?.(racer) ?? []),
      ...this.world.track.hazards.map((hazard) => ({ at: hazard.at, lane: hazard.lane, halfAlong: 1.05, halfAcross: hazard.width })),
    ];
    for (const danger of dangers) {
      // Ice patches and long stretches are places, not things to shave past.
      if (danger.halfAlong >= 2.4) continue;
      const along = (danger.at - sled.at) * sled.sign;
      if (Math.abs(along) > 0.6) continue;
      const gap = Math.abs(sled.lane - danger.lane) - danger.halfAcross - racer.halfWidth;
      if (gap <= 0 || gap > NEAR) continue;
      if (state.passed.some((p) => Math.abs(p.at - danger.at) < 3 && Math.abs(p.lane - danger.lane) < 1.6)) continue;
      state.passed.push({ at: danger.at, lane: danger.lane, time: 2 });
      state.pending.push({ at: danger.at, lane: danger.lane, time: 0.3 });
    }
  }

  /** Coming down from a jump onto a rival: they are flattened for a while, the jumper scores. */
  private landing(racer: Racer, sled: SledPhysics) {
    if (!sled.airborne || sled.lift > 0 || sled.height > 1.4) return;
    for (const rival of this.world.racers) {
      if (rival === racer) continue;
      const other = rival.kart;
      if (other.finished || other.height > sled.height - 0.25) continue;
      if (Math.abs(other.at - sled.at) > 1.5) continue;
      if (Math.abs(other.lane - sled.lane) > racer.halfWidth + rival.halfWidth + 0.15) continue;
      const key = `${racer.index}>${rival.index}`;
      if (this.squashed.has(key)) continue;
      this.squashed.set(key, 3);
      // The jumper passes over and on, the one underneath is pressed into the snow.
      sled.ghost = Math.max(sled.ghost, 0.5);
      if (other.immune > 0) continue;
      other.stunned = Math.max(other.stunned, SQUASH_TIME);
      other.recovery = Math.max(other.recovery, 0.8);
      other.speed *= SQUASH_SPEED;
      const drift = sledOf(rival)?.drift;
      drift?.cancel();
      rival.rig.shake = 0.8;
      rival.hitsTaken++;
      racer.hitsGiven++;
      this.world.screen(rival, 'flash', 0.3);
      this.world.say(rival, 'Au! Kto to bol?! 💫', 1.8);
      this.world.sound('hit', rival);
      awardStyle(racer.index, 30, 'Bum! Pristál na ňom!');
    }
  }

  dispose() {
    this.unsubscribe();
    for (const state of this.states.values()) state.hud?.dispose();
    for (const racer of this.states.keys()) {
      const sled = sledOf(racer);
      if (sled) sled.drift.pilot = null;
    }
    this.sparks.dispose();
    this.group.removeFromParent();
  }
}

/** A player's style score, slipstream streaks, drift glow and the popups of points, in their half of the HUD. */
class TricksHud {
  private readonly score: HTMLElement;
  private readonly wind: HTMLElement;
  private readonly pops: HTMLElement;
  private shown = -1;
  private level = -2;

  constructor(private readonly half: HTMLElement) {
    this.score = document.createElement('div');
    this.score.className = 'sx-style';
    this.wind = document.createElement('div');
    this.wind.className = 'sx-wind';
    for (let i = 0; i < 9; i++) {
      const streak = document.createElement('i');
      streak.style.setProperty('--i', String(i));
      this.wind.append(streak);
    }
    this.pops = document.createElement('div');
    this.pops.className = 'sx-pops';
    half.append(this.wind, this.score, this.pops);
  }

  pop(label: string, points: number) {
    const node = document.createElement('div');
    node.className = 'sx-pop';
    node.textContent = points > 0 ? `${label} +${points}` : label;
    this.pops.append(node);
    while (this.pops.children.length > 3) this.pops.firstElementChild?.remove();
    setTimeout(() => node.remove(), 1400);
  }

  update(style: number, draft: number, level: number) {
    const rounded = Math.round(style);
    if (rounded !== this.shown) {
      this.shown = rounded;
      this.score.textContent = `✨ Štýl ${rounded}`;
      this.score.classList.remove('bump');
      void this.score.offsetWidth;
      if (rounded > 0) this.score.classList.add('bump');
    }
    this.wind.style.opacity = draft > 0.02 ? String(MathUtils.clamp(0.25 + draft * 0.75, 0, 1)) : '0';
    if (level !== this.level) {
      this.level = level;
      this.half.dataset.drift = level < 0 ? '' : String(level);
    }
  }

  dispose() {
    this.score.remove();
    this.wind.remove();
    this.pops.remove();
    delete this.half.dataset.drift;
  }
}

type Spark = { position: Vector3; velocity: Vector3; life: number; total: number; size: number; color: Color };

/** Bright flecks flying off the runners, one instanced mesh for all. */
class Sparks {
  readonly mesh: InstancedMesh;
  private readonly list: Spark[] = [];
  private readonly matrix = new Matrix4();
  private readonly rotation = new Quaternion();
  private readonly scale = new Vector3();

  constructor(private readonly capacity = 400) {
    const material = new MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.95, blending: AdditiveBlending, depthWrite: false });
    this.mesh = new InstancedMesh(new OctahedronGeometry(1, 0), material, capacity);
    this.mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    this.mesh.setColorAt(0, new Color());
  }

  emit(origin: Vector3, velocity: Vector3, color: Color, size: number) {
    if (this.list.length >= this.capacity) this.list.shift();
    const total = 0.25 + Math.random() * 0.25;
    this.list.push({ position: origin.clone(), velocity, life: total, total, size: size * (0.6 + Math.random() * 0.8), color });
  }

  update(dt: number) {
    let n = 0;
    for (let i = this.list.length - 1; i >= 0; i--) {
      const spark = this.list[i];
      spark.life -= dt;
      if (spark.life <= 0) {
        this.list.splice(i, 1);
        continue;
      }
      spark.velocity.y -= 9 * dt;
      spark.position.addScaledVector(spark.velocity, dt);
      this.rotation.setFromAxisAngle(new Vector3(0, 1, 0), spark.life * 20);
      this.scale.setScalar(spark.size * (spark.life / spark.total));
      this.matrix.compose(spark.position, this.rotation, this.scale);
      this.mesh.setMatrixAt(n, this.matrix);
      this.mesh.setColorAt(n, spark.color);
      n++;
    }
    this.mesh.count = n;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }

  dispose() {
    this.mesh.geometry.dispose();
    (this.mesh.material as MeshBasicMaterial).dispose();
  }
}
