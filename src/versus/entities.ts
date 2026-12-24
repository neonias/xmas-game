import type { Group, Object3D } from 'three';
import type { Announcement } from './announcer';
import type { Racer } from './racer';
import type { Track } from './tracks';

/** A patch of road to keep out of, as the computer driver sees it. */
export type Danger = { at: number; lane: number; halfAlong: number; halfAcross: number };

/** Anything that lives on the track for a while: snowballs, slicks, plates, portals. */
export interface Entity {
  /** Advances by `dt`; returns false once it is gone. */
  update(dt: number): boolean;
  dispose(): void;
  /** Where on the road it would catch `racer`, if it would: the computer driver steers around it. */
  danger?(racer: Racer): Danger | null;
}

export type RaceSound =
  | 'throw'
  | 'hit'
  | 'shatter'
  | 'splat'
  | 'pickup'
  | 'boost'
  | 'whistle'
  | 'teleport'
  | 'bark'
  | 'denied'
  | 'muscle'
  | 'honk'
  /** Mato turns into Elza: her music starts; 'elza-end' fades it out. */
  | 'elza'
  | 'elza-end'
  /** Zdenka's vehicle turns into a forklift ('forklift') and back ('forklift-end'). */
  | 'forklift'
  | 'forklift-end'
  /** The church bells scaring the dog teams (Sánkovačka z kopca). */
  | 'bells'
  /** The carol singers from a present on the sled course (Koledníci). */
  | 'carols'
  /** The cow coming to push the Kravský Expres (Sánkovačka z kopca). */
  | 'moo';

/** Effects drawn over one player's half of the screen. */
export type ScreenEffect = 'dust' | 'rainbow' | 'flash' | 'hit' | 'feathers' | 'letters' | 'snow' | 'bubbles';

/** What weapons and abilities may use of the running race. */
export interface RaceWorld {
  readonly racers: readonly Racer[];
  readonly track: Track;
  /** Scene group for entity meshes. */
  readonly effects: Group;
  readonly clock: number;
  /** The cartoon theme is on: models brought in mid-race take its look. */
  readonly cartoon: boolean;
  spawn(entity: Entity): void;
  sound(kind: RaceSound, racer?: Racer): void;
  /** Perhaps the village loudspeaker comments on it: by chance, never too often. */
  announce(occasion: Announcement): void;
  screen(racer: Racer, effect: ScreenEffect, seconds: number): void;
  /** A speech bubble over the racer, seen by both players. */
  say(racer: Racer, text: string, seconds: number): void;
  /** A speech bubble over any object (a villager by the road), `height` metres above it. */
  sayAt(anchor: Object3D, text: string, seconds: number, height?: number): void;
}

export const rivalsOf = (world: RaceWorld, racer: Racer) => world.racers.filter((other) => other !== racer);
