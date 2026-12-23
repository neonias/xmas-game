// Reads the game's own map data (src/route.ts, src/egg-map.ts, src/circuit-map.ts) and lays it out
// in world metres for tools/build-maps.mjs. World x points east, world z points south.
import { circuitMarks, circuitRoute, eggRoute, type Route } from '../../src/route';
import { eggHouses, eggRoutePoints, eggSideRoads, eggTrees } from '../../src/egg-map';
import { circuitHouses, circuitSideRoads, circuitTrees } from '../../src/circuit-map';
import buildingsData from '../../src/houses/buildings.json';
import type { Building, HouseSpec } from '../../src/houses/kit';
import { readdirSync, readFileSync } from 'node:fs';

// Real buildings (OpenStreetMap) with the roof colour of their spec, if any; traced boxes only where OSM has none.
// Run from the repository root (see build-maps.mjs).
const specDir = new URL(`file://${process.cwd()}/src/houses/specs/`);
const specs = new Map<string, HouseSpec>(
  readdirSync(specDir).filter((f) => f.endsWith('.json')).map((f) => {
    const s = JSON.parse(readFileSync(new URL(f, specDir), 'utf8')) as HouseSpec;
    return [s.id, s];
  }),
);
const buildings = buildingsData as Building[];
function polygons(range: (b: Building) => boolean) {
  return buildings.filter(range).map((b) => {
    const spec = specs.get(b.id);
    return { points: b.polygon, roof: spec?.blocks[0]?.roof.color ?? b.roofHint ?? '#a0523a', described: !!spec, number: b.number };
  });
}
const insidePoly = (poly: P[], x: number, z: number) => {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, zi] = poly[i], [xj, zj] = poly[j];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c;
  }
  return c;
};
const uncovered = (list: number[][]) =>
  list.filter(([x, z]) => !buildings.some((b) => insidePoly(b.polygon, x, z) || Math.hypot(b.frame.x - x, b.frame.z - z) < 6));

type P = [number, number];
type Street = { halfWidth: number; points: P[] };
type House = { x: number; z: number; w: number; d: number; yaw: number; roof: number };
type Label = { x: number; z: number; text: string; kind: 'landmark' | 'view' };

const names: Record<string, string> = {
  home: 'Domov',
  hubert: 'Hubert',
  grandmother: 'Babka',
  church: 'Kostol',
  hall: 'Hasičská zbrojnica',
  bridge: 'Most',
  fence: 'Plot',
  fork: 'Rázcestie',
  notice: 'Tabuľa',
  busstop: 'Zastávka',
  pavilion: 'Obchod',
};

// The same lateral offsets as the landmarks in src/world.ts.
function landmarkLane(route: Route, kind: string, at: number) {
  switch (kind) {
    case 'home': return 11;
    case 'hubert': return 13;
    case 'grandmother': return 10.1;
    case 'busstop': return route.halfWidth(at) + 2.6;
    case 'pavilion': return 15;
    case 'hall': return 13.5;
    case 'bridge': return 0;
    default: return 12.6;
  }
}

function roadOutline(route: Route) {
  const left: P[] = [], right: P[] = [], centre: P[] = [];
  const end = route.length;
  for (let s = 0; s <= end; s += 1) {
    const hw = route.halfWidth(s);
    const l = route.coord(s, -hw).position, r = route.coord(s, hw).position, c = route.coord(s).position;
    left.push([l.x, l.z]);
    right.push([r.x, r.z]);
    centre.push([c.x, c.z]);
  }
  return { outline: [...left, ...right.reverse()], centre };
}

function landmarks(route: Route): Label[] {
  return route.landmarks.map(({ kind, at, side, place }) => {
    if (place) return { x: place[0], z: place[1], text: names[kind] ?? kind, kind: 'landmark' };
    const p = route.coord(at, side * landmarkLane(route, kind, at)).position;
    return { x: p.x, z: p.z, text: names[kind] ?? kind, kind: 'landmark' };
  });
}

const houses = (list: number[][]): House[] => list.map(([x, z, w, d, yaw, roof]) => ({ x, z, w, d, yaw, roof }));
const streets = (list: (number | P)[][]): Street[] =>
  list.map(([halfWidth, ...points]) => ({ halfWidth: halfWidth as number, points: points as P[] }));
const trees = (list: number[][]) => list.map(([x, z, shade]) => ({ x, z, shade }));

export function maps() {
  const egg = roadOutline(eggRoute);
  const loop = roadOutline(circuitRoute);
  const view = (at: number, text: string): Label => {
    const p = circuitRoute.coord(at).position;
    return { x: p.x, z: p.z, text, kind: 'view' };
  };
  // The bridge in the circuit's landmarks is pushed in src/route.ts after the route is built.
  return [
    {
      id: 'eggs',
      title: 'Vajcia (2. príbehový level)',
      road: egg,
      streets: streets(eggSideRoads as never),
      houses: houses(uncovered(eggHouses)),
      osm: polygons((b) => b.frame.x > -330 && b.frame.x < 330 && b.frame.z > -80 && b.frame.z < 560),
      trees: trees(eggTrees),
      labels: landmarks(eggRoute),
    },
    {
      id: 'circuit',
      title: 'Kolečko okolo dediny (3. pretek)',
      road: loop,
      // On the circuit the egg route south of the stream is a side street like the others.
      streets: streets([...eggSideRoads, ...circuitSideRoads, [3.4, ...eggRoutePoints.slice(11)]] as never),
      houses: houses(uncovered([...eggHouses, ...circuitHouses])),
      osm: polygons((b) => b.frame.x > -330 && b.frame.x < 700 && b.frame.z > -200 && b.frame.z < 560),
      trees: trees([...eggTrees, ...circuitTrees]),
      labels: [
        ...landmarks(circuitRoute),
        view(circuitMarks.turn, 'Pohľad 1'),
        view(circuitMarks.view2, 'Pohľad 2'),
        view(circuitMarks.view3, 'Pohľad 3'),
        view(circuitMarks.view4, 'Pohľad 4'),
      ],
    },
  ];
}
