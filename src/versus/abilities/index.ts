import type { AbilityId } from '../profiles';
import type { AbilityDef } from './ability';
import { dishThrow } from './dish-throw';
import { dogTow } from './dog-tow';
import { gavelThrow } from './gavel-throw';
import { musclePush } from './muscle-push';
import { teleport } from './teleport';

export type { AbilityDef, AbilityRun } from './ability';

export const abilities: Record<AbilityId, AbilityDef> = {
  'dish-throw': dishThrow,
  'dog-tow': dogTow,
  'muscle-push': musclePush,
  teleport,
  'gavel-throw': gavelThrow,
};
