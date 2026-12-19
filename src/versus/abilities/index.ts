import type { AbilityId } from '../profiles';
import type { AbilityDef } from './ability';
import { dishThrow } from './dish-throw';
import { dogTow } from './dog-tow';
import { flowerSeed } from './flower-seed';
import { forklift } from './forklift';
import { gavelThrow } from './gavel-throw';
import { iceQueen } from './ice-queen';
import { musclePush } from './muscle-push';
import { teleport } from './teleport';

export type { AbilityDef, AbilityRun } from './ability';

export const abilities: Record<AbilityId, AbilityDef> = {
  'dish-throw': dishThrow,
  'dog-tow': dogTow,
  'muscle-push': musclePush,
  teleport,
  'gavel-throw': gavelThrow,
  'flower-seed': flowerSeed,
  'ice-queen': iceQueen,
  forklift,
};
