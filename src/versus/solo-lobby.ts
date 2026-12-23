import { drivers, type DriverId } from '../driver-options';
import { vehicles, type VehicleId } from '../vehicle-specs';
import type { World } from '../world';
import { sledCard, sledPortrait } from '../sledding/sled-cards';
import { sledTrack } from '../sledding/sled-track';
import { sledIds, sleds } from '../sledding/sleds';
import { abilities } from './abilities';
import type { DeviceId, Devices } from './devices';
import { formatTime, playerColors } from './hud';
import { icon } from './icon';
import type { LobbyResult } from './lobby';
import { vehicleProfile, versusDriverIds, versusDrivers, versusVehicleIds } from './profiles';
import { recordTime } from './race';
import { tracks } from './tracks';
import { slickWeapon } from './weapons';

type Step = 'driver' | 'vehicle' | 'opponent' | 'track';
const steps: Step[] = ['driver', 'vehicle', 'opponent', 'track'];

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, parent?: HTMLElement, text?: string) {
  const node = document.createElement(tag);
  node.className = className;
  if (text !== undefined) node.textContent = text;
  parent?.append(node);
  return node;
}

/**
 * The race against the computer: the player picks a driver and a vehicle, then the opponent (who rides
 * their own vehicle) and the track. Any device can do it; the one that starts the race drives.
 */
export class SoloLobby {
  readonly root: HTMLElement;
  private step: Step = 'driver';
  private driver = 0;
  private vehicle = 0;
  private opponent: DriverId;
  private track = 0;
  private device: DeviceId = 'keyboard';
  private readonly portraits = new Map<string, string>();
  private readonly columns: HTMLElement[];
  private readonly trackRow: HTMLElement;
  private readonly hint: HTMLElement;
  private renderKey = '';

  constructor(
    parent: HTMLElement,
    private readonly world: World,
    private readonly onStart: (result: LobbyResult) => void,
    private readonly onExit: () => void,
    previous?: LobbyResult,
    /** Sánkovačka z kopca: sleds instead of vehicles, and its own track (no track to choose). */
    private readonly sled = false,
  ) {
    this.root = el('section', 'vs-panel vs-lobby', parent);
    el('h2', '', this.root, sled ? 'Sánkovačka z kopca proti počítaču' : 'Preteky proti počítaču');
    const sides = el('div', 'vs-sides', this.root);
    this.columns = [0, 1].map((i) => {
      const column = el('div', 'vs-side', sides);
      column.style.setProperty('--player', playerColors[i]);
      return column;
    });
    this.trackRow = el('div', 'vs-tracks', this.root);
    this.hint = el('p', 'vs-hint', this.root);
    const exit = el('button', 'action secondary vs-exit', this.root, sled ? 'Späť' : 'Späť do hry');
    exit.type = 'button';
    exit.addEventListener('click', () => this.onExit());
    this.opponent = versusDriverIds[1];
    const player = previous?.players.find((p) => p.device !== 'bot');
    const bot = previous?.players.find((p) => p.device === 'bot');
    if (previous && player && bot) {
      this.driver = versusDriverIds.indexOf(player.driver);
      this.vehicle = sled ? Math.max(0, sledIds.indexOf(player.sled ?? 'sankostroj')) : versusVehicleIds.indexOf(player.vehicle);
      this.opponent = bot.driver;
      this.device = player.device;
      this.track = Math.max(0, tracks.indexOf(previous.track));
      this.step = sled ? 'opponent' : 'track';
    }
    if (sled) {
      for (const id of sledIds) {
        try {
          this.portraits.set(`sled:${id}`, sledPortrait(this.world.renderer, sleds[id]));
        } catch {
          // The card still shows without a picture.
        }
      }
    }
    for (const id of versusDriverIds) {
      void this.world.driverPortrait(id).then((url) => {
        this.portraits.set(`driver:${id}`, url);
        this.renderKey = '';
      }).catch(() => undefined);
    }
    for (const id of versusVehicleIds) {
      try {
        this.portraits.set(`vehicle:${id}`, this.world.vehiclePortrait(id));
      } catch {
        // The name still shows without a picture.
      }
    }
  }

  private get driverId(): DriverId {
    return versusDriverIds[this.driver];
  }

  private get vehicleId(): VehicleId {
    return this.sled ? versusDrivers[this.driverId].defaultVehicle : versusVehicleIds[this.vehicle];
  }

  /** The computer's sled: the next one after the player's. */
  private get rivalSled() {
    return sledIds[(this.vehicle + 1) % sledIds.length];
  }

  /** The opponents to choose from: every driver but the player's own. */
  private get opponents() {
    return versusDriverIds.filter((id) => id !== this.driverId);
  }

  update(devices: Devices) {
    for (const device of devices.list()) {
      const presses = devices.presses(device);
      const turn = Number(presses.right) - Number(presses.left);
      if (turn || presses.confirm) this.device = device;
      if (presses.back) {
        if (this.step === 'driver') {
          this.onExit();
          return;
        }
        this.step = steps[steps.indexOf(this.step) - 1];
        continue;
      }
      if (turn) this.turn(turn);
      if (presses.confirm) {
        // The sled run has one track: it starts once the opponent is chosen.
        if (this.step === 'track' || (this.sled && this.step === 'opponent')) {
          this.start();
          return;
        }
        this.confirm();
      }
    }
    this.render(devices);
  }

  private turn(by: number) {
    const wrap = (value: number, length: number) => (value + by + length) % length;
    if (this.step === 'driver') this.driver = wrap(this.driver, versusDriverIds.length);
    else if (this.step === 'vehicle') this.vehicle = wrap(this.vehicle, this.sled ? sledIds.length : versusVehicleIds.length);
    else if (this.step === 'opponent') {
      const list = this.opponents;
      this.opponent = list[wrap(Math.max(0, list.indexOf(this.opponent)), list.length)];
    } else this.track = wrap(this.track, tracks.length);
  }

  private confirm() {
    if (this.step === 'driver') {
      if (!this.sled) this.vehicle = Math.max(0, versusVehicleIds.indexOf(versusDrivers[this.driverId].defaultVehicle));
      if (this.opponent === this.driverId) this.opponent = this.opponents[0];
    }
    this.step = steps[steps.indexOf(this.step) + 1];
  }

  private start() {
    const sledding = this.sled;
    this.onStart({
      track: sledding ? sledTrack : tracks[this.track],
      players: [
        { device: this.device, driver: this.driverId, vehicle: this.vehicleId, ...(sledding ? { sled: sledIds[this.vehicle] } : {}) },
        {
          device: 'bot',
          driver: this.opponent,
          vehicle: versusDrivers[this.opponent].defaultVehicle,
          ...(sledding ? { sled: this.rivalSled } : {}),
        },
      ],
    });
  }

  /** `iconId` puts the icon of an ability or slick before the text. */
  private card(column: HTMLElement, kind: 'driver' | 'vehicle', id: string, title: string, text: string, choosing: boolean, iconId?: string) {
    const card = el('div', `vs-card ${choosing ? 'choosing' : ''}`, column);
    const picture = this.portraits.get(`${kind}:${id}`);
    if (picture) {
      const image = el('img', 'vs-portrait', card);
      image.src = picture;
      image.alt = '';
    }
    const body = el('div', '', card);
    el('strong', '', body, choosing ? `◀ ${title} ▶` : title);
    const line = el('small', '', body, text);
    if (iconId) line.prepend(icon(iconId));
  }

  private render(devices: Devices) {
    const key = JSON.stringify([this.step, this.driver, this.vehicle, this.opponent, this.track, this.device, this.portraits.size]);
    if (key === this.renderKey) return;
    this.renderKey = key;
    const keyboard = this.device === 'keyboard';
    const keys = `${keyboard ? '← →' : '◀ ▶'} vybrať · ${keyboard ? 'Enter' : 'A'} potvrdiť · ${keyboard ? 'Backspace' : 'B'} späť`;

    const [mine, theirs] = this.columns;
    mine.replaceChildren();
    el('h3', '', mine, 'Ty');
    el('p', 'vs-device', mine, `${keyboard ? '⌨️' : '🎮'} ${devices.name(this.device)}`);
    const driver = versusDrivers[this.driverId];
    const ability = abilities[driver.ability];
    if (this.sled) this.card(mine, 'driver', this.driverId, drivers[this.driverId].name, 'Na saniach hádže snehové gule; trik má každé sane svoj.', this.step === 'driver', 'wp-snowball');
    else this.card(mine, 'driver', this.driverId, drivers[this.driverId].name, `${ability.name}: ${ability.description}`, this.step === 'driver', ability.icon);
    if (this.step !== 'driver' && this.sled) {
      const id = sledIds[this.vehicle];
      sledCard(mine, sleds[id], this.step === 'vehicle', this.portraits.get(`sled:${id}`));
    } else if (this.step !== 'driver') {
      const slick = slickWeapon(vehicleProfile(this.vehicleId).slick);
      this.card(mine, 'vehicle', this.vehicleId, vehicles[this.vehicleId].name, `Nástraha: ${slick.name}`, this.step === 'vehicle', slick.icon);
    }
    if (this.step === 'driver' || this.step === 'vehicle') el('p', 'vs-step-keys', mine, keys);
    else el('p', 'vs-ready', mine, '✔ Pripravený');

    theirs.replaceChildren();
    el('h3', '', theirs, 'Súper');
    if (this.step === 'driver' || this.step === 'vehicle') {
      el('p', 'vs-empty', theirs, `Súpera vyberieš po ${this.sled ? 'saniach' : 'vozidle'}.`);
    } else if (this.sled) {
      this.card(theirs, 'driver', this.opponent, drivers[this.opponent].name, 'Počítač. Hádže gule a trik saní tiež použije.', this.step === 'opponent', 'wp-snowball');
      const id = this.rivalSled;
      sledCard(theirs, sleds[id], false, this.portraits.get(`sled:${id}`), 'Počítač jazdí na týchto saniach.');
      if (this.step === 'opponent') el('p', 'vs-step-keys', theirs, keys.replace('potvrdiť', 'štart'));
    } else {
      const rival = versusDrivers[this.opponent];
      const rivalAbility = abilities[rival.ability];
      this.card(theirs, 'driver', this.opponent, drivers[this.opponent].name, `${rivalAbility.name}: ${rivalAbility.description}`, this.step === 'opponent', rivalAbility.icon);
      this.card(theirs, 'vehicle', rival.defaultVehicle, vehicles[rival.defaultVehicle].name, 'Jazdí na svojom vozidle.', false);
      if (this.step === 'opponent') el('p', 'vs-step-keys', theirs, keys);
      else el('p', 'vs-ready', theirs, '✔ Pripravený');
    }

    this.trackRow.hidden = this.step !== 'track';
    this.trackRow.replaceChildren(
      el('h3', '', undefined, 'Vyber trať'),
      ...tracks.map((track, i) => {
        const card = el('div', `vs-track ${i === this.track ? 'choosing' : ''}`);
        el('strong', '', card, track.name);
        el('small', '', card, track.description);
        const record = recordTime(track.id, true);
        el('small', 'vs-track-record', card, `Tvoj rekord: ${record !== null ? formatTime(record) : '—'}`);
        return card;
      }),
    );

    this.hint.textContent =
      this.sled && this.step === 'opponent'
        ? `${keyboard ? '← →' : '◀ ▶'} vyber súpera, ${keyboard ? 'Enter' : 'A'} štart · ${keyboard ? 'Backspace' : 'B'} späť.`
        : this.step === 'track'
        ? `${keyboard ? '← →' : '◀ ▶'} vyber trať, ${keyboard ? 'Enter' : 'A'} štart · ${keyboard ? 'Backspace' : 'B'} späť.`
        : 'Hrať môžeš na klávesnici aj na ovládači.';
  }

  dispose() {
    this.root.remove();
  }
}
