import { Group, Mesh, MeshBasicMaterial, TorusGeometry } from 'three';
import { eggMesh } from '../art';
import type { RaceWorld } from './entities';

type Egg = { at: number; lane: number; mesh: Group; taken: boolean };

/** Eggs along the grandmother tracks. The first racer to touch one takes it: a second off their time. */
export class EggField {
  readonly group = new Group();
  private readonly eggs: Egg[] = [];

  constructor(private readonly world: RaceWorld) {
    const { track } = world;
    const halo = new MeshBasicMaterial({ color: 0xfff1b0, transparent: true, opacity: 0.55, toneMapped: false });
    for (const { at, lane } of track.eggs ?? []) {
      const mesh = new Group();
      const egg = eggMesh(0xf6ead2);
      egg.scale.multiplyScalar(4.2);
      mesh.add(egg);
      const ring = new Mesh(new TorusGeometry(0.26, 0.02, 6, 28), halo);
      ring.rotation.x = Math.PI / 2;
      ring.position.y = -0.3;
      mesh.add(ring);
      mesh.position.copy(track.route.coord(at, lane, 0.62).position);
      this.group.add(mesh);
      this.eggs.push({ at, lane, mesh, taken: false });
    }
  }

  get count() {
    return this.eggs.length;
  }

  /** Eggs still on the road, for the computer driver. */
  remaining() {
    return this.eggs.filter((egg) => !egg.taken).map(({ at, lane }) => ({ at, lane }));
  }

  update() {
    const clock = this.world.clock;
    for (const [i, egg] of this.eggs.entries()) {
      if (egg.taken) continue;
      egg.mesh.rotation.y = clock * 2 + i;
      egg.mesh.children[0].position.y = Math.sin(clock * 3 + i) * 0.06;
      for (const racer of this.world.racers) {
        const kart = racer.kart;
        if (
          Math.abs(kart.at - egg.at) < 1.2 &&
          Math.abs(kart.lane - egg.lane) < racer.halfWidth + 0.45 &&
          kart.height < 1.4 &&
          !kart.finished
        ) {
          egg.taken = true;
          egg.mesh.visible = false;
          racer.eggs++;
          this.world.sound('pickup', racer);
          break;
        }
      }
    }
  }
}
