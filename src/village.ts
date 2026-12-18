import {
  BufferAttribute,
  BufferGeometry,
  Color,
  Group,
  MathUtils,
  Mesh,
  MeshStandardMaterial,
  Vector3,
} from 'three';
import { bulb } from './lights';
import type { Route } from './route';

/** A rotated rectangle on the ground: centre, half extents and yaw. */
export type Footprint = { x: number; z: number; halfW: number; halfD: number; yaw: number };

export function insideFootprint(footprints: Footprint[], x: number, z: number, margin = 0) {
  return footprints.some((f) => {
    const dx = x - f.x,
      dz = z - f.z;
    const c = Math.cos(f.yaw),
      s = Math.sin(f.yaw);
    // Undo the yaw: local x = world x·cos − world z·sin, local z = world x·sin + world z·cos.
    const u = dx * c - dz * s,
      v = dx * s + dz * c;
    return Math.abs(u) < f.halfW + margin && Math.abs(v) < f.halfD + margin;
  });
}

/** Distance from a ground point to the route centreline, sampled every two metres. */
export function routeDistance(route: Route) {
  const samples: { x: number; z: number; at: number }[] = [];
  for (let at = 0; at <= route.length; at += 2) {
    const { position } = route.coord(at);
    samples.push({ x: position.x, z: position.z, at });
  }
  return (x: number, z: number) => {
    let best = Infinity,
      at = 0;
    for (const p of samples) {
      const d = (p.x - x) ** 2 + (p.z - z) ** 2;
      if (d < best) {
        best = d;
        at = p.at;
      }
    }
    return { distance: Math.sqrt(best), at };
  };
}

class Builder {
  readonly positions: number[] = [];
  readonly normals: number[] = [];
  readonly colors: number[] = [];
  private readonly a = new Vector3();
  private readonly b = new Vector3();
  private readonly n = new Vector3();

  triangle(p: Vector3, q: Vector3, r: Vector3, color: Color) {
    this.a.subVectors(q, p);
    this.b.subVectors(r, p);
    this.n.crossVectors(this.a, this.b).normalize();
    for (const v of [p, q, r]) {
      this.positions.push(v.x, v.y, v.z);
      this.normals.push(this.n.x, this.n.y, this.n.z);
      this.colors.push(color.r, color.g, color.b);
    }
  }

  quad(p: Vector3, q: Vector3, r: Vector3, s: Vector3, color: Color) {
    this.triangle(p, q, r, color);
    this.triangle(p, r, s, color);
  }

  geometry() {
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(new Float32Array(this.positions), 3));
    geometry.setAttribute('normal', new BufferAttribute(new Float32Array(this.normals), 3));
    geometry.setAttribute('color', new BufferAttribute(new Float32Array(this.colors), 3));
    geometry.computeBoundingSphere();
    return geometry;
  }
}

const facades = [0xece3cf, 0xf1ede4, 0xdfcfae, 0xe9d7b8, 0xd3ccbe, 0xe8d3c6, 0xdedad0, 0xe3dcc4];
// Springfield-style colours for the cartoon theme.
const cartoonFacades = [0xf2a7c3, 0xb79be0, 0x9fdcb8, 0xf5b06b, 0xf4e38a, 0x8fc3ea, 0xe98a7a, 0xc9e88c];
const cartoonRoofs = [0xc0523b, 0x6b5ca8, 0x3f8f6b, 0x8a5a3a, 0x4f6fb0, 0xb04a6a];
const snowRoof = new Color(0xedf2f7);
const windowGlass = new MeshStandardMaterial({ color: 0x5d7c86, roughness: 0.25, metalness: 0.2 });
const windowGlow = new MeshStandardMaterial({
  color: 0xffd58a,
  emissive: 0xffb54d,
  emissiveIntensity: 1.35,
  roughness: 0.6,
});

/**
 * Builds the traced village as two merged meshes (walls with roofs, and windows), so a
 * whole village costs a few draw calls. Houses near the road get windows, a door and,
 * in winter, a string of lights under the eaves.
 */
export function tracedVillage(
  route: Route,
  houses: [number, number, number, number, number, number][],
  keepOut: (x: number, z: number, radius: number) => boolean,
  winter: boolean,
  cartoon = false,
) {
  const group = new Group();
  const shell = new Builder();
  const panes = new Builder();
  const footprints: Footprint[] = [];
  const distance = routeDistance(route);
  const wall = new Color(),
    roof = new Color(),
    pane = new Color(0xffffff),
    door = new Color(0x5b4434),
    plinth = new Color(0x8e877b);
  const corner = (x: number, z: number, f: Footprint, y: number) => {
    const c = Math.cos(f.yaw),
      s = Math.sin(f.yaw);
    return new Vector3(f.x + x * c + z * s, y, f.z - x * s + z * c);
  };
  let lights = 0;
  for (const [i, [x, z, w, d, yaw, roofHex]] of houses.entries()) {
    const { distance: fromRoad } = distance(x, z);
    const radius = Math.hypot(w, d) / 2;
    if (fromRoad - radius < route.halfWidth(distance(x, z).at) + 1.6) continue;
    if (keepOut(x, z, radius)) continue;
    const f: Footprint = { x, z, halfW: w / 2, halfD: d / 2, yaw };
    footprints.push(f);
    const area = w * d;
    const ground = route.terrainHeight(z);
    const height = area < 35 ? 2.4 : area < 230 ? 2.95 : area < 480 ? 3.5 : 5.2;
    const base = ground - 0.9,
      top = ground + height;
    // A stable, non-negative pick per house (houses west of the origin have negative x).
    const pick = Math.abs(i * 7 + Math.round(x));
    wall.setHex(cartoon ? cartoonFacades[pick % cartoonFacades.length] : facades[pick % facades.length]);
    roof.setHex(cartoon ? cartoonRoofs[(pick * 3) % cartoonRoofs.length] : roofHex);
    // Satellite roofs are dark and grey: lift them towards their own hue.
    const hsl = { h: 0, s: 0, l: 0 };
    roof.getHSL(hsl);
    if (!cartoon) roof.setHSL(hsl.h, Math.min(0.75, hsl.s * 1.35 + 0.05), MathUtils.clamp(hsl.l * 1.2, 0.2, 0.62));
    if (winter) roof.copy(snowRoof);
    const hw = w / 2,
      hd = d / 2;
    const ring = [
      [-hw, -hd],
      [hw, -hd],
      [hw, hd],
      [-hw, hd],
    ];
    for (let k = 0; k < 4; k++) {
      const [ax, az] = ring[k],
        [bx, bz] = ring[(k + 1) % 4];
      // Wound from b to a so the faces point out of the house.
      shell.quad(corner(bx, bz, f, base), corner(ax, az, f, base), corner(ax, az, f, top), corner(bx, bz, f, top), wall);
      shell.quad(
        corner(bx * 1.004, bz * 1.004, f, base),
        corner(ax * 1.004, az * 1.004, f, base),
        corner(ax * 1.004, az * 1.004, f, ground + 0.35),
        corner(bx * 1.004, bz * 1.004, f, ground + 0.35),
        plinth,
      );
    }
    // Hip roof with a small overhang; big halls get a low pitch.
    const o = 0.45;
    const rw = hw + o,
      rd = hd + o;
    const pitch = area > 480 ? 0.12 : 0.42;
    const rise = Math.min(rw, rd) * pitch * 2;
    const peak = top + rise;
    const alongX = rw >= rd;
    const ridge = Math.abs(rw - rd) * 0.9;
    const p1 = alongX ? corner(-ridge, 0, f, peak) : corner(0, -ridge, f, peak);
    const p2 = alongX ? corner(ridge, 0, f, peak) : corner(0, ridge, f, peak);
    const e = [corner(-rw, -rd, f, top), corner(rw, -rd, f, top), corner(rw, rd, f, top), corner(-rw, rd, f, top)];
    if (alongX) {
      shell.quad(e[1], e[0], p1, p2, roof);
      shell.quad(e[3], e[2], p2, p1, roof);
      shell.triangle(e[0], e[3], p1, roof);
      shell.triangle(e[2], e[1], p2, roof);
    } else {
      shell.quad(e[0], e[3], p2, p1, roof);
      shell.quad(e[2], e[1], p1, p2, roof);
      shell.triangle(e[1], e[0], p1, roof);
      shell.triangle(e[3], e[2], p2, roof);
    }
    // Eave soffit so the overhang is not see-through from below.
    shell.quad(e[0], e[1], e[2], e[3], wall);
    if (fromRoad > 75 || height < 2.6) continue;
    // Windows along every wall, and a door on the wall facing the road.
    const toRoad = route.coord(distance(x, z).at).position;
    let doorSide = -1,
      best = Infinity;
    for (let k = 0; k < 4; k++) {
      const [ax, az] = ring[k],
        [bx, bz] = ring[(k + 1) % 4];
      const mid = corner((ax + bx) / 2, (az + bz) / 2, f, 0);
      const gap = mid.distanceTo(toRoad.clone().setY(0));
      if (gap < best) {
        best = gap;
        doorSide = k;
      }
    }
    for (let k = 0; k < 4; k++) {
      const [ax, az] = ring[k],
        [bx, bz] = ring[(k + 1) % 4];
      const length = Math.hypot(bx - ax, bz - az);
      const count = Math.max(1, Math.floor(length / 3.3));
      // Outward normal of this wall in local space.
      const nx = (bz - az) / length,
        nz = (ax - bx) / length;
      const out = 0.04;
      for (let j = 0; j < count; j++) {
        const t = (j + 0.5) / count;
        const isDoor = k === doorSide && j === Math.floor(count / 2);
        const cx = MathUtils.lerp(ax, bx, t) + nx * out,
          cz = MathUtils.lerp(az, bz, t) + nz * out;
        const half = isDoor ? 0.5 : 0.62;
        const ux = ((bx - ax) / length) * half,
          uz = ((bz - az) / length) * half;
        const low = isDoor ? ground : ground + 1.0,
          high = isDoor ? ground + 2.1 : ground + Math.min(2.25, height - 0.4);
        const target = isDoor ? shell : panes;
        target.quad(
          corner(cx + ux, cz + uz, f, low),
          corner(cx - ux, cz - uz, f, low),
          corner(cx - ux, cz - uz, f, high),
          corner(cx + ux, cz + uz, f, high),
          isDoor ? door : pane,
        );
      }
    }
    if (winter && fromRoad < 32) {
      for (let k = 0; k < 4; k++) {
        const a = e[k],
          b = e[(k + 1) % 4];
        const steps = Math.max(2, Math.round(a.distanceTo(b) / 0.5));
        for (let j = 0; j < steps; j++) {
          const p = a.clone().lerp(b, j / steps);
          bulb(group, lights++, p.x, p.y - 0.12 - Math.abs(Math.sin((j / steps) * Math.PI * 5)) * 0.07, p.z);
        }
      }
    }
  }
  const walls = new Mesh(shell.geometry(), new MeshStandardMaterial({ vertexColors: true, roughness: 0.92 }));
  walls.receiveShadow = true;
  const glass = new Mesh(panes.geometry(), winter ? windowGlow : windowGlass);
  group.add(walls, glass);
  return { group, footprints };
}

/** Side streets as flat ribbons that sit on the field and rise to meet the main road. */
export function sideStreets(
  route: Route,
  roads: [number, ...[number, number][]][],
  material: MeshStandardMaterial,
) {
  const group = new Group();
  const distance = routeDistance(route);
  for (const [halfWidth, ...points] of roads) {
    const path: [number, number][] = [];
    for (let i = 1; i < points.length; i++) {
      const [ax, az] = points[i - 1],
        [bx, bz] = points[i];
      const steps = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 2));
      for (let j = 0; j < steps; j++) path.push([MathUtils.lerp(ax, bx, j / steps), MathUtils.lerp(az, bz, j / steps)]);
    }
    path.push(points.at(-1)!);
    const vertices: number[] = [],
      uvs: number[] = [],
      indices: number[] = [];
    let along = 0;
    for (let i = 0; i < path.length; i++) {
      const [x, z] = path[i];
      const [px, pz] = path[Math.max(0, i - 1)],
        [nx, nz] = path[Math.min(path.length - 1, i + 1)];
      const length = Math.hypot(nx - px, nz - pz) || 1;
      const sx = -(nz - pz) / length,
        sz = (nx - px) / length;
      if (i) along += Math.hypot(x - px, z - pz);
      const near = distance(x, z);
      // Lift the street from the field up to the main road where they meet.
      const join = 1 - MathUtils.smoothstep(near.distance, route.halfWidth(near.at) + 1, route.halfWidth(near.at) + 9);
      for (const side of [-1, 1]) {
        const vx = x + sx * side * halfWidth,
          vz = z + sz * side * halfWidth;
        vertices.push(vx, route.terrainHeight(vz) + MathUtils.lerp(-0.25, -0.03, join), vz);
        uvs.push(side * halfWidth * 0.19, along * 0.19);
      }
      if (i < path.length - 1) {
        const a = i * 2;
        indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(new Float32Array(vertices), 3));
    geometry.setAttribute('uv', new BufferAttribute(new Float32Array(uvs), 2));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    const mesh = new Mesh(geometry, material);
    mesh.receiveShadow = true;
    group.add(mesh);
  }
  return group;
}
