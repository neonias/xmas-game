import { drivers, type DriverId } from '../driver-options';
import { vehicles, type VehicleId } from '../vehicle-specs';
import type { World } from '../world';
import { sledCard, sledPortrait } from '../sledding/sled-cards';
import { sledTrack } from '../sledding/sled-track';
import { sledIds, sleds } from '../sledding/sleds';
import { abilities } from './abilities';
import type { DeviceId, Devices } from './devices';
import { playerColors, formatTime } from './hud';
import { icon } from './icon';
import { vehicleProfile, versusDriverIds, versusDrivers, versusVehicleIds } from './profiles';
import type { PlayerSetup } from './race';
import { recordTime } from './race';
import { slickWeapon } from './weapons';
import { tracks, type Track } from './tracks';

type Step = 'driver' | 'vehicle' | 'ready';
type Side = { device: DeviceId | null; step: Step; driver: number; vehicle: number };

export type LobbyResult = { track: Track; players: PlayerSetup[] };

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, parent?: HTMLElement, text?: string) {
  const node = document.createElement(tag);
  node.className = className;
  if (text !== undefined) node.textContent = text;
  parent?.append(node);
  return node;
}

/**
 * Two players pick a side with their own device, then a driver and a vehicle; player 1 picks the track.
 * Each device moves only its own column. Only one player can use the keyboard: there is only one.
 */
export class Lobby {
  readonly root: HTMLElement;
  private readonly sides: [Side, Side] = [
    { device: null, step: 'driver', driver: 0, vehicle: 0 },
    { device: null, step: 'driver', driver: 1, vehicle: 0 },
  ];
  private choosingTrack = false;
  private track = 0;
  private readonly portraits = new Map<string, string>();
  private readonly deviceRow: HTMLElement;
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
    /** Sánkovačka z kopca: sleds instead of vehicles, and its own track. */
    private readonly sled = false,
  ) {
    this.root = el('section', 'vs-panel vs-lobby', parent);
    el('h2', '', this.root, sled ? 'Sánkovačka z kopca pre dvoch' : 'Preteky pre dvoch');
    this.deviceRow = el('div', 'vs-devices', this.root);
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
    if (previous) {
      for (const [i, player] of previous.players.entries()) {
        this.sides[i] = {
          device: player.device,
          step: 'ready',
          driver: versusDriverIds.indexOf(player.driver),
          vehicle: sled ? Math.max(0, sledIds.indexOf(player.sled ?? 'sankostroj')) : versusVehicleIds.indexOf(player.vehicle),
        };
      }
      this.track = Math.max(0, tracks.indexOf(previous.track));
    }
    if (sled) {
      // Each player starts on a different sled.
      this.sides[1].vehicle = previous ? this.sides[1].vehicle : 1;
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

  private sideOf(device: DeviceId) {
    return this.sides.findIndex((side) => side.device === device);
  }

  private driverId(side: Side): DriverId {
    return versusDriverIds[side.driver];
  }

  private vehicleId(side: Side): VehicleId {
    return this.sled ? versusDrivers[this.driverId(side)].defaultVehicle : versusVehicleIds[side.vehicle];
  }

  /** How many vehicles (or sleds) there are to choose from. */
  private get vehicleCount() {
    return this.sled ? sledIds.length : versusVehicleIds.length;
  }

  update(devices: Devices) {
    const connected = devices.list();
    for (const side of this.sides) {
      if (side.device && !connected.includes(side.device)) {
        side.device = null;
        side.step = 'driver';
        this.choosingTrack = false;
      }
    }
    for (const device of connected) {
      const presses = devices.presses(device);
      const index = this.sideOf(device);
      if (index < 0) {
        if (presses.left && !this.sides[0].device) this.claim(0, device);
        else if (presses.right && !this.sides[1].device) this.claim(1, device);
        else if (presses.confirm) {
          const free = this.sides.findIndex((side) => !side.device);
          if (free >= 0) this.claim(free, device);
        } else if (presses.back) {
          this.onExit();
          return;
        }
        continue;
      }
      const side = this.sides[index];
      const turn = Number(presses.right) - Number(presses.left);
      if (this.choosingTrack) {
        if (index === 0) {
          if (turn) this.track = (this.track + turn + tracks.length) % tracks.length;
          if (presses.confirm) {
            this.start();
            return;
          }
          if (presses.back) {
            this.choosingTrack = false;
            side.step = 'vehicle';
          }
        } else if (presses.back) {
          this.choosingTrack = false;
          side.step = 'vehicle';
        }
        continue;
      }
      if (side.step === 'driver') {
        if (turn) side.driver = (side.driver + turn + versusDriverIds.length) % versusDriverIds.length;
        if (presses.confirm) {
          side.step = 'vehicle';
          if (!this.sled) side.vehicle = Math.max(0, versusVehicleIds.indexOf(versusDrivers[this.driverId(side)].defaultVehicle));
        }
        if (presses.back) {
          side.device = null;
        }
      } else if (side.step === 'vehicle') {
        if (turn) side.vehicle = (side.vehicle + turn + this.vehicleCount) % this.vehicleCount;
        if (presses.confirm) side.step = 'ready';
        if (presses.back) side.step = 'driver';
      } else if (presses.back) {
        side.step = 'vehicle';
      }
    }
    if (this.sides.every((side) => side.device && side.step === 'ready')) {
      // The sled run has one track: off it goes.
      if (this.sled) {
        this.start();
        return;
      }
      this.choosingTrack = true;
    }
    this.render(connected, devices);
  }

  private claim(index: number, device: DeviceId) {
    const side = this.sides[index];
    side.device = device;
    side.step = 'driver';
    const other = this.sides[1 - index];
    // Start on a different driver from the other player.
    if (other.device && other.driver === side.driver) side.driver = (side.driver + 1) % versusDriverIds.length;
  }

  private start() {
    const players = this.sides.map((side) => ({
      device: side.device!,
      driver: this.driverId(side),
      vehicle: this.vehicleId(side),
      ...(this.sled ? { sled: sledIds[side.vehicle] } : {}),
    }));
    this.onStart({ track: this.sled ? sledTrack : tracks[this.track], players });
  }

  private render(connected: DeviceId[], devices: Devices) {
    const key = JSON.stringify([connected, this.sides, this.choosingTrack, this.track, this.portraits.size]);
    if (key === this.renderKey) return;
    this.renderKey = key;

    const free = connected.filter((device) => this.sideOf(device) < 0);
    this.deviceRow.replaceChildren(
      ...connected.map((device) => {
        const index = this.sideOf(device);
        const chip = el('span', `vs-chip ${index < 0 ? 'free' : `side-${index}`}`, undefined,
          `${device === 'keyboard' ? '⌨️' : '🎮'} ${devices.name(device)}`);
        if (index >= 0) chip.style.setProperty('--player', playerColors[index]);
        return chip;
      }),
    );

    for (const [i, side] of this.sides.entries()) {
      const column = this.columns[i];
      column.replaceChildren();
      el('h3', '', column, `Hráč ${i + 1}`);
      if (!side.device) {
        el('p', 'vs-empty', column, free.length
          ? `Posuň svoje zariadenie ${i === 0 ? 'doľava (←)' : 'doprava (→)'}.`
          : 'Čaká sa na zariadenie…');
        continue;
      }
      el('p', 'vs-device', column, `${side.device === 'keyboard' ? '⌨️' : '🎮'} ${devices.name(side.device)}`);
      const driverId = this.driverId(side);
      const driver = versusDrivers[driverId];
      const ability = abilities[driver.ability];
      const driverCard = el('div', `vs-card ${side.step === 'driver' ? 'choosing' : ''}`, column);
      const driverPicture = this.portraits.get(`driver:${driverId}`);
      if (driverPicture) {
        const image = el('img', 'vs-portrait', driverCard);
        image.src = driverPicture;
        image.alt = '';
      }
      const driverText = el('div', '', driverCard);
      el('strong', '', driverText, `${side.step === 'driver' ? '◀ ' : ''}${drivers[driverId].name}${side.step === 'driver' ? ' ▶' : ''}`);
      if (this.sled) el('small', '', driverText, 'Na saniach hádže snehové gule; trik má každé sane svoj.').prepend(icon('wp-snowball'));
      else el('small', '', driverText, `${ability.name}: ${ability.description}`).prepend(icon(ability.icon));

      if (side.step !== 'driver' && this.sled) {
        const id = sledIds[side.vehicle];
        sledCard(column, sleds[id], side.step === 'vehicle', this.portraits.get(`sled:${id}`));
      } else if (side.step !== 'driver') {
        const vehicleId = this.vehicleId(side);
        const slick = slickWeapon(vehicleProfile(vehicleId).slick);
        const vehicleCard = el('div', `vs-card ${side.step === 'vehicle' ? 'choosing' : ''}`, column);
        const vehiclePicture = this.portraits.get(`vehicle:${vehicleId}`);
        if (vehiclePicture) {
          const image = el('img', 'vs-portrait', vehicleCard);
          image.src = vehiclePicture;
          image.alt = '';
        }
        const vehicleText = el('div', '', vehicleCard);
        el('strong', '', vehicleText, `${side.step === 'vehicle' ? '◀ ' : ''}${vehicles[vehicleId].name}${side.step === 'vehicle' ? ' ▶' : ''}`);
        el('small', '', vehicleText, `Nástraha: ${slick.name}`).prepend(icon(slick.icon));
      }
      if (side.step === 'ready') el('p', 'vs-ready', column, '✔ Pripravený');
      const keyboard = side.device === 'keyboard';
      el('p', 'vs-step-keys', column, side.step === 'ready'
        ? `${keyboard ? 'Backspace' : 'B'} späť`
        : `${keyboard ? '← →' : '◀ ▶'} vybrať · ${keyboard ? 'Enter' : 'A'} potvrdiť · ${keyboard ? 'Backspace' : 'B'} späť`);
    }

    this.trackRow.hidden = !this.choosingTrack;
    this.trackRow.replaceChildren(
      el('h3', '', undefined, 'Hráč 1 vyberá trať'),
      ...tracks.map((track, i) => {
        const card = el('div', `vs-track ${i === this.track ? 'choosing' : ''}`);
        el('strong', '', card, track.name);
        el('small', '', card, track.description);
        const record = recordTime(track.id);
        el('small', 'vs-track-record', card, `Rekord: ${record !== null ? formatTime(record) : '—'}`);
        return card;
      }),
    );

    const pads = connected.filter((device) => device !== 'keyboard').length;
    this.hint.textContent = this.choosingTrack
      ? 'Hráč 1: ← → vyber trať, Enter / A štart.'
      : pads === 0
        ? 'Pripoj Xbox ovládač a stlač na ňom ľubovoľné tlačidlo. Na klávesnici môže hrať len jeden hráč.'
        : connected.length < 2
          ? 'Na preteky treba dve zariadenia.'
          : `Každý hráč posunie svoje zariadenie na svoju stranu, potom si vyberie postavu a ${this.sled ? 'sane' : 'vozidlo'}.`;
  }

  dispose() {
    this.root.remove();
  }
}
