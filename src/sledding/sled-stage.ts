import { Group, MathUtils, Mesh } from 'three';
import { EggBasket, person } from '../art';
import type { RaceWorld } from '../versus/entities';
import type { Racer } from '../versus/racer';
import { trackSign } from '../versus/tracks';
import { DogRun, type DogRunHost } from './dog-run';
import { HillObstacles } from './hill-obstacles';
import { SledTricks, type SledTricksHost } from './sled-tricks';

const STEP_ASIDE = 0.9;

/**
 * What the sled run has beyond an ordinary race: for now grandmother holding the start. This is the hook
 * for the next stages of "Sánkovačka z kopca" (SANKOVACKA_PLAN.md): sled-only obstacles on the hill
 * (snowmen, the neighbour's snow blower, the hump) and the dog team that takes over at `SLED_HILL.finish`
 * belong here; `update` runs every frame with the race clock (negative during the countdown).
 */
export class SledStage {
  readonly group = new Group();
  private readonly grandmother = person('grandmother');
  private said = { welcome: false, go: false };
  private readonly sign: number;
  private readonly roadside: number;
  /** The obstacles and twists on the way down the hill (./hill-obstacles.ts). */
  private readonly hill: HillObstacles;
  /** The dog teams from the meadow on, and the village's twists for them (./dog-run.ts). */
  readonly dogs: DogRun | null;
  /** Slides, slipstream, near misses, landing on a rival and the style points (./sled-tricks.ts). */
  readonly tricks: SledTricks | null;

  constructor(
    private readonly world: RaceWorld,
    host?: DogRunHost & Partial<SledTricksHost>,
  ) {
    const track = world.track;
    this.sign = trackSign(track);
    this.roadside = track.route.halfWidth(track.start + this.sign * 3.5) + 1.1;
    this.grandmother.traverse((node) => {
      if (node instanceof Mesh) node.castShadow = node.receiveShadow = true;
    });
    // The egg basket stays at home today.
    for (const child of [...this.grandmother.children]) if (child instanceof EggBasket) child.removeFromParent();
    this.group.add(this.grandmother);
    this.place(0, 0);
    this.hill = new HillObstacles(world, this.grandmother);
    this.group.add(this.hill.group);
    this.dogs = host ? new DogRun(world, host) : null;
    if (this.dogs) this.group.add(this.dogs.group);
    this.tricks = host ? new SledTricks(world, host) : null;
    if (this.tricks) this.group.add(this.tricks.group);
  }

  /** The racer's style points (0 without the tricks). */
  style(racer: Racer) {
    return this.tricks?.style(racer) ?? 0;
  }

  /** Grandmother stands in the middle of the road ahead of the sleds and steps aside at the start. */
  private place(aside: number, time: number) {
    const track = this.world.track;
    const at = track.start + this.sign * 3.5;
    const lane = this.sign * this.roadside * MathUtils.smoothstep(aside, 0, 1);
    const point = track.route.coord(at, lane);
    this.grandmother.position.copy(point.position);
    // Facing the sleds, then turning to watch them go.
    const facing = point.yaw + (this.sign > 0 ? Math.PI : 0);
    this.grandmother.rotation.y = facing + aside * this.sign * 1.2;
    this.grandmother.position.y += aside > 0 && aside < 1 ? Math.abs(Math.sin(time * 14)) * 0.05 : 0;
  }

  update(dt: number, time: number) {
    if (!this.said.welcome && time > -2.9) {
      this.said.welcome = true;
      this.world.sayAt(this.grandmother, 'Dávajte pozor na hlavu! A na sane! Hlavne na sane, tie sú po dedovi.', 2.6, 1.75);
    }
    if (!this.said.go && time >= 0) {
      this.said.go = true;
      this.world.sayAt(this.grandmother, 'Teraz! Šups!', 1.4, 1.75);
    }
    this.place(MathUtils.clamp(time / STEP_ASIDE, 0, 1), time);
    this.hill.update(dt, time);
    this.dogs?.update(dt, time);
    this.tricks?.update(dt, time);
  }

  dispose() {
    this.hill.dispose();
    this.dogs?.dispose();
    this.tricks?.dispose();
    this.group.removeFromParent();
  }
}
