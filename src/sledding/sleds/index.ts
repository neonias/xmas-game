import { design as kravsky } from './kravsky';
import { design as lopar } from './lopar';
import { design as sankostroj } from './sankostroj';
import type { SledDesign, SledId } from './types';
import { design as vana } from './vana';
import { design as vozik } from './vozik';

export type { SledDesign, SledId, SledRig, SledStats } from './types';

export const sleds: Record<SledId, SledDesign> = { sankostroj, lopar, vana, kravsky, vozik };
/** In the order of the selection screen. */
export const sledIds: SledId[] = ['sankostroj', 'lopar', 'vana', 'kravsky', 'vozik'];

/** Stat names for the selection cards. */
export const sledStatNames: [keyof SledDesign['stats'], string][] = [
  ['speed', 'Rýchlosť'],
  ['acceleration', 'Zrýchlenie'],
  ['steering', 'Zatáčanie'],
  ['weight', 'Váha'],
];
