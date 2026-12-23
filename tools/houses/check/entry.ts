import buildingsData from '../../../src/houses/buildings.json';
import type { Building, HouseSpec } from '../../../src/houses/kit';
import { specMap, villageHouses, withExtras } from '../../../src/houses/village-houses';
import { roadClearance, type Streets } from '../../../src/houses/roads';
import { circuitRoute, eggRoute, villageTerrain } from '../../../src/route';
import { eggRoutePoints, eggSideRoads } from '../../../src/egg-map';
import { circuitSideRoads } from '../../../src/circuit-map';

/** Builds both levels' villages as the game does and returns what had to be fixed, per house. */
export function check(specList: HouseSpec[]) {
  const specs = specMap(specList);
  const all = withExtras(buildingsData as Building[], specs);
  const levels: [string, typeof eggRoute, Streets][] = [
    ['eggs', eggRoute, eggSideRoads],
    ['circuit', circuitRoute, [...eggSideRoads, ...circuitSideRoads, [3.4, ...eggRoutePoints.slice(11)]]],
  ];
  const out: Record<string, Record<string, Record<string, number>>> = {};
  for (const [name, route, streets] of levels) {
    const road = roadClearance(route, streets);
    const buildings = all.filter((b) => b.number !== '130' && road.toRoad(b.frame.x, b.frame.z).distance < 170).map((b) => road.clearOfRoad(b));
    const found: Record<string, Record<string, number>> = {};
    villageHouses(buildings, specs, {
      terrain: villageTerrain,
      road,
      skip: (b) => !specs.has(b.id),
      report: (id, what) => ((found[id] ??= {})[what] = (found[id][what] ?? 0) + 1),
    });
    out[name] = found;
  }
  return out;
}
