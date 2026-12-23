// Splits the houses seen in the annotated Street View photos into batches for parallel modelling.
// A building belongs to the batch of the photo that sees it best (near and close to the view centre).
// Usage: node tools/houses/assign.mjs [batches=12] [map=eggs]  → tools/houses/batches[-<map>].json
// Buildings that already have a spec are left out.
import { existsSync } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../', import.meta.url));
const count = +(process.argv[2] ?? 12);
const map = process.argv[3] ?? 'eggs';
const photos = JSON.parse(await readFile(root + `annotator/annotations-exports/annotations-${map}.json`, 'utf8')).annotations;
const buildings = JSON.parse(await readFile(root + 'src/houses/buildings.json', 'utf8'));
photos.sort((a, b) => a.number - b.number);
const per = Math.ceil(photos.length / count);
const batchOf = new Map(photos.map((p, i) => [p.image, Math.floor(i / per)]));
const out = Array.from({ length: Math.ceil(photos.length / per) }, (_, i) => ({ batch: i + 1, photos: [], buildings: [] }));
for (const p of photos) out[batchOf.get(p.image)].photos.push(p.image);
for (const b of buildings) {
  if (b.number === '130' || existsSync(root + `src/houses/specs/${b.id}.json`)) continue;
  const seen = [];
  for (const p of photos) {
    // Distance to the nearest corner, and angle off the view centre.
    let d = Infinity;
    for (const [x, z] of b.polygon) d = Math.min(d, Math.hypot(x - p.x, z - p.z));
    const ang = Math.abs(((Math.atan2(b.frame.x - p.x, -(b.frame.z - p.z)) * 180) / Math.PI - p.bearingDeg + 540) % 360 - 180);
    if (d < 70 && ang < 55) seen.push({ image: p.image, d, ang, score: d + ang * 0.4 });
  }
  if (!seen.length) continue;
  seen.sort((a, b) => a.score - b.score);
  out[batchOf.get(seen[0].image)].buildings.push({
    id: b.id,
    number: b.number,
    kind: b.kind,
    area: b.area,
    frame: b.frame,
    local: b.local,
    bestPhotos: seen.slice(0, 4).map((s) => `${s.image} (${Math.round(s.d)} m, ${Math.round(s.ang)}° off centre)`),
  });
}
await writeFile(root + (map === 'eggs' ? 'tools/houses/batches.json' : `tools/houses/batches-${map}.json`), JSON.stringify(out, null, 1) + '\n');
for (const b of out) console.log(`batch ${b.batch}: ${b.photos.length} photos, ${b.buildings.length} buildings (${b.buildings.map((q) => q.id).join(' ')})`);
console.log(`total ${out.reduce((n, b) => n + b.buildings.length, 0)} buildings`);
