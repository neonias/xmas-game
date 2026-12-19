import type { Object3D } from 'three';
import type { ScooterAudio } from '../audio';
import { drivers, type DriverId } from '../driver-options';
import { vehicles, type VehicleId } from '../vehicle-specs';
import type { World } from '../world';
import { abilities } from './abilities';
import { WeaponBoxes } from './boxes';
import type { DeviceId, Devices } from './devices';
import type { Entity, RaceSound, RaceWorld, ScreenEffect } from './entities';
import { formatTime, playerColors, VersusHud } from './hud';
import { KartPhysics } from './kart';
import { Loadout } from './loadout';
import { vehicleProfile, versusDrivers } from './profiles';
import { Racer } from './racer';
import { RiderRig } from './rider';
import { VersusScene } from './scene';
import type { Track } from './tracks';
import { slickWeapon, weapons } from './weapons';

export type PlayerSetup = { device: DeviceId; driver: DriverId; vehicle: VehicleId };

const COUNTDOWN = 3;
const STEP = 1 / 120;
/** After the first racer finishes, the other gets this long before the results. */
const GRACE = 12;

export type RaceOutcome = 'rematch' | 'lobby' | 'exit';

type Menu = { title: string; text?: string; items: { label: string; action: () => void }[]; focus: number };

/** One race from the countdown to the results, implementing what weapons and abilities may use. */
export class VersusRace implements RaceWorld {
  racers: Racer[] = [];
  clock = 0;
  private scene!: VersusScene;
  private hud!: VersusHud;
  private boxes!: WeaponBoxes;
  private entities: Entity[] = [];
  private time = -COUNTDOWN;
  private remainder = 0;
  private firstFinish: number | null = null;
  private state: 'countdown' | 'racing' | 'results' = 'countdown';
  private menu: Menu | null = null;
  private menuNode: HTMLElement | null = null;
  private lastCount = '';
  private boosting = [false, false];
  private disposed = false;

  private constructor(
    private readonly world: World,
    readonly track: Track,
    private readonly setup: PlayerSetup[],
    private readonly audios: ScooterAudio[],
    private readonly root: HTMLElement,
    private readonly done: (outcome: RaceOutcome) => void,
  ) {}

  get effects() {
    return this.scene.effects;
  }

  static async create(
    world: World,
    track: Track,
    setup: PlayerSetup[],
    audios: ScooterAudio[],
    root: HTMLElement,
    done: (outcome: RaceOutcome) => void,
  ) {
    const race = new VersusRace(world, track, setup, audios, root, done);
    await race.build();
    return race;
  }

  private async build() {
    const models = await Promise.all(this.setup.map((player) => this.world.createDriver(player.driver)));
    this.racers = this.setup.map((player, i) => {
      const index = i as 0 | 1;
      const vehicleRig = this.world.createVehicle(player.vehicle);
      const rig = new RiderRig(vehicleRig, models[i], Number.parseInt(playerColors[index].slice(1), 16), 2 + index);
      const profile = vehicleProfile(player.vehicle);
      const kart = new KartPhysics(this.track, profile.stats, vehicles[player.vehicle], 0);
      kart.lane = kart.clampLane(kart.at, (index === 0 ? 1.7 : -1.7) * kart.sign);
      const driver = versusDrivers[player.driver];
      const loadout = new Loadout(
        driver.weapons.map((id) => weapons[id]),
        abilities[driver.ability],
        slickWeapon(profile.slick),
      );
      const racer = new Racer(index, player.device, player.driver, player.vehicle, kart, rig, loadout);
      racer.world = this;
      return racer;
    });
    const theme = this.world.currentTheme;
    this.scene = new VersusScene(this.world, this.track, theme, this.racers);
    for (const racer of this.racers) racer.kart.icy = theme === 'winter';
    this.boxes = new WeaponBoxes(this);
    this.scene.effects.add(this.boxes.group);
    this.hud = new VersusHud(this.root, this.racers);
    for (const [i, audio] of this.audios.entries()) {
      audio.unlock();
      audio.setVehicleSound(this.racers[i]?.rig.vehicle.sound ?? 'scooter');
    }
    for (const racer of this.racers) {
      racer.rig.update(0, racer.kart, 0);
      racer.updateCamera(0, true);
    }
    const renderer = this.world.renderer;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1));
    const canvas = renderer.domElement;
    renderer.setSize(canvas.clientWidth, canvas.clientHeight, false);
  }

  spawn(entity: Entity) {
    this.entities.push(entity);
  }

  sound(kind: RaceSound, racer?: Racer) {
    const audio = this.audios[racer?.index ?? 0];
    if (!audio) return;
    switch (kind) {
      case 'throw':
        audio.moatEffect('swing');
        break;
      case 'hit':
        audio.moatEffect('hit');
        break;
      case 'shatter':
        audio.crash(true);
        break;
      case 'splat':
        audio.skid();
        break;
      case 'pickup':
        audio.coin();
        break;
      case 'boost':
        audio.reward();
        break;
      case 'bark':
        audio.bark();
        break;
      case 'whistle':
        audio.jingle([
          [1760, 0, 0.09, 0.12],
          [2350, 0.15, 0.1, 0.28],
        ]);
        break;
      case 'teleport':
        audio.jingle([
          [784, 0, 0.08, 0.12],
          [1175, 0.06, 0.08, 0.12],
          [1568, 0.12, 0.09, 0.14],
          [2093, 0.18, 0.1, 0.3],
        ]);
        break;
      case 'muscle':
        audio.jingle([
          [131, 0, 0.18, 0.22],
          [98, 0.18, 0.2, 0.35],
        ]);
        break;
      case 'honk':
        audio.jingle([
          [392, 0, 0.12, 0.09],
          [349, 0.1, 0.13, 0.12],
          [392, 0.26, 0.12, 0.09],
          [330, 0.36, 0.13, 0.16],
        ]);
        break;
      case 'denied':
        audio.jingle([[208, 0, 0.07, 0.13]]);
        break;
    }
  }

  screen(racer: Racer, effect: ScreenEffect, seconds: number) {
    this.hud.effect(racer, effect, seconds);
  }

  say(racer: Racer, text: string, seconds: number) {
    this.hud.say(racer, text, seconds);
  }

  sayAt(anchor: Object3D, text: string, seconds: number, height = 1.6) {
    this.hud.sayAt(anchor, text, seconds, height);
  }

  private beep(final: boolean) {
    for (const audio of this.audios) {
      audio.jingle(final ? [[988, 0, 0.12, 0.5]] : [[659, 0, 0.09, 0.16]]);
    }
  }

  /** One frame: input, physics, weapons, camera, sound, drawing. */
  frame(dt: number, devices: Devices) {
    if (this.disposed) return;
    if (this.menu) {
      this.navigateMenu(devices);
      this.draw(0);
      return;
    }
    for (const racer of this.racers) {
      const presses = devices.presses(racer.device);
      if (presses.pause) {
        this.pause();
        return;
      }
      if (racer.device !== 'keyboard' && !devices.connected(racer.device)) {
        this.pause(`${racer.name}: pripoj ${devices.name(racer.device).toLowerCase()} a stlač na ňom tlačidlo.`);
        return;
      }
      if (this.state !== 'racing' || racer.kart.finished) continue;
      if (presses.weaponNext) racer.loadout.next();
      if (presses.weaponFire && !racer.loadout.fire(racer, this)) {
        this.hud.deny(racer);
        this.sound('denied', racer);
      }
    }
    if (devices.presses('keyboard').pause && !this.racers.some((racer) => racer.device === 'keyboard')) {
      this.pause();
      return;
    }

    this.clock += dt;
    if (this.state === 'countdown') {
      this.time += dt;
      const left = Math.ceil(-this.time);
      const label = left > 0 ? String(left) : 'ŠTART!';
      if (label !== this.lastCount) {
        this.lastCount = label;
        this.beep(left <= 0);
      }
      this.hud.setCountdown(label);
      if (this.time >= 0) this.state = 'racing';
    } else if (this.state === 'racing') {
      this.time += dt;
      if (this.time > 0.8) this.hud.setCountdown(null);
    }

    this.remainder += dt;
    while (this.remainder >= STEP) {
      this.remainder -= STEP;
      this.step(STEP, devices);
    }
    for (const racer of this.racers) racer.loadout.update(dt);
    this.entities = this.entities.filter((entity) => {
      const alive = entity.update(dt);
      if (!alive) entity.dispose();
      return alive;
    });
    this.boxes.update(dt);
    this.scene.obstacles.update(dt, Math.max(0, this.time), this.racers, this, (racer) => {
      if (!racer.kart.bump()) return;
      racer.crashes++;
      racer.rig.shake = 0.5;
      this.audios[racer.index]?.crash(false);
    });
    this.scene.updateHazards(this.racers, this.clock);
    this.rank();

    if (this.state === 'racing') {
      const allDone = this.racers.every((racer) => racer.kart.finished);
      if (allDone || (this.firstFinish !== null && this.time - this.firstFinish > GRACE)) this.showResults();
    }
    this.draw(dt);
  }

  private step(dt: number, devices: Devices) {
    const running = this.state === 'racing';
    for (const racer of this.racers) {
      const input = devices.input(racer.device);
      const events = racer.kart.step(dt, input, running);
      for (const event of events) {
        if (event === 'crash') {
          racer.crashes++;
          this.audios[racer.index]?.crash(false);
        } else if (event === 'splash') {
          this.audios[racer.index]?.moatEffect('splash');
        } else if (event === 'ice') {
          this.audios[racer.index]?.skid();
        } else if (event === 'finish') {
          racer.finishTime = this.time;
          this.firstFinish ??= this.time;
          this.audios[racer.index]?.reward();
          racer.loadout.cancel();
        }
      }
    }
  }

  private rank() {
    const order = [...this.racers].sort((a, b) => {
      if (a.finishTime !== null || b.finishTime !== null) {
        return (a.finishTime ?? Infinity) - (b.finishTime ?? Infinity);
      }
      return b.kart.progress - a.kart.progress;
    });
    for (const [place, racer] of order.entries()) racer.place = place + 1;
  }

  private draw(dt: number) {
    for (const [i, racer] of this.racers.entries()) {
      racer.rig.update(dt, racer.kart, this.clock);
      racer.updateCamera(dt, racer.snapCamera);
      racer.snapCamera = false;
      const audio = this.audios[i];
      if (audio) {
        const driving = dt > 0 && this.state !== 'results';
        audio.update(dt, driving, racer.kart.speed, racer.kart.speed > 1 && !racer.kart.finished, racer.kart.boosting);
        if (racer.kart.boosting && !this.boosting[i] && racer.vehicleId === 'unicorn') audio.fart();
        this.boosting[i] = racer.kart.boosting;
      }
    }
    this.scene.render(this.world.renderer, this.racers, this.clock);
    const messages = this.racers.map((racer) => {
      if (racer.kart.finished) return racer.place === 1 ? 'Víťaz! 🏆' : 'V cieli!';
      if (this.firstFinish !== null && this.state === 'racing') {
        return `Do konca ${Math.max(0, Math.ceil(GRACE - (this.time - this.firstFinish)))} s`;
      }
      return null;
    });
    this.hud.update(dt, this.racers, Math.max(0, this.time), messages);
  }

  private pause(reason?: string) {
    for (const audio of this.audios) audio.stopEngines();
    this.openMenu({
      title: 'Pauza',
      text: reason,
      focus: 0,
      items: [
        { label: 'Pokračovať', action: () => this.closeMenu() },
        { label: 'Začať znova', action: () => this.finish('rematch') },
        { label: 'Zmeniť výber', action: () => this.finish('lobby') },
        { label: 'Koniec pretekov', action: () => this.finish('exit') },
      ],
    });
  }

  private showResults() {
    this.state = 'results';
    for (const racer of this.racers) racer.loadout.cancel();
    const best = recordTime(this.track.id);
    const winner = this.racers.find((racer) => racer.place === 1);
    let improved = false;
    if (winner?.finishTime != null && (best === null || winner.finishTime < best)) {
      saveRecord(this.track.id, winner.finishTime);
      improved = true;
    }
    const rows = [...this.racers]
      .sort((a, b) => a.place - b.place)
      .map((racer) => {
        const time = racer.finishTime !== null ? formatTime(racer.finishTime) : 'nedojel(a)';
        return `<tr style="--player:${playerColors[racer.index]}"><td>${racer.place}.</td><td><b>${racer.name}</b><br><small>${versusName(racer)}</small></td><td>${time}</td><td>${racer.hitsGiven}</td><td>${racer.hitsTaken}</td><td>${racer.crashes}</td></tr>`;
      })
      .join('');
    const record = recordTime(this.track.id);
    this.openMenu({
      title: winner ? `Vyhráva ${winner.name}!` : 'Koniec pretekov',
      text: `<table class="vs-results"><thead><tr><th></th><th>Hráč</th><th>Čas</th><th>Zásahy</th><th>Zásahy do neho</th><th>Nárazy</th></tr></thead><tbody>${rows}</tbody></table>
        <p class="vs-record">${improved ? '🏅 Nový rekord trate: ' : 'Rekord trate: '}${record !== null ? formatTime(record) : '—'}</p>`,
      focus: 0,
      items: [
        { label: 'Odveta', action: () => this.finish('rematch') },
        { label: 'Zmeniť výber', action: () => this.finish('lobby') },
        { label: 'Koniec pretekov', action: () => this.finish('exit') },
      ],
    });
  }

  private openMenu(menu: Menu) {
    this.menu = menu;
    this.menuNode?.remove();
    const node = document.createElement('section');
    node.className = 'vs-panel vs-menu';
    const title = document.createElement('h2');
    title.textContent = menu.title;
    node.append(title);
    if (menu.text) {
      const text = document.createElement('div');
      text.className = 'vs-menu-text';
      if (menu.text.startsWith('<')) text.innerHTML = menu.text;
      else text.textContent = menu.text;
      node.append(text);
    }
    const actions = document.createElement('div');
    actions.className = 'vs-menu-actions';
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
    for (const [i, button] of this.menuNode.querySelectorAll('button').entries()) {
      button.classList.toggle('focused', i === this.menu.focus);
    }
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
      } else if ((presses.back || presses.pause) && this.state !== 'results') {
        this.closeMenu();
        return;
      }
    }
  }

  private closeMenu() {
    this.menu = null;
    this.menuNode?.remove();
    this.menuNode = null;
  }

  private finish(outcome: RaceOutcome) {
    this.closeMenu();
    this.done(outcome);
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.closeMenu();
    for (const racer of this.racers) racer.loadout.cancel();
    for (const entity of this.entities) entity.dispose();
    this.entities = [];
    for (const audio of this.audios) audio.stopEngines();
    this.hud?.dispose();
    this.scene?.dispose();
  }
}

function versusName(racer: Racer) {
  return `${drivers[racer.driverId].name} · ${vehicles[racer.vehicleId].name}`;
}

const recordKey = (track: string) => `xmas-scooter.versus-record.${track}`;

export function recordTime(track: string): number | null {
  try {
    const value = Number.parseFloat(localStorage.getItem(recordKey(track)) ?? '');
    return Number.isFinite(value) ? value : null;
  } catch {
    return null;
  }
}

function saveRecord(track: string, time: number) {
  try {
    localStorage.setItem(recordKey(track), String(time));
  } catch {
    // The record still shows for this race.
  }
}
