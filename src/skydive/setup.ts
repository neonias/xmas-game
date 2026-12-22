import type { World } from '../world';
import type { DeviceId, Devices } from '../versus/devices';
import { jumperColors } from './hud';
import { JUMPERS } from './lines';
import { createMima } from './mima-model';

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, parent?: HTMLElement, text?: string) {
  const node = document.createElement(tag);
  node.className = className;
  if (text !== undefined) node.textContent = text;
  parent?.append(node);
  return node;
}

/**
 * Before the jump: Paťo takes the left side, Mima the right. Each player moves their device to their
 * side, then both confirm. Only one of them can use the keyboard.
 */
export class SkydiveSetup {
  readonly root: HTMLElement;
  private readonly sides: [DeviceId | null, DeviceId | null] = [null, null];
  private readonly ready = [false, false];
  private readonly deviceRow: HTMLElement;
  private readonly columns: HTMLElement[];
  private readonly hint: HTMLElement;
  private readonly portraits: (string | null)[] = [null, null];
  private renderKey = '';

  constructor(
    parent: HTMLElement,
    world: World,
    private readonly onStart: (devices: [DeviceId, DeviceId]) => void,
    private readonly onExit: () => void,
    previous?: [DeviceId, DeviceId],
    title = 'Zoskok s padákom',
    intro = 'Štyritisíc metrov, dvaja skokani, jeden terč. A možno aj babka.',
  ) {
    this.root = el('section', 'sd-panel sd-setup', parent);
    el('h2', '', this.root, title);
    el('p', 'sd-setup-intro', this.root, intro);
    this.deviceRow = el('div', 'vs-devices', this.root);
    const sides = el('div', 'vs-sides', this.root);
    this.columns = [0, 1].map((i) => {
      const column = el('div', 'vs-side', sides);
      column.style.setProperty('--player', jumperColors[i]);
      return column;
    });
    this.hint = el('p', 'vs-hint', this.root);
    const exit = el('button', 'action secondary vs-exit', this.root, 'Späť do hry');
    exit.type = 'button';
    exit.addEventListener('click', () => this.onExit());
    if (previous) {
      this.sides[0] = previous[0];
      this.sides[1] = previous[1];
    }
    const portrait = (i: number, url: string) => {
      this.portraits[i] = url;
      this.renderKey = '';
    };
    void world.driverPortrait('patrik').then((url) => portrait(0, url)).catch(() => undefined);
    void createMima(world.currentTheme === 'cartoon')
      .then((mima) => portrait(1, mima.portrait(world.renderer)))
      .catch(() => undefined);
  }

  private sideOf(device: DeviceId) {
    return this.sides.indexOf(device);
  }

  update(devices: Devices) {
    const connected = devices.list();
    for (const [i, device] of this.sides.entries()) {
      if (device && !connected.includes(device)) {
        this.sides[i] = null;
        this.ready[i] = false;
      }
    }
    for (const device of connected) {
      const presses = devices.presses(device);
      const index = this.sideOf(device);
      if (index < 0) {
        if (presses.left && !this.sides[0]) this.sides[0] = device;
        else if (presses.right && !this.sides[1]) this.sides[1] = device;
        else if (presses.confirm) {
          const free = this.sides.findIndex((side) => !side);
          if (free >= 0) this.sides[free] = device;
        } else if (presses.back) {
          this.onExit();
          return;
        }
        continue;
      }
      if (presses.confirm) this.ready[index] = true;
      if (presses.back) {
        if (this.ready[index]) this.ready[index] = false;
        else this.sides[index] = null;
      }
    }
    if (this.sides[0] && this.sides[1] && this.ready.every(Boolean)) {
      this.onStart([this.sides[0], this.sides[1]]);
      return;
    }
    this.render(connected, devices);
  }

  private render(connected: DeviceId[], devices: Devices) {
    const key = JSON.stringify([connected, this.sides, this.ready, this.portraits.map(Boolean)]);
    if (key === this.renderKey) return;
    this.renderKey = key;
    this.deviceRow.replaceChildren(
      ...connected.map((device) => {
        const index = this.sideOf(device);
        const chip = el('span', `vs-chip ${index < 0 ? 'free' : `side-${index}`}`, undefined,
          `${device === 'keyboard' ? '⌨️' : '🎮'} ${devices.name(device)}`);
        if (index >= 0) chip.style.setProperty('--player', jumperColors[index]);
        return chip;
      }),
    );
    const free = connected.filter((device) => this.sideOf(device) < 0);
    for (const [i, column] of this.columns.entries()) {
      column.replaceChildren();
      el('h3', '', column, JUMPERS[i].name);
      const picture = this.portraits[i];
      if (picture) {
        const image = el('img', 'sd-portrait', column);
        image.src = picture;
        image.alt = '';
      }
      const device = this.sides[i];
      if (!device) {
        el('p', 'vs-empty', column, free.length
          ? `Posuň svoje zariadenie ${i === 0 ? 'doľava (←)' : 'doprava (→)'}.`
          : 'Čaká sa na zariadenie…');
        continue;
      }
      el('p', 'vs-device', column, `${device === 'keyboard' ? '⌨️' : '🎮'} ${devices.name(device)}`);
      const keyboard = device === 'keyboard';
      if (this.ready[i]) el('p', 'vs-ready', column, '✔ Pripravený');
      else el('p', 'vs-step-keys', column, `${keyboard ? 'Enter alebo E' : 'A'}: som pripravený · ${keyboard ? 'Backspace' : 'B'}: späť`);
    }
    const pads = connected.filter((device) => device !== 'keyboard').length;
    this.hint.textContent = pads === 0
      ? 'Pripoj Xbox ovládač a stlač na ňom ľubovoľné tlačidlo. Na klávesnici môže hrať len jeden hráč.'
      : connected.length < 2
        ? 'Hrajú dvaja: treba dve zariadenia.'
        : 'Paťo si posunie zariadenie doľava, Mima doprava. Potom obaja potvrdia.';
  }

  dispose() {
    this.root.remove();
  }
}
