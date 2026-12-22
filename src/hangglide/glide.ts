import type { ModeKind } from '../skydive/skydive';
import { GlideFlight } from './flight';

/** The hang-glider flight for Paťo and Mima, run by the same mode as the skydive. */
export const glideKind: ModeKind = {
  title: 'Let na rogale',
  intro: 'Z kopca cez kaňon a jaskyňu až domov do Dolných Otrokoviec. A možno aj babka.',
  loading: 'Rozkladáme rogalá…',
  create: (...args) => GlideFlight.create(...args),
};
