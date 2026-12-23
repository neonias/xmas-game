// The real Dolné Otrokovce for scenes outside the story (the skydive, the hang-glider flight): the described
// houses (src/houses/specs), the egg route and its side streets, the traced trees and our home, all in game world
// metres (x east, z south, ground from villageTerrain). Place, rotate and scale the returned group as a whole.
import { BufferAttribute, BufferGeometry, Group, IcosahedronGeometry, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial, Vector3 } from 'three';
import buildingsData from './buildings.json';
import type { Building, HouseSpec } from './kit';
import { onDescribedLot, specMap, villageHouses, withExtras } from './village-houses';
import { roadClearance } from './roads';
import { eggRoute, villageTerrain } from '../route';
import { eggSideRoads, eggTrees } from '../egg-map';
import { insideFootprint, sideStreets } from '../village';
import { detailedHome } from '../home';

const specs = specMap(Object.values(import.meta.glob<HouseSpec>('./specs/*.json', { eager: true, import: 'default' })));
const all = withExtras(buildingsData as Building[], specs);

/** Ground height at a world z (as the story's ground mesh: 0.27 m below the route's terrain). */
export const villageGround = (z: number) => villageTerrain(z) - 0.27;

/** Our home (no. 130) as the story places it: beside the egg route 18 m from its start. */
export function homePlacement() {
  const loc = eggRoute.coord(18, -11);
  const yard = eggRoute.coord(18, -7.4).position.clone();
  yard.y = villageGround(yard.z);
  return { position: loc.position.clone(), yaw: loc.yaw + Math.PI / 2, yard };
}

export type RealVillageOptions = {
  winter?: boolean;
  /** Build houses within this many metres of `center` (world x, z). */
  center?: [number, number];
  radius?: number;
  /** Houses further than this from `center` get the low level of detail. */
  detailRadius?: number;
  roads?: boolean;
  trees?: boolean;
  home?: boolean;
  /** The ground height by world z instead of the real terrain: e.g. a constant for a flat valley. */
  ground?: (z: number) => number;
  /** Leave out the houses and trees where this says no (world x, z), e.g. to clear a flight path. */
  keep?: (x: number, z: number, size: number) => boolean;
};

export function realVillage(options: RealVillageOptions = {}) {
  const { winter = false, center = [0, 200], radius = 450, detailRadius = 160, roads = true, trees = true, home = true } = options;
  const { ground = villageGround, keep = () => true } = options;
  const group = new Group();
  group.name = 'real-village';
  const near = (b: Building) => Math.hypot(b.frame.x - center[0], b.frame.z - center[1]);
  const clearance = roadClearance(eggRoute, eggSideRoads);
  const buildings = all
    .filter((b) => b.number !== '130' && near(b) < radius && keep(b.frame.x, b.frame.z, Math.hypot(b.frame.width, b.frame.depth) / 2))
    .map((b) => clearance.clearOfRoad(b));
  const village = villageHouses(buildings, specs, {
    terrain: ground,
    winter,
    road: clearance,
    detail: (b) => (specs.get(b.id)?.landmark || near(b) < detailRadius ? 'full' : 'low'),
  });
  group.add(village.group);

  if (roads) {
    const asphalt = new MeshStandardMaterial({ color: winter ? 0xb9bec4 : 0x6f6d69, roughness: 0.95 });
    const v: number[] = [], idx: number[] = [];
    let n = 0;
    for (let s = 0; s <= eggRoute.length; s += 1) {
      const hw = eggRoute.halfWidth(s);
      const l = eggRoute.coord(s, -hw).position, r = eggRoute.coord(s, hw).position;
      v.push(l.x, l.y - 0.22, l.z, r.x, r.y - 0.22, r.z);
      if (n) idx.push(2 * n - 2, 2 * n, 2 * n - 1, 2 * n - 1, 2 * n, 2 * n + 1); // Facing up.
      n++;
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(v), 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    const streets = sideStreets(eggRoute, eggSideRoads, asphalt);
    const road = new Mesh(g, asphalt);
    // On other ground the roads keep their height over it.
    if (options.ground) {
      for (const mesh of [road, ...streets.children]) {
        const position = (mesh as Mesh).geometry?.getAttribute('position');
        if (!position) continue;
        for (let i = 0; i < position.count; i++) {
          const z = position.getZ(i) + mesh.position.z;
          position.setY(i, position.getY(i) + ground(z) - villageGround(z));
        }
        position.needsUpdate = true;
      }
    }
    group.add(road, streets);
  }

  if (trees) {
    const described = onDescribedLot(buildings, specs);
    const list = eggTrees.filter(([x, z]) => Math.hypot(x - center[0], z - center[1]) < radius && !insideFootprint(village.footprints, x, z, 1.5) && !described(x, z) && !clearance.onRoad(x, z) && keep(x, z, 3));
    const mesh = new InstancedMesh(new IcosahedronGeometry(1, 1), new MeshStandardMaterial({ color: winter ? 0xe8eef3 : 0x55743c, roughness: 1 }), list.length);
    const m = new Matrix4();
    list.forEach(([x, z, shade], i) => {
      const s = 2.0 + (1 - shade) * 1.3;
      m.makeScale(s, s * 1.25, s).setPosition(x, ground(z) + s * 1.3, z);
      mesh.setMatrixAt(i, m);
    });
    group.add(mesh);
  }

  const placement = homePlacement();
  if (home) {
    const h = detailedHome(winter, false);
    h.position.copy(placement.position);
    h.position.y = ground(placement.position.z) + 0.27;
    h.rotation.y = placement.yaw;
    group.add(h);
  }
  return { group, home: placement, footprints: village.footprints, up: new Vector3(0, 1, 0) };
}
