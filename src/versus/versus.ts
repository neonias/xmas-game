import './versus.css';
import { ScooterAudio } from '../audio';
import { SledChoice } from '../sledding/sled-choice';
import type { World } from '../world';
import { Devices } from './devices';
import { Lobby, type LobbyResult } from './lobby';
import { SoloLobby } from './solo-lobby';
import { VersusRace, type RaceOutcome } from './race';

/** Two players on a split screen, or one player against the computer. */
export type VersusKind = 'duel' | 'solo';
/** The usual races, or "Sánkovačka z kopca" on sleds (src/sledding), which has its own button. */
export type VersusVariant = 'race' | 'sled';

/**
 * The race mode, for two players or against the computer. It runs apart from the story: while it is open the story's loop and keys
 * are idle, and closing it returns to the story exactly where it was.
 */
export class VersusMode {
  active = false;
  private readonly devices = new Devices();
  private readonly root: HTMLElement;
  private readonly loading: HTMLElement;
  private lobby: Lobby | SoloLobby | SledChoice | null = null;
  private race: VersusRace | null = null;
  private kind: VersusKind = 'duel';
  private variant: VersusVariant = 'race';
  /** The sled run is open (its lobby or race): it has the Christmas song. */
  get sledding() {
    return this.active && this.variant === 'sled';
  }
  /** The last choices of each kind and variant, for "Zmeniť výber" and the next time the mode opens. */
  private readonly last: Partial<Record<`${VersusVariant}-${VersusKind}`, LobbyResult>> = {};
  /** One sound source per player, panned to their side of the screen. */
  private readonly audios = [new ScooterAudio(), new ScooterAudio()];
  private starting = false;

  constructor(
    private readonly world: World,
    private readonly story: ScooterAudio,
    parent: HTMLElement,
    private readonly onExit: () => void,
  ) {
    this.root = document.createElement('div');
    this.root.className = 'versus';
    this.root.hidden = true;
    this.loading = document.createElement('p');
    this.loading.className = 'vs-loading';
    this.loading.textContent = 'Pripravujem trať…';
    this.loading.hidden = true;
    this.root.append(this.loading);
    parent.append(this.root);
  }

  /** `kind` null asks first (the sled run's own button): two players, or against the computer. */
  open(kind: VersusKind | null = 'duel', variant: VersusVariant = 'race') {
    if (this.active) return;
    this.active = true;
    this.variant = variant;
    this.root.hidden = false;
    for (const audio of this.audios) audio.muted = this.story.muted;
    this.devices.listen();
    this.devices.poll();
    if (kind) this.choose(kind);
    else this.showChoice();
  }

  private choose(kind: VersusKind) {
    this.kind = kind;
    // Each player's sounds on their side of the screen; one player hears everything in the middle.
    this.audios[0].pan = kind === 'solo' ? 0 : -0.65;
    this.audios[1].pan = kind === 'solo' ? 0 : 0.65;
    this.showLobby();
  }

  private showChoice() {
    this.lobby?.dispose();
    this.root.classList.add('vs-in-lobby');
    this.lobby = new SledChoice(this.root, (kind) => this.choose(kind), () => this.close(), this.kind);
  }

  private get lastKey() {
    return `${this.variant}-${this.kind}` as const;
  }

  private showLobby() {
    this.lobby?.dispose();
    this.root.classList.add('vs-in-lobby');
    const Choice = this.kind === 'solo' ? SoloLobby : Lobby;
    const sled = this.variant === 'sled';
    // Back from the sled lobby goes to the choice of two players or the computer.
    const back = sled ? () => this.showChoice() : () => this.close();
    this.lobby = new Choice(this.root, this.world, (result) => void this.start(result), back, this.last[this.lastKey], sled);
  }

  private async start(result: LobbyResult) {
    if (this.starting) return;
    this.starting = true;
    this.last[this.lastKey] = result;
    this.lobby?.dispose();
    this.lobby = null;
    this.loading.hidden = false;
    try {
      const race = await VersusRace.create(this.world, result.track, result.players, this.audios, this.root, (outcome) =>
        this.finished(outcome),
      );
      if (!this.active) {
        race.dispose();
        return;
      }
      this.root.classList.remove('vs-in-lobby');
      this.race = race;
      // For checking the mode in development: the running race.
      if (import.meta.env.DEV) (window as unknown as { __versus?: VersusRace }).__versus = race;
    } catch (error) {
      console.error('Preteky sa nepodarilo pripraviť.', error);
      this.showLobby();
    } finally {
      this.loading.hidden = true;
      this.starting = false;
    }
  }

  private finished(outcome: RaceOutcome) {
    this.race?.dispose();
    this.race = null;
    const last = this.last[this.lastKey];
    if (outcome === 'rematch' && last) void this.start(last);
    else if (outcome === 'lobby') this.showLobby();
    else this.close();
  }

  frame(dt: number) {
    this.devices.poll();
    if (this.race) this.race.frame(dt, this.devices);
    else this.lobby?.update(this.devices);
  }

  close() {
    if (!this.active) return;
    this.active = false;
    this.race?.dispose();
    this.race = null;
    this.lobby?.dispose();
    this.lobby = null;
    for (const audio of this.audios) audio.stopEngines();
    this.devices.stop();
    this.root.hidden = true;
    this.world.refreshSize();
    this.onExit();
  }
}
