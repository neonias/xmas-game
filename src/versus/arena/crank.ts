import { MathUtils, Vector3 } from 'three';
import { idleControls, type ArenaContext, type ArenaGame, type ArenaSound, type Controls, type PlayerStatus } from './arena';

/** Turns of the crank (one press each, alternating ← and →) to lift an arm. */
const PRESSES = 28;

/** Each player cranks up their own arm of the barrier: alternate ← and → as fast as you can. */
export class CrankRace implements ArenaGame {
  readonly id = 'crank';
  readonly title = 'Kto skôr zdvihne rampu';
  readonly goal = 'Točte kľukou: striedajte ← a → čo najrýchlejšie!';
  /** The minigame happens at the barrier, not before it. */
  readonly focusZ = 0.8;
  winner: 0 | 1 | null = null;
  private readonly progress: [number, number] = [0, 0];
  private readonly last: ('left' | 'right' | null)[] = [null, null];
  private readonly turn: [number, number] = [0, 0];
  private readonly wrong: [number, number] = [0, 0];
  private time = 0;
  /** Seconds to the computer's next turn of the crank, by index. */
  private readonly next: [number, number] = [0.5, 0.5];

  constructor(private readonly context: ArenaContext) {
    if (context.early !== null) this.progress[context.early] = 2 / PRESSES;
  }

  readonly briefing = {
    goal: 'Zdvihni rampu skôr ako súper',
    how: 'Toč kľukou: stláčaj rýchlo po sebe ← a →. Dvakrát tá istá strana sa nepočíta.',
  };

  controls(keyboard: boolean): [string, string][] {
    return keyboard ? [['← a → striedavo', 'otočenie kľuky']] : [['Kríž alebo páčka ← a → striedavo', 'otočenie kľuky']];
  }

  keys(keyboard: boolean) {
    return keyboard ? 'Striedaj ← a →' : 'Striedaj ← a → na krížovom ovládači';
  }

  start() {}

  status(index: 0 | 1): PlayerStatus {
    return { value: this.progress[index], max: 1, text: `${Math.round(this.progress[index] * 100)} %` };
  }

  cue() {
    return null;
  }

  speech(index: 0 | 1) {
    return this.wrong[index] > 0 ? 'Na druhú stranu!' : null;
  }

  music() {
    return 'fight' as const;
  }

  /** The computer cranks about four times a second, a little unevenly: a quick player beats it. */
  botControls(index: 0 | 1, dt: number): Controls {
    const c = idleControls();
    this.next[index] -= dt;
    if (this.next[index] <= 0) {
      this.next[index] = 0.21 + Math.random() * 0.08;
      c.presses[this.last[index] === 'left' ? 'right' : 'left'] = true;
    }
    return c;
  }

  update(dt: number, controls: [Controls, Controls]) {
    const sounds: ArenaSound[] = [];
    this.time += dt;
    for (const i of [0, 1] as const) {
      this.wrong[i] = Math.max(0, this.wrong[i] - dt);
      if (this.winner !== null) continue;
      const { presses } = controls[i];
      const side = presses.left ? 'left' : presses.right ? 'right' : null;
      if (!side) continue;
      if (side === this.last[i]) {
        this.wrong[i] = 0.6;
        continue;
      }
      this.last[i] = side;
      this.progress[i] = Math.min(1, this.progress[i] + 1 / PRESSES);
      sounds.push('crank');
      if (this.progress[i] >= 1) this.winner = i;
    }
    for (const i of [0, 1] as const) {
      this.turn[i] = MathUtils.damp(this.turn[i], this.progress[i] * PRESSES * Math.PI, 18, dt);
      this.context.barrier.arms[i].target = this.progress[i] * (this.winner === i ? 1 : 0.55);
    }
    return sounds;
  }

  draw(dt: number) {
    const { barrier, drivers } = this.context;
    for (const i of [0, 1] as const) {
      const side = i ? 1 : -1;
      const crank = barrier.cranks[i];
      crank.rotation.z = -side * this.turn[i];
      // Standing beside the post, on the road, cranking.
      const driver = drivers[i];
      const spot = new Vector3(crank.position.x - side * 0.55, 0, crank.position.z + 0.45);
      driver.position.copy(spot);
      const toCrank = crank.position.clone().sub(spot);
      driver.rotation.set(0, Math.atan2(toCrank.x, toCrank.z) + side * 0.5, 0);
      const lost = this.winner !== null && this.winner !== i;
      driver.fightPose(dt, 0, 1, 0, this.wrong[i] > 0 ? 0.3 : 0, false, 0, 0);
      if (lost) {
        driver.reach('right', new Vector3(-0.15, 1.55, 0.1), new Vector3(0, 1, 0));
        continue;
      }
      crank.updateMatrixWorld(true);
      const handle = driver.worldToLocal(crank.localToWorld(new Vector3(0, 0.17, 0.17)));
      driver.reach('right', handle, new Vector3(0, 0, 1));
    }
  }

  dispose() {
    for (const arm of this.context.barrier.arms) arm.target = 0;
  }
}
