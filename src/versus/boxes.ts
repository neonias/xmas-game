import { Group } from 'three';
import type { RaceWorld } from './entities';
import { boxWeaponIds, boxWeapons } from './weapons';
import { weaponBoxMesh } from './weapons/art';

const RESPAWN = 8;

type Box = { at: number; lane: number; mesh: Group; inner: Group; wait: number };

/** Rows of gift boxes across the road. Driving through one gives a stronger weapon, if the bonus slot is empty. */
export class WeaponBoxes {
  readonly group = new Group();
  private readonly boxes: Box[] = [];

  constructor(private readonly world: RaceWorld) {
    const { track } = world;
    for (const row of track.weaponBoxes) {
      for (const lane of row.lanes) {
        const { group: mesh, inner } = weaponBoxMesh();
        const point = track.route.coord(row.at, lane, 0.95);
        mesh.position.copy(point.position);
        this.group.add(mesh);
        this.boxes.push({ at: row.at, lane, mesh, inner, wait: 0 });
      }
    }
  }

  /** Boxes on the road now, for the computer driver. */
  available() {
    return this.boxes.filter((box) => box.wait === 0).map(({ at, lane }) => ({ at, lane }));
  }

  update(dt: number) {
    const clock = this.world.clock;
    for (const [i, box] of this.boxes.entries()) {
      box.wait = Math.max(0, box.wait - dt);
      box.mesh.visible = box.wait === 0;
      box.inner.rotation.y = clock * 1.6 + i;
      box.inner.position.y = Math.sin(clock * 2.4 + i) * 0.1;
      if (box.wait > 0) continue;
      for (const racer of this.world.racers) {
        const kart = racer.kart;
        if (
          Math.abs(kart.at - box.at) < 1.1 &&
          Math.abs(kart.lane - box.lane) < racer.halfWidth + 0.45 &&
          kart.height < 1.6
        ) {
          box.wait = RESPAWN;
          const id = boxWeaponIds[Math.floor(Math.random() * boxWeaponIds.length)];
          if (racer.loadout.grant(boxWeapons[id])) this.world.sound('pickup', racer);
          break;
        }
      }
    }
  }
}
