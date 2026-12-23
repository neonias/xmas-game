// Keeping the village off the game's roads: the level's route (wider than the real road) and the side streets.
// Shared by the game (src/world.ts), the preview renderer and the fence check (tools/houses/check-fences.mjs).
import type { Route } from '../route';
import { routeDistance } from '../village';
import type { Building } from './kit';

export type Streets = [number, ...[number, number][]][];

/**
 * The route's asphalt has a 0.72 m gravel shoulder on each side (src/world.ts draws it), which reads as part of the
 * road: fences keep `routeMargin` beyond the asphalt, and `streetMargin` beyond a side street.
 */
export function roadClearance(route: Route, streets: Streets, routeMargin = 1.25, streetMargin = 0.5) {
  const toRoad = routeDistance(route);
  const points: [number, number, number][] = [];
  for (const [halfWidth, ...line] of streets) {
    for (let i = 1; i < line.length; i++) {
      const [ax, az] = line[i - 1], [bx, bz] = line[i];
      const steps = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az)));
      for (let j = 0; j <= steps; j++) points.push([ax + ((bx - ax) * j) / steps, az + ((bz - az) * j) / steps, halfWidth]);
    }
  }
  /** The shortest move (world x, z) that takes a point off the asphalt with `margin` to spare, or null. */
  function pushOnce(x: number, z: number): [number, number] | null {
    let best: [number, number] | null = null, bestNeed = 0;
    const near = toRoad(x, z);
    const need = route.halfWidth(near.at) + routeMargin - near.distance;
    if (need > 0) {
      const c = route.coord(near.at);
      let dx = x - c.position.x, dz = z - c.position.z;
      const d = Math.hypot(dx, dz);
      if (d < 1e-3) [dx, dz] = [c.side.x, c.side.z];
      else [dx, dz] = [dx / d, dz / d];
      best = [dx * need, dz * need];
      bestNeed = need;
    }
    for (const [px, pz, hw] of points) {
      const d = Math.hypot(x - px, z - pz);
      const n = hw + streetMargin - d;
      if (n > bestNeed && d > 1e-3) {
        bestNeed = n;
        best = [((x - px) / d) * n, ((z - pz) / d) * n];
      }
    }
    return best;
  }
  function push(x: number, z: number): [number, number] | null {
    let tx = 0, tz = 0;
    for (let k = 0; k < 6; k++) {
      const p = pushOnce(x + tx, z + tz);
      if (!p) return k ? [tx, tz] : null;
      tx += p[0] * 1.02;
      tz += p[1] * 1.02;
    }
    return [tx, tz];
  }
  const onRoad = (x: number, z: number) => pushOnce(x, z) !== null;
  /**
   * The game's roads are wider than the real ones, so a building whose front stands on the real street line
   * would reach onto the asphalt. Such buildings move back, away from the road, until they clear it.
   */
  function clearOfRoad(b: Building): Building {
    const corners = b.polygon.length ? b.polygon : [[b.frame.x, b.frame.z] as [number, number]];
    let need = 0;
    for (const [x, z] of corners) {
      const near = toRoad(x, z);
      need = Math.max(need, route.halfWidth(near.at) + 1.4 - near.distance);
    }
    if (need <= 0 || need > 6) return b;
    // Local −z points away from the street.
    const dx = -Math.sin(b.frame.yaw) * need, dz = -Math.cos(b.frame.yaw) * need;
    return {
      ...b,
      frame: { ...b.frame, x: b.frame.x + dx, z: b.frame.z + dz },
      polygon: b.polygon.map(([x, z]) => [x + dx, z + dz] as [number, number]),
    };
  }
  return { toRoad, push, onRoad, clearOfRoad };
}
