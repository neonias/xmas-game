import { design as lopar } from './lopar';
import { design as rohacky } from './rohacky';
import { design as sankostroj } from './sankostroj';
import type { SledDesign, SledId } from './types';

export type { SledDesign, SledId, SledRig, SledStats } from './types';

export const sleds: Record<SledId, SledDesign> = { sankostroj, lopar, rohacky };
/** In the order of the selection screen. */
export const sledIds: SledId[] = ['sankostroj', 'lopar', 'rohacky'];

/** Stat names for the selection cards. */
export const sledStatNames: [keyof SledDesign['stats'], string][] = [
  ['speed', 'Rýchlosť'],
  ['acceleration', 'Zrýchlenie'],
  ['steering', 'Zatáčanie'],
  ['weight', 'Váha'],
];
