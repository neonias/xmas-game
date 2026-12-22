import './skydive.css';
import type { ScooterAudio } from '../audio';
import type { World } from '../world';
import { Devices, type DeviceId } from '../versus/devices';
import { SkydiveJump, type JumpOutcome } from './jump';
import { SkydiveSetup } from './setup';
import { SkydiveSounds } from './sounds';

/** One run of a mode: the jump or the hang-glider flight. */
export type Run = { frame(dt: number, devices: Devices): void; dispose(): void };

/** What differs between the skydive and the hang-glider flight: the texts and how a run is made. */
export type ModeKind = {
  title: string;
  intro: string;
  loading: string;
  create(world: World, devices: [DeviceId, DeviceId], root: HTMLElement, sounds: SkydiveSounds, done: (outcome: JumpOutcome) => void): Promise<Run>;
};

const skydiveKind: ModeKind = {
  title: 'Zoskok s padákom',
  intro: 'Štyritisíc metrov, dvaja skokani, jeden terč. A možno aj babka.',
  loading: 'Štartujeme lietadlo…',
  create: (...args) => SkydiveJump.create(...args),
};

/**
 * The skydive for Paťo and Mima, opened from the secret menu, and the hang-glider flight made the same
 * way (`kind`). It runs apart from the story like the race mode: the story waits, and closing it
 * returns there.
 */
export class SkydiveMode {
  active = false;
  private readonly devices = new Devices();
  private readonly root: HTMLElement;
  private readonly loading: HTMLElement;
  private setup: SkydiveSetup | null = null;
  private jump: Run | null = null;
  private sounds: SkydiveSounds | null = null;
  private last?: [DeviceId, DeviceId];
  private starting = false;

  constructor(
    private readonly world: World,
    private readonly story: ScooterAudio,
    parent: HTMLElement,
    private readonly onExit: () => void,
    private readonly kind: ModeKind = skydiveKind,
  ) {
    this.root = document.createElement('div');
    this.root.className = 'versus skydive';
    this.root.hidden = true;
    this.loading = document.createElement('p');
    this.loading.className = 'vs-loading';
    this.loading.textContent = kind.loading;
    this.loading.hidden = true;
    this.root.append(this.loading);
    parent.append(this.root);
  }

  open() {
    if (this.active) return;
    this.active = true;
    this.root.hidden = false;
    this.devices.listen();
    this.devices.poll();
    this.showSetup();
  }

  private showSetup() {
    this.setup?.dispose();
    this.root.classList.add('vs-in-lobby');
    this.setup = new SkydiveSetup(this.root, this.world, (devices) => void this.start(devices), () => this.close(), this.last, this.kind.title, this.kind.intro);
  }

  private async start(devices: [DeviceId, DeviceId]) {
    if (this.starting) return;
    this.starting = true;
    this.last = devices;
    this.setup?.dispose();
    this.setup = null;
    this.loading.hidden = false;
    this.sounds?.dispose();
    this.sounds = new SkydiveSounds();
    this.sounds.muted = this.story.muted;
    try {
      const jump = await this.kind.create(this.world, devices, this.root, this.sounds, (outcome) => this.finished(outcome));
      if (!this.active) {
        jump.dispose();
        return;
      }
      this.root.classList.remove('vs-in-lobby');
      this.jump = jump;
      // For headless checks on the dev server only: the running jump, to read its phase or speed it up.
      if (import.meta.env.DEV) (window as unknown as { __mode?: unknown }).__mode = jump;
    } catch (error) {
      console.error(`${this.kind.title}: nepodarilo sa pripraviť.`, error);
      this.showSetup();
    } finally {
      this.loading.hidden = true;
      this.starting = false;
    }
  }

  private finished(outcome: JumpOutcome) {
    this.jump?.dispose();
    this.jump = null;
    if (outcome === 'again' && this.last) void this.start(this.last);
    else this.close();
  }

  frame(dt: number) {
    this.devices.poll();
    if (this.jump) this.jump.frame(dt, this.devices);
    else this.setup?.update(this.devices);
  }

  close() {
    if (!this.active) return;
    this.active = false;
    this.jump?.dispose();
    this.jump = null;
    this.setup?.dispose();
    this.setup = null;
    this.sounds?.dispose();
    this.sounds = null;
    this.devices.stop();
    this.root.hidden = true;
    this.world.refreshSize();
    this.onExit();
  }
}
