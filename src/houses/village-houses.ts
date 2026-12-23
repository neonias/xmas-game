// Builds the OSM buildings of the village with the house kit: a described house where a spec exists
// (src/houses/specs/*.json), a plain one elsewhere. Shared by the game (src/world.ts) and the preview
// renderer (tools/houses/render.mjs).
import { DoubleSide, Group, Mesh, MeshStandardMaterial } from 'three';
import { Batch, buildHouse, defaultSpec, houseFootprints, type Building, type EaveLine, type HouseSpec, type KitFootprint, type KitOptions } from './kit';
import { insideFootprint } from '../village';

export type VillageHousesOptions = Omit<KitOptions, 'detail' | 'inBuilding'> & {
  /** Height of the visible ground at a world z (houses stand on it, fences follow it). */
  terrain: (z: number) => number;
  /** Leave a building out (a story landmark stands there, it is too far, …). */
  skip?: (b: Building, spec: HouseSpec | undefined) => boolean;
  /** Level of detail per building (default full). */
  detail?: (b: Building) => 'full' | 'low';
};

const glassDay = new MeshStandardMaterial({ color: 0x5d7c86, roughness: 0.18, metalness: 0.25, side: DoubleSide });
const glassNight = new MeshStandardMaterial({ color: 0xffd58a, emissive: 0xffb54d, emissiveIntensity: 1.35, roughness: 0.6, side: DoubleSide });

/** Buildings from OSM plus the extra ones that only a spec describes (ids starting with "x-"). */
export function withExtras(buildings: Building[], specs: Map<string, HouseSpec>): Building[] {
  const known = new Set(buildings.map((b) => b.id));
  const extras: Building[] = [];
  for (const s of specs.values()) {
    if (known.has(s.id) || !s.frame) continue;
    const w = Math.max(...s.blocks.map((b) => Math.abs(b.x) + b.w / 2)) * 2 || 4;
    const d = Math.max(...s.blocks.map((b) => Math.abs(b.z) + b.d / 2)) * 2 || 4;
    extras.push({
      id: s.id,
      osmId: 0,
      number: null,
      kind: 'extra',
      frame: { x: s.frame.x, z: s.frame.z, yaw: s.frame.yaw, width: w, depth: d },
      area: w * d,
      streetDistance: 20,
      roofHint: null,
      polygon: [],
      local: [],
    });
  }
  return [...buildings, ...extras];
}

/** Whether a point lies on the lot of a described house (within its frame and a margin): for thinning trees. */
export function onDescribedLot(buildings: Building[], specs: Map<string, HouseSpec>, margin = 12) {
  const lots = buildings.filter((b) => specs.has(b.id)).map((b) => ({ x: b.frame.x, z: b.frame.z, r: Math.hypot(b.frame.width, b.frame.depth) / 2 + margin }));
  return (x: number, z: number) => lots.some((l) => (l.x - x) ** 2 + (l.z - z) ** 2 < l.r * l.r);
}

export function villageHouses(buildings: Building[], specs: Map<string, HouseSpec>, options: VillageHousesOptions) {
  const solid = new Batch(), glass = new Batch();
  const footprints: KitFootprint[] = [];
  const eaves: { line: EaveLine; street: number }[] = [];
  // Every house's walls first, so a fence or tree of one house never stands inside another.
  const chosen = buildings.flatMap((b) => {
    const spec = specs.get(b.id);
    return options.skip?.(b, spec) ? [] : [{ b, s: spec ?? defaultSpec(b) }];
  });
  const walls = chosen.flatMap(({ b, s }) => houseFootprints(s, b));
  const inBuilding = (x: number, z: number) => insideFootprint(walls, x, z, -0.1);
  for (const { b, s } of chosen) {
    try {
      const built = buildHouse(s, b, options.terrain(b.frame.z), { solid, glass }, { ...options, detail: options.detail?.(b) ?? 'full', ground: options.terrain, inBuilding });
      footprints.push(...built.footprints);
      for (const line of built.eaves) eaves.push({ line, street: b.streetDistance });
    } catch (error) {
      console.warn(`House ${b.id} could not be built`, error);
    }
  }
  const group = new Group();
  if (!solid.empty) {
    const mesh = new Mesh(solid.build(), new MeshStandardMaterial({ vertexColors: true, roughness: 0.88, side: DoubleSide }));
    mesh.receiveShadow = true;
    mesh.castShadow = true;
    group.add(mesh);
  }
  if (!glass.empty) group.add(new Mesh(glass.build(), options.winter ? glassNight : glassDay));
  return { group, footprints, eaves };
}

/** Specs keyed by building id, from a list of parsed spec files. */
export function specMap(list: HouseSpec[]) {
  return new Map(list.filter((s) => s && typeof s.id === 'string').map((s) => [s.id, s]));
}
