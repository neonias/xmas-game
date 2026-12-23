import { type Group, MathUtils, PerspectiveCamera, Vector2, Vector3 } from 'three';
import type { ScooterAudio } from '../../audio';
import type { Driver } from '../../driver';
import { drivers } from '../../driver-options';
import type { Barrier } from '../barrier';
import type { DeviceHeld, DevicePresses, Devices } from '../devices';
import { playerColors } from '../hud';
import type { Racer } from '../racer';

/** Where the fighters stand, in the barrier's space: before it, towards the camera. */
export const ARENA_Z = 4.2;
/** The walk to the places takes this long; the briefing stays until both are ready. */
const INTRO = 2.6;
/** Nobody pressed anything: start anyway. */
const BRIEFING_MAX = 20;
const OUTRO = 2.4;

export type Controls = { held: DeviceHeld; presses: DevicePresses };

export type ArenaSound = 'swing' | 'hit' | 'block' | 'splash' | 'throw' | 'puff' | 'crank' | 'thud' | 'zap' | 'freeze' | 'shot' | 'ult';

/** What the arena shows of a player: a bar (lives, score or progress) and, for some games, the ultimate's charge. */
export type PlayerStatus = { value: number; max: number; text: string; charge?: number; ready?: boolean };

/** One barrier minigame. It owns the rules and poses the two drivers, which the arena has placed in its stage. */
export interface ArenaGame {
  /** For the achievements: 'arena-<id>'. */
  readonly id: 'duel' | 'snowball' | 'crank' | 'sumo';
  readonly title: string;
  /** Where the camera looks, in the barrier's space along z; the fighters' line by default. */
  readonly focusZ?: number;
  /** One line on how to win. */
  readonly goal: string;
  /** The winner's index once decided. */
  readonly winner: 0 | 1 | null;
  /** Control hints for a keyboard or a controller, in one line for the panel. */
  keys(keyboard: boolean): string;
  /** For the briefing: what wins, and how to get there. */
  readonly briefing: { goal: string; how: string };
  /** For the briefing: each control and what it does, for a keyboard or a controller. */
  controls(keyboard: boolean): [key: string, action: string][];
  /** For the briefing: something about this player only (their ultimate), or null. */
  playerNote?(index: 0 | 1): string | null;
  start(): void;
  update(dt: number, controls: [Controls, Controls]): ArenaSound[];
  /** Poses the drivers and the props; `playing` is false in the intro and the outro. */
  draw(dt: number, playing: boolean): void;
  status(index: 0 | 1): PlayerStatus;
  /** A line for the middle of the screen, or null. */
  cue(): string | null;
  /** False while a player is meant to be below the road (falling into the ditch). */
  grounded?(index: 0 | 1): boolean;
  /** Speech over a player's head, or null. */
  speech(index: 0 | 1): string | null;
  /** The music this game wants now. */
  music(): 'fight' | 'elza' | 'pokemon' | null;
  /** What the computer presses this frame when it plays `index` (the race against the computer). */
  botControls(index: 0 | 1, dt: number): Controls;
  dispose(): void;
}

/** What a game gets to build itself. */
export type ArenaContext = {
  stage: Group;
  barrier: Barrier;
  drivers: [Driver, Driver];
  racers: [Racer, Racer];
  /** Half the width the players may use, from the middle of the road. */
  halfWidth: number;
  cartoon: boolean;
  /** Seconds the first one waited, by index: the early one may get a head start. */
  early: 0 | 1 | null;
};

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, parent?: HTMLElement, text?: string) {
  const node = document.createElement(tag);
  node.className = className;
  if (text !== undefined) node.textContent = text;
  parent?.append(node);
  return node;
}

/**
 * A minigame at the barrier: the drivers get off and meet before it, seen from the side, while the race
 * clock runs on for both. It plays an intro, the game and the result, then puts the drivers back on.
 */
export class ArenaMatch {
  readonly camera = new PerspectiveCamera(40, 1, 0.1, 400);
  /** Lives in the barrier's group, so the game works in its space. */
  readonly stage: Group;
  private readonly hud: HTMLElement;
  private readonly bars: { fill: HTMLElement; text: HTMLElement; charge: HTMLElement; panel: HTMLElement }[] = [];
  private readonly title: HTMLElement;
  private readonly cueNode: HTMLElement;
  private readonly bubbles: HTMLElement[] = [];
  /** Who has read the briefing; the computer always has. */
  private readonly ready: boolean[];
  private readonly readyNodes: HTMLElement[] = [];
  private time = 0;
  private phase: 'intro' | 'play' | 'outro' | 'done' = 'intro';
  private outroTime = 0;
  private readonly walkFrom: Vector3[] = [];
  private readonly drivers: [Driver, Driver];
  private music: 'fight' | 'elza' | 'pokemon' | null = null;
  /** The camera's middle (x) and half width (y), eased. */
  private readonly view = new Vector2();
  private framed = false;
  /** Each driver's ankle height when standing, so the feet can be kept on the road. */
  private readonly ankles: number[] = [];

  constructor(
    readonly game: ArenaGame,
    private readonly context: ArenaContext,
    private readonly audio: ScooterAudio | undefined,
    root: HTMLElement,
  ) {
    this.drivers = context.drivers;
    this.stage = context.stage;
    context.barrier.group.add(this.stage);
    // The drivers get off where their vehicles stopped and walk to their places.
    for (const [i, racer] of context.racers.entries()) {
      const driver = this.drivers[i];
      driver.updateMatrixWorld(true);
      const from = context.barrier.group.worldToLocal(driver.getWorldPosition(new Vector3()));
      from.y = 0;
      this.walkFrom.push(from);
      racer.rig.customPose = () => {};
      this.stage.add(driver);
      // The vehicles would only be in the way: they wait out of sight.
      racer.rig.group.visible = false;
      racer.rig.trail.visible = false;
      driver.position.set(0, 0, 0);
      driver.rotation.set(0, 0, 0);
      driver.fightPose(0, 0, 1, 0, 0, false, 0, 0);
      this.ankles.push(driver.ankleHeight());
    }
    // The stage sits on the road where they meet, even on a slope.
    this.stage.position.y = context.barrier.groundAt(0, game.focusZ ?? ARENA_Z);

    this.hud = el('div', 'vs-arena', root);
    const top = el('div', 'vs-arena-top', this.hud);
    for (const [i, racer] of context.racers.entries()) {
      const panel = el('div', `vs-arena-player vs-arena-p${i}`, top);
      panel.style.setProperty('--player', playerColors[i]);
      // The computer's name is its driver's already.
      el('strong', '', panel, racer.isBot ? drivers[racer.driverId].name : `${racer.name} · ${drivers[racer.driverId].name}`);
      const bar = el('div', 'vs-arena-bar', panel);
      const fill = el('i', '', bar);
      const text = el('span', 'vs-arena-value', panel);
      const charge = el('div', 'vs-arena-charge', panel);
      el('div', 'vs-arena-keys', panel, racer.isBot ? 'Počítač' : game.keys(racer.device === 'keyboard'));
      this.bars.push({ fill, text, charge, panel });
      const bubble = el('div', 'vs-bubble vs-arena-bubble', this.hud);
      bubble.style.setProperty('--speaker', playerColors[i]);
      bubble.hidden = true;
      this.bubbles.push(bubble);
    }
    this.ready = context.racers.map((racer) => racer.isBot);
    this.title = el('div', 'vs-arena-title vs-arena-briefing', this.hud);
    this.buildBriefing();
    this.cueNode = el('div', 'vs-arena-cue', this.hud);
    this.cueNode.hidden = true;
    game.start();
    this.audio?.jingle([
      [659, 0, 0.1, 0.15],
      [784, 0.15, 0.1, 0.15],
      [988, 0.3, 0.12, 0.35],
    ]);
  }

  get finished() {
    return this.phase === 'done';
  }

  get winner() {
    return this.game.winner;
  }

  /** One frame: returns true once the match is over and the race can go on. */
  frame(dt: number, devices: Devices) {
    this.time += dt;
    const controls = this.context.racers.map((racer, i) =>
      racer.isBot
        ? this.phase === 'play' ? this.game.botControls(i as 0 | 1, dt) : idleControls()
        : { held: devices.held(racer.device), presses: devices.presses(racer.device) },
    ) as [Controls, Controls];
    if (this.phase === 'intro') {
      this.walkIn(dt);
      for (const [i, control] of controls.entries()) {
        if (!this.ready[i] && (control.presses.confirm || control.presses.weaponFire)) {
          this.ready[i] = true;
          this.readyNodes[i].textContent = 'Pripravený ✓';
          this.readyNodes[i].classList.add('ok');
          this.audio?.jingle([[880, 0, 0.08, 0.1]]);
        }
      }
      if ((this.time >= INTRO && this.ready.every(Boolean)) || this.time >= BRIEFING_MAX) {
        this.phase = 'play';
        this.title.hidden = true;
        this.title.classList.remove('vs-arena-briefing');
      }
    } else if (this.phase === 'play') {
      for (const sound of this.game.update(dt, controls)) this.play(sound);
      this.game.draw(dt, true);
      if (this.game.winner !== null) {
        this.phase = 'outro';
        const winner = this.context.racers[this.game.winner];
        // Against the computer the player is "Ty".
        const solo = this.context.racers.some((racer) => racer.isBot);
        const headline = solo && !winner.isBot ? 'Vyhrávaš!' : `Vyhráva ${winner.name}!`;
        this.title.innerHTML = `<b>${headline}</b><span>${drivers[winner.driverId].name} ide prvá cez rampu</span>`;
        if (drivers[winner.driverId].male) this.title.querySelector('span')!.textContent = `${drivers[winner.driverId].name} ide prvý cez rampu`;
        this.title.style.setProperty('--player', playerColors[this.game.winner]);
        this.title.hidden = false;
        this.audio?.reward();
      }
    } else if (this.phase === 'outro') {
      this.outroTime += dt;
      this.game.update(dt, [idleControls(), idleControls()]);
      this.game.draw(dt, false);
      if (this.outroTime >= OUTRO) this.phase = 'done';
    }
    this.keepFeetUp();
    this.syncMusic();
    this.refreshHud();
    return this.phase === 'done';
  }

  /** The briefing: the goal, how to get there, and each player's controls for their own device. */
  private buildBriefing() {
    const { game } = this;
    this.title.innerHTML = '';
    el('small', '', this.title, 'Rampa!');
    el('b', '', this.title, game.title);
    el('p', 'vs-briefing-goal', this.title, game.briefing.goal);
    el('p', 'vs-briefing-how', this.title, game.briefing.how);
    const columns = el('div', 'vs-briefing-players', this.title);
    for (const [i, racer] of this.context.racers.entries()) {
      const column = el('div', 'vs-briefing-player', columns);
      column.style.setProperty('--player', playerColors[i]);
      const device = racer.isBot ? 'počítač' : racer.device === 'keyboard' ? 'klávesnica' : 'ovládač';
      el('strong', '', column, `${racer.isBot ? drivers[racer.driverId].name : `${racer.name} · ${drivers[racer.driverId].name}`} (${device})`);
      if (!racer.isBot) {
        const list = el('dl', '', column);
        for (const [key, action] of game.controls(racer.device === 'keyboard')) {
          el('dt', '', list, key);
          el('dd', '', list, action);
        }
      }
      const note = game.playerNote?.(i as 0 | 1);
      if (note) el('p', 'vs-briefing-note', column, note);
      const ready = el('p', 'vs-briefing-ready', column,
        racer.isBot ? 'Pripravený ✓' : `Stlač ${racer.device === 'keyboard' ? 'E' : 'A'}, keď si pripravený`);
      if (racer.isBot) ready.classList.add('ok');
      this.readyNodes.push(ready);
    }
  }

  /** Lifts any driver whose feet went into the road (slopes, crouching poses). */
  private keepFeetUp() {
    for (const [i, driver] of this.drivers.entries()) {
      if (this.game.grounded?.(i as 0 | 1) === false) continue;
      const ground = this.context.barrier.groundAt(driver.position.x, driver.position.z) - this.stage.position.y;
      const sink = ground + this.ankles[i] - driver.ankleHeight();
      if (sink > 0.005) driver.position.y += sink;
    }
  }

  private walkIn(dt: number) {
    const k = MathUtils.smoothstep(this.time, 0.3, INTRO - 0.4);
    this.game.draw(dt, false);
    // The game has posed them at their places: walk them there from the vehicles.
    for (const [i, driver] of this.drivers.entries()) {
      const to = driver.position.clone();
      const from = this.walkFrom[i];
      driver.position.lerpVectors(from, to, k);
      if (k < 1) {
        const step = to.clone().sub(from);
        driver.rotation.set(0, Math.atan2(step.x, step.z), 0);
        driver.fightPose(dt, 0, 1, 0, 0, false, Math.sin(Math.PI * k) > 0.05 ? 1 : 0, this.time * 6.5);
      }
    }
  }

  private play(sound: ArenaSound) {
    const audio = this.audio;
    if (!audio) return;
    switch (sound) {
      case 'swing':
      case 'throw':
        audio.moatEffect('swing');
        break;
      case 'hit':
        audio.moatEffect('hit');
        break;
      case 'splash':
        audio.moatEffect('splash');
        break;
      case 'block':
        audio.jingle([[1568, 0, 0.08, 0.08], [2093, 0.02, 0.06, 0.12]]);
        break;
      case 'puff':
        audio.skid();
        break;
      case 'crank':
        audio.jingle([[220 + Math.random() * 40, 0, 0.05, 0.05]]);
        break;
      case 'thud':
      case 'zap':
      case 'freeze':
      case 'shot':
      case 'ult':
        audio.ultEffect(sound);
        break;
    }
  }

  private syncMusic() {
    const audio = this.audio;
    const wanted = this.phase === 'play' || this.phase === 'outro' ? this.game.music() : null;
    if (wanted === this.music || !audio) return;
    if (this.music === 'elza') audio.elzaMusic(false, 0.8);
    if (this.music === 'pokemon') audio.pokemonMusic(false);
    if (this.music === 'fight' || wanted === null) audio.setFightMusic('idle');
    this.music = wanted;
    if (wanted === 'elza') audio.elzaMusic(true);
    if (wanted === 'pokemon') audio.pokemonMusic(true);
    audio.setFightMusic(wanted === 'fight' ? 'playing' : wanted ? 'paused' : 'idle');
  }

  private refreshHud() {
    for (const [i, bar] of this.bars.entries()) {
      const status = this.game.status(i as 0 | 1);
      bar.fill.style.width = `${MathUtils.clamp(status.value / status.max, 0, 1) * 100}%`;
      if (bar.text.textContent !== status.text) bar.text.textContent = status.text;
      bar.charge.hidden = status.charge === undefined;
      if (status.charge !== undefined) {
        bar.charge.style.setProperty('--charge', `${status.charge * 100}%`);
        bar.charge.toggleAttribute('data-ready', !!status.ready);
        bar.charge.textContent = status.ready ? 'Ultina pripravená!' : 'Ultina';
      }
    }
    const cue = this.phase === 'play' ? this.game.cue() : null;
    this.cueNode.hidden = !cue;
    if (cue && this.cueNode.textContent !== cue) this.cueNode.textContent = cue;
  }

  /** Speech bubbles over the drivers' heads; call after the camera is set. */
  placeBubbles(width: number, height: number) {
    for (const [i, bubble] of this.bubbles.entries()) {
      const text = this.phase === 'play' || this.phase === 'outro' ? this.game.speech(i as 0 | 1) : null;
      bubble.hidden = !text;
      if (!text) continue;
      if (bubble.textContent !== text) bubble.textContent = text;
      const head = this.drivers[i].localToWorld(new Vector3(0, 1.95, 0)).project(this.camera);
      const margin = bubble.offsetWidth / 2 + 8;
      bubble.style.left = `${MathUtils.clamp(((head.x + 1) / 2) * width, margin, width - margin)}px`;
      bubble.style.top = `${MathUtils.clamp(((1 - head.y) / 2) * 100, 14, 80)}%`;
    }
  }

  /** Frames both drivers like a fighting game: it follows their middle and zooms with their distance. */
  frameCamera(aspect: number, dt = 0) {
    const camera = this.camera;
    camera.aspect = aspect;
    const [a, b] = this.drivers.map((driver) => driver.position.x);
    const spread = MathUtils.clamp(Math.abs(a - b) / 2 + 1.5, 2.6, this.context.halfWidth + 0.8);
    const middle = MathUtils.clamp((a + b) / 2, -this.context.halfWidth + spread - 0.8, this.context.halfWidth - spread + 0.8);
    const ease = this.framed && dt > 0 ? 1 - Math.exp(-dt * 3) : 1;
    this.framed = true;
    this.view.x = MathUtils.lerp(this.view.x, middle, ease);
    this.view.y = MathUtils.lerp(this.view.y, spread, ease);
    const half = this.view.y;
    const distance = Math.max(5, half / Math.tan(MathUtils.degToRad(camera.fov / 2)) / aspect + 1.2);
    const focus = this.game.focusZ ?? ARENA_Z;
    camera.position.copy(this.context.barrier.toWorld(this.view.x, 0.9 + distance * 0.13, focus + distance));
    camera.lookAt(this.context.barrier.toWorld(this.view.x, 1.0, focus - 1.2));
    camera.updateProjectionMatrix();
    this.placeBubbles(window.innerWidth, window.innerHeight);
  }

  /** Puts the drivers back on their vehicles and clears the stage. */
  dispose() {
    this.game.dispose();
    for (const [i, racer] of this.context.racers.entries()) {
      const driver = this.drivers[i];
      driver.bulk(0);
      driver.visible = true;
      driver.scale.setScalar(1);
      racer.rig.customPose = null;
      racer.rig.group.visible = true;
      racer.rig.trail.visible = true;
      racer.rig.ridePose(0);
    }
    if (this.audio) {
      if (this.music === 'elza') this.audio.elzaMusic(false, 0.5);
      if (this.music === 'pokemon') this.audio.pokemonMusic(false);
      this.audio.setFightMusic('idle');
    }
    this.stage.removeFromParent();
    this.hud.remove();
  }
}

const noPresses: DevicePresses = {
  left: false, right: false, up: false, down: false, confirm: false, back: false,
  weaponNext: false, weaponFire: false, pause: false, ult: false, special: false,
};

/** Nothing held, nothing pressed. */
export function idleControls(): Controls {
  return { held: { left: false, right: false, up: false, down: false }, presses: { ...noPresses } };
}

/** The usual fighting stance's facing: towards the other, turned a little to the camera. */
export function facingAngle(facing: number) {
  return facing > 0 ? Math.PI / 2 - 0.35 : -Math.PI / 2 + 0.35;
}
