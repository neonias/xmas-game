import type { RaceWorld } from '../entities';
import type { BoxWeaponId, WeaponId } from '../profiles';
import type { Racer } from '../racer';

export type WeaponTier = 'basic' | 'box' | 'slick';

export type WeaponDef = {
  id: WeaponId | BoxWeaponId | `slick-${string}`;
  name: string;
  /** Emoji shown in the HUD slot. */
  icon: string;
  tier: WeaponTier;
  /** Basic weapons and slicks: seconds to recharge after use. */
  cooldown?: number;
  /** Box weapons: uses per box. */
  charges?: number;
  /** Uses the weapon; returns false if it could not be used now. */
  fire(owner: Racer, world: RaceWorld): boolean;
};
