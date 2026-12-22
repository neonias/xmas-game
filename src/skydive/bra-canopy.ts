import { BraWing } from '../hangglide/glider';
import { Canopy } from './canopy';

/**
 * Mima's oversized bra as Paťo's spare canopy: it opens, flies and fails like a canopy (a collapse
 * snaps a strap), but looks like the bra from the hang-glider flight.
 */
export class BraCanopy extends Canopy {
  private readonly bra = new BraWing();

  constructor() {
    super('#f07aa8');
    // Only the bra shows, not the canopy's cells and lines.
    for (const part of [...this.children]) part.visible = false;
    this.add(this.bra);
  }

  override update(dt: number) {
    this.visible = this.state !== 'packed' && this.inflate > 0.01;
    this.bra.inflate = this.inflate;
    this.bra.snapped = this.state === 'collapsing';
    this.bra.update(dt);
  }
}
