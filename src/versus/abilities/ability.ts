import type { RaceWorld } from '../entities';
import type { AbilityId } from '../profiles';
import type { Racer } from '../racer';

/** A running ability. */
export interface AbilityRun {
  /** Advances by `dt`; returns false once the ability is over. */
  update(dt: number): boolean;
  /** Stops at once, e.g. when the race ends; must restore the rider. */
  cancel(): void;
  /** 0–1 of the effect left, for the HUD. */
  readonly remaining: number;
  /** Other weapons cannot be used meanwhile (Mirka needs both hands). */
  readonly busyHands?: boolean;
}

export type AbilityDef = {
  /** The drivers' abilities, or a sled's trick in the sled race (src/sledding/specials.ts). */
  id: AbilityId | `sled-${string}`;
  name: string;
  /** Its icon in the HUD slot and the lobby: a symbol of the sprite in app/index.html (see ../icon.ts). */
  icon: string;
  /** One sentence for the lobby. */
  description: string;
  /** Seconds to recharge, counted from the end of the effect. */
  cooldown: number;
  canUse?(owner: Racer, world: RaceWorld): boolean;
  start(owner: Racer, world: RaceWorld): AbilityRun;
};
