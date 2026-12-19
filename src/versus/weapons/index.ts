import type { WeaponId } from '../profiles';
import { snowball } from './snowball';
import type { WeaponDef } from './weapon';

export { slickWeapon } from './slick';
export { boxWeapons, boxWeaponIds } from './box-weapons';
export type { WeaponDef } from './weapon';

/** Basic weapons a driver profile can list. */
export const weapons: Record<WeaponId, WeaponDef> = { snowball };
