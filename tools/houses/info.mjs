// Facts about one building for writing its spec, all in the building's LOCAL frame (+z towards the street,
// +x along the front, left to right as seen from the street; metres):
//   node tools/houses/info.mjs <id>
// Prints the footprint, the road edges nearby, neighbouring buildings and the photos that see it.
import { build } from 'esbuild';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../', import.meta.url));
const id = process.argv[2];
const buildings = JSON.parse(await readFile(root + 'src/houses/buildings.json', 'utf8'));
const b = buildings.find((q) => q.id === id);
if (!b) throw new Error(`Unknown building ${id}`);
const out = await build({ entryPoints: [root + 'tools/houses/info/entry.ts'], bundle: true, format: 'esm', platform: 'node', write: false, logLevel: 'error' });
const { roadSamples } = await import('data:text/javascript;base64,' + Buffer.from(out.outputFiles[0].text).toString('base64'));
const { x, z, yaw } = b.frame;
const c = Math.cos(yaw), s = Math.sin(yaw);
const toLocal = (wx, wz) => [+((wx - x) * c - (wz - z) * s).toFixed(2), +((wx - x) * s + (wz - z) * c).toFixed(2)];
const r1 = (v) => Math.round(v * 10) / 10;

console.log(`Building ${b.id}${b.number ? ' (house no. ' + b.number + ')' : ''}, OSM kind "${b.kind}", area ${b.area} m²`);
console.log(`Frame (world): x ${x}, z ${z}, yaw ${yaw} rad. Enclosing rectangle: width ${b.frame.width} (local x) × depth ${b.frame.depth} (local z).`);
console.log(`Footprint polygon (local): ${JSON.stringify(b.local)}`);
console.log(`Satellite roof colour hint: ${b.roofHint ?? 'none'}`);
console.log('\nRoad nearby (local coordinates of the centreline, with its half width; the road edge is centre ± half width):');
const near = roadSamples().map((p) => ({ ...p, l: toLocal(p.x, p.z) })).filter((p) => Math.hypot(p.l[0], p.l[1]) < 45);
const kinds = [...new Set(near.map((p) => p.kind))];
for (const k of kinds) {
  const pts = near.filter((p) => p.kind === k);
  const step = Math.max(1, Math.floor(pts.length / 12));
  console.log(`  ${k}: ` + pts.filter((_, i) => i % step === 0).map((p) => `(${r1(p.l[0])}, ${r1(p.l[1])}) hw ${r1(p.halfWidth)}`).join('  '));
}
const front = near.filter((p) => Math.abs(p.l[0]) < 8 && !p.kind.startsWith('circuit')).sort((a, b) => Math.abs(a.l[0]) - Math.abs(b.l[0]))[0];
if (front) console.log(`  → straight ahead of the house (local x≈0) the road centre is at local z ≈ ${r1(front.l[1])}, its near edge at z ≈ ${r1(front.l[1] - Math.sign(front.l[1]) * front.halfWidth)}.`);
console.log('\nNeighbouring buildings within 35 m (id, house no., centre in local coords, polygon in local coords):');
for (const o of buildings) {
  if (o.id === b.id) continue;
  const lc = toLocal(o.frame.x, o.frame.z);
  if (Math.hypot(...lc) > 35) continue;
  console.log(`  ${o.id}${o.number ? ' (no. ' + o.number + ')' : ''} centre (${lc[0]}, ${lc[1]}) polygon ${JSON.stringify(o.polygon.map(([px, pz]) => toLocal(px, pz)))}`);
}
const photos = [];
for (const map of ['eggs', 'circuit']) {
  for (const p of JSON.parse(await readFile(root + `annotator/annotations-exports/annotations-${map}.json`, 'utf8')).annotations) photos.push({ ...p, map });
}
console.log('\nAnnotated photos within 70 m that look towards it (render with --map <map>):');
for (const p of photos) {
  let d = Infinity;
  for (const [px, pz] of b.polygon) d = Math.min(d, Math.hypot(px - p.x, pz - p.z));
  const ang = Math.abs((((Math.atan2(x - p.x, -(z - p.z)) * 180) / Math.PI - p.bearingDeg + 540) % 360) - 180);
  if (d < 70 && ang < 60) console.log(`  [${p.map}] ${p.image}: ${Math.round(d)} m away, ${Math.round(ang)}° off the view centre; camera in local coords (${toLocal(p.x, p.z).join(', ')})`);
}
