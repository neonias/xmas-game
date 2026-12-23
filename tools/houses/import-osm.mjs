// Turns the OpenStreetMap buildings of Dolné Otrokovce (tools/houses/osm-dolne-otrokovce.json, an Overpass
// snapshot; © OpenStreetMap contributors, ODbL; footprints come from the Slovak cadastre import) into game
// world metres and writes src/houses/buildings.json.
//
// Every building gets a local frame: the centre and yaw of its smallest enclosing rectangle, turned so that
// local +z faces the nearest street (the front) and local +x runs along the front, left to right as seen
// from the street. World = (x + lx·cos yaw + lz·sin yaw, z − lx·sin yaw + lz·cos yaw), the same as a three.js
// Group at (x, ·, z) with rotation.y = yaw. House specs (src/houses/specs/*.json) are written in this frame.
//
// Usage: node tools/houses/import-osm.mjs [--fetch]   (--fetch refreshes the snapshot from Overpass first)
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const here = (p) => fileURLToPath(new URL(p, import.meta.url));
const SNAPSHOT = here('./osm-dolne-otrokovce.json');

if (process.argv.includes('--fetch')) {
  const query =
    '[out:json][timeout:60];area["name"="Dolné Otrokovce"]["boundary"="administrative"]->.a;' +
    '(way["building"](area.a);way["highway"](area.a);node["natural"="tree"](area.a);way["landuse"](area.a);way["waterway"](area.a););out geom;';
  const res = await fetch('https://overpass-api.de/api/interpreter', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded', 'user-agent': 'xmas-game-map-tool' },
    body: 'data=' + encodeURIComponent(query),
  });
  if (!res.ok) throw new Error(`Overpass: ${res.status}`);
  await writeFile(SNAPSHOT, await res.text());
}

// OSM (lat, lon) → game metres: a local equirectangular projection, then the similarity transform fitted
// by matching the OSM streets to the game's traced egg route and side streets (median gap 1.5 m).
const GEO = { lat0: 48.4670017, lon0: 17.9098001, kx: 73810.8689, kz: 110574, s: 1.02749086, th: -0.00163657, tx: -66.5705, tz: 11.9517 };
export function toGame(lat, lon) {
  const x = (lon - GEO.lon0) * GEO.kx, z = -(lat - GEO.lat0) * GEO.kz;
  const c = Math.cos(GEO.th), s = Math.sin(GEO.th);
  return [GEO.s * (c * x - s * z) + GEO.tx, GEO.s * (s * x + c * z) + GEO.tz];
}

const r2 = (v) => Math.round(v * 100) / 100;
const osm = JSON.parse(await readFile(SNAPSHOT, 'utf8'));

// Streets, for the front of each building.
const streetPoints = [];
for (const e of osm.elements) {
  const kind = e.tags?.highway;
  if (!kind || ['footway', 'path', 'steps', 'cycleway'].includes(kind)) continue;
  const line = e.geometry.map((p) => toGame(p.lat, p.lon));
  for (let i = 1; i < line.length; i++) {
    const [ax, az] = line[i - 1], [bx, bz] = line[i];
    const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az)));
    for (let j = 0; j < n; j++) streetPoints.push([ax + ((bx - ax) * j) / n, az + ((bz - az) * j) / n, kind]);
  }
}

// The traced houses (src/egg-map.ts, src/circuit-map.ts) give a roof colour sampled from the satellite view.
const traced = [];
for (const file of ['../../src/egg-map.ts', '../../src/circuit-map.ts']) {
  const src = await readFile(here(file), 'utf8');
  const m = src.match(/(?:eggHouses|circuitHouses)[^=]*= (\[\[.*?\]\]);/);
  traced.push(...JSON.parse(m[1]));
}

function hull(points) {
  const p = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lower = [], upper = [];
  for (const q of p) {
    while (lower.length >= 2 && cross(lower.at(-2), lower.at(-1), q) <= 0) lower.pop();
    lower.push(q);
  }
  for (const q of p.reverse()) {
    while (upper.length >= 2 && cross(upper.at(-2), upper.at(-1), q) <= 0) upper.pop();
    upper.push(q);
  }
  return [...lower.slice(0, -1), ...upper.slice(0, -1)];
}
// Smallest enclosing rectangle: one of its sides lies on a hull edge.
function minRect(points) {
  const h = hull(points);
  let best = null;
  for (let i = 0; i < h.length; i++) {
    const [ax, az] = h[i], [bx, bz] = h[(i + 1) % h.length];
    const len = Math.hypot(bx - ax, bz - az);
    if (len < 1e-6) continue;
    const ux = (bx - ax) / len, uz = (bz - az) / len;
    let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
    for (const [x, z] of h) {
      const u = x * ux + z * uz, v = -x * uz + z * ux;
      u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v);
    }
    const area = (u1 - u0) * (v1 - v0);
    if (!best || area < best.area) {
      const cu = (u0 + u1) / 2, cv = (v0 + v1) / 2;
      best = { area, ux, uz, cx: cu * ux - cv * uz, cz: cu * uz + cv * ux, lu: u1 - u0, lv: v1 - v0 };
    }
  }
  return best;
}
function polygonArea(poly) {
  let a = 0;
  for (let i = 0; i < poly.length; i++) {
    const [x0, z0] = poly[i], [x1, z1] = poly[(i + 1) % poly.length];
    a += x0 * z1 - x1 * z0;
  }
  return a / 2;
}
const inside = (poly, x, z) => {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, zi] = poly[i], [xj, zj] = poly[j];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c;
  }
  return c;
};

const buildings = [];
const ids = new Set();
for (const e of osm.elements) {
  if (!e.tags?.building) continue;
  let poly = e.geometry.map((p) => toGame(p.lat, p.lon));
  if (poly.length > 1 && poly[0][0] === poly.at(-1)[0] && poly[0][1] === poly.at(-1)[1]) poly.pop();
  // Counter-clockwise when seen from above with x east and z south (positive signed area).
  if (polygonArea(poly) < 0) poly.reverse();
  const rect = minRect(poly);
  // Nearest street point decides the front.
  let near = null, nd = Infinity;
  for (const p of streetPoints) {
    const d = (p[0] - rect.cx) ** 2 + (p[1] - rect.cz) ** 2;
    if (d < nd) { nd = d; near = p; }
  }
  const tx = near[0] - rect.cx, tz = near[1] - rect.cz;
  const normals = [
    [-rect.uz, rect.ux, rect.lu, rect.lv], // along v
    [rect.uz, -rect.ux, rect.lu, rect.lv],
    [rect.ux, rect.uz, rect.lv, rect.lu], // along u
    [-rect.ux, -rect.uz, rect.lv, rect.lu],
  ];
  const [nx, nz, width, depth] = normals.reduce((a, b) => (b[0] * tx + b[1] * tz > a[0] * tx + a[1] * tz ? b : a));
  const yaw = Math.atan2(nx, nz);
  const c = Math.cos(yaw), s = Math.sin(yaw);
  const local = poly.map(([x, z]) => {
    const dx = x - rect.cx, dz = z - rect.cz;
    return [r2(dx * c - dz * s), r2(dx * s + dz * c)];
  });
  const number = e.tags['addr:conscriptionnumber'] || e.tags['addr:housenumber'] || null;
  let id = number ? `n${number}` : `w${e.id}`;
  while (ids.has(id)) id += 'b';
  ids.add(id);
  const hint = traced.find(([x, z]) => inside(poly, x, z)) || traced.find(([x, z]) => Math.hypot(x - rect.cx, z - rect.cz) < 6);
  buildings.push({
    id,
    osmId: e.id,
    number,
    kind: e.tags.amenity || e.tags.building,
    name: e.tags.name,
    frame: { x: r2(rect.cx), z: r2(rect.cz), yaw: +yaw.toFixed(4), width: r2(width), depth: r2(depth) },
    area: r2(Math.abs(polygonArea(poly))),
    streetDistance: r2(Math.sqrt(nd)),
    roofHint: hint ? '#' + hint[5].toString(16).padStart(6, '0') : null,
    polygon: poly.map(([x, z]) => [r2(x), r2(z)]),
    local,
  });
}
buildings.sort((a, b) => a.frame.z - b.frame.z || a.frame.x - b.frame.x);
await writeFile(
  here('../../src/houses/buildings.json'),
  JSON.stringify(buildings, null, 0).replace(/\},\{"id"/g, '},\n{"id"') + '\n',
);
console.log(`${buildings.length} buildings → src/houses/buildings.json`);
