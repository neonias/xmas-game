import './versus.css';
import { ScooterAudio } from '../audio';
import type { World } from '../world';
import { Devices } from './devices';
import { Lobby, type LobbyResult } from './lobby';
import { SoloLobby } from './solo-lobby';
import { VersusRace, type RaceOutcome } from './race';

/** Two players on a split screen, or one player against the computer. */
export type VersusKind = 'duel' | 'solo';

/**
 * The race mode, for two players or against the computer. It runs apart from the story: while it is open the story's loop and keys
 * are idle, and closing it returns to the story exactly where it was.
 */
export class VersusMode {
  active = false;
  private readonly devices = new Devices();
  private readonly root: HTMLElement;
  private readonly loading: HTMLElement;
  private lobby: Lobby | SoloLobby | null = null;
  private race: VersusRace | null = null;
  private kind: VersusKind = 'duel';
  /** The last choices of each kind, for "Zmeniť výber" and the next time the mode opens. */
  private readonly last: Partial<Record<VersusKind, LobbyResult>> = {};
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

  open(kind: VersusKind = 'duel') {
    if (this.active) return;
    this.active = true;
    this.kind = kind;
    // Each player's sounds on their side of the screen; one player hears everything in the middle.
    this.audios[0].pan = kind === 'solo' ? 0 : -0.65;
    this.audios[1].pan = kind === 'solo' ? 0 : 0.65;
    this.root.hidden = false;
    for (const audio of this.audios) audio.muted = this.story.muted;
    this.devices.listen();
    this.devices.poll();
    this.showLobby();
  }

  private showLobby() {
    this.lobby?.dispose();
    this.root.classList.add('vs-in-lobby');
    const Choice = this.kind === 'solo' ? SoloLobby : Lobby;
    this.lobby = new Choice(this.root, this.world, (result) => void this.start(result), () => this.close(), this.last[this.kind]);
  }

  private async start(result: LobbyResult) {
    if (this.starting) return;
    this.starting = true;
    this.last[this.kind] = result;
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
    const last = this.last[this.kind];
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
