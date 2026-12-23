import { circuitRoute, eggRoute } from '../../../src/route';
import { eggRoutePoints, eggSideRoads } from '../../../src/egg-map';
import { circuitSideRoads } from '../../../src/circuit-map';
export function roadSamples() {
  const out: { x: number; z: number; halfWidth: number; kind: string }[] = [];
  for (let s = 0; s <= eggRoute.length; s += 2) {
    const p = eggRoute.coord(s).position;
    out.push({ x: p.x, z: p.z, halfWidth: eggRoute.halfWidth(s), kind: 'egg route (main road)' });
  }
  for (let s = 0; s <= circuitRoute.length; s += 2) {
    const p = circuitRoute.coord(s).position;
    out.push({ x: p.x, z: p.z, halfWidth: circuitRoute.halfWidth(s), kind: 'circuit route (race track)' });
  }
  const streets: [number, ...[number, number][]][] = [...eggSideRoads, ...circuitSideRoads, [3.4, ...eggRoutePoints.slice(11)]];
  for (const [hw, ...pts] of streets) {
    for (let i = 1; i < pts.length; i++) {
      const [ax, az] = pts[i - 1], [bx, bz] = pts[i];
      const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 2));
      for (let j = 0; j <= n; j++) out.push({ x: ax + ((bx - ax) * j) / n, z: az + ((bz - az) * j) / n, halfWidth: hw, kind: 'side street' });
    }
  }
  return out;
}
