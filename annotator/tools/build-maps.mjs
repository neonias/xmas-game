// Draws top-down maps ("ortomapy") of the egg level and the village circuit from the game's own data
// and writes them to annotator/maps/: one PNG per map, plus maps.js with the pixel ↔ world mapping.
// Usage (from the repository root): node annotator/tools/build-maps.mjs
import { build } from 'esbuild';
import { writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const here = (path) => fileURLToPath(new URL(path, import.meta.url));
const PX_PER_METRE = 4;
const MARGIN = 30;

// Bundle the TypeScript map data (with three.js) and load it as a module.
const bundle = await build({
  entryPoints: [here('./map-data.ts')],
  bundle: true,
  platform: 'node',
  format: 'esm',
  write: false,
  logLevel: 'error',
});
const { maps } = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text).toString('base64')}`);

const hex = (n) => `#${n.toString(16).padStart(6, '0')}`;
// Satellite roof colours are dark and grey: lift them towards their own hue, as src/village.ts does.
function roofColour(n) {
  let r = ((n >> 16) & 255) / 255, g = ((n >> 8) & 255) / 255, b = (n & 255) / 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  let h = 0, s = 0, l = (max + min) / 2;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
    h /= 6;
  }
  s = Math.min(0.75, s * 1.35 + 0.05);
  l = Math.min(0.62, Math.max(0.2, l * 1.2));
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q;
  const ch = (t) => {
    t = (t + 1) % 1;
    const v = t < 1 / 6 ? p + (q - p) * 6 * t : t < 1 / 2 ? q : t < 2 / 3 ? p + (q - p) * (2 / 3 - t) * 6 : p;
    return Math.round(v * 255);
  };
  return hex((ch(h + 1 / 3) << 16) | (ch(h) << 8) | ch(h - 1 / 3));
}
const mix = (a, b, t) => {
  const c = (sh) => Math.round(((a >> sh) & 255) * (1 - t) + ((b >> sh) & 255) * t);
  return hex((c(16) << 16) | (c(8) << 8) | c(0));
};
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');

const meta = [];
for (const map of maps()) {
  // Bounds of everything drawn, in world metres.
  const xs = [], zs = [];
  const add = (x, z) => (xs.push(x), zs.push(z));
  map.road.outline.forEach(([x, z]) => add(x, z));
  map.streets.forEach((s) => s.points.forEach(([x, z]) => add(x, z)));
  map.houses.forEach((h) => add(h.x, h.z));
  map.trees.forEach((t) => add(t.x, t.z));
  const minX = Math.floor(Math.min(...xs) - MARGIN), maxX = Math.ceil(Math.max(...xs) + MARGIN);
  const minZ = Math.floor(Math.min(...zs) - MARGIN), maxZ = Math.ceil(Math.max(...zs) + MARGIN);
  const width = Math.round((maxX - minX) * PX_PER_METRE), height = Math.round((maxZ - minZ) * PX_PER_METRE);
  const k = PX_PER_METRE;
  const px = (x) => ((x - minX) * k).toFixed(1), pz = (z) => ((z - minZ) * k).toFixed(1);
  const pts = (list) => list.map(([x, z]) => `${px(x)},${pz(z)}`).join(' ');

  const svg = [];
  svg.push(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" font-family="DejaVu Sans">`);
  svg.push(`<rect width="100%" height="100%" fill="#e3e8d2"/>`);
  // A grid every 50 m, labelled every 100 m.
  for (let x = Math.ceil(minX / 50) * 50; x <= maxX; x += 50) {
    svg.push(`<line x1="${px(x)}" y1="0" x2="${px(x)}" y2="${height}" stroke="#cfd6bd" stroke-width="${x % 100 ? 1 : 2}"/>`);
    if (x % 100 === 0) svg.push(`<text x="${+px(x) + 6}" y="22" font-size="18" fill="#9aa287">x ${x} m</text>`);
  }
  for (let z = Math.ceil(minZ / 50) * 50; z <= maxZ; z += 50) {
    svg.push(`<line x1="0" y1="${pz(z)}" x2="${width}" y2="${pz(z)}" stroke="#cfd6bd" stroke-width="${z % 100 ? 1 : 2}"/>`);
    if (z % 100 === 0) svg.push(`<text x="6" y="${+pz(z) - 6}" font-size="18" fill="#9aa287">z ${z} m</text>`);
  }
  // Tree canopies.
  for (const t of map.trees) {
    svg.push(`<circle cx="${px(t.x)}" cy="${pz(t.z)}" r="${2.6 * k}" fill="${mix(0x3c6531, 0x93b46a, t.shade)}" fill-opacity="0.8"/>`);
  }
  // Side streets: verge, then asphalt.
  for (const s of map.streets) {
    svg.push(`<polyline points="${pts(s.points)}" fill="none" stroke="#c4bfb2" stroke-width="${(s.halfWidth * 2 + 1.4) * k}" stroke-linecap="round" stroke-linejoin="round"/>`);
  }
  for (const s of map.streets) {
    svg.push(`<polyline points="${pts(s.points)}" fill="none" stroke="#9a978f" stroke-width="${s.halfWidth * 2 * k}" stroke-linecap="round" stroke-linejoin="round"/>`);
  }
  // The level's road, with its painted centre line.
  svg.push(`<polygon points="${pts(map.road.outline)}" fill="#7f7c77" stroke="#c4bfb2" stroke-width="${1.44 * k}" stroke-linejoin="round"/>`);
  svg.push(`<polygon points="${pts(map.road.outline)}" fill="#7f7c77"/>`);
  svg.push(`<polyline points="${pts(map.road.centre)}" fill="none" stroke="#f4f1e6" stroke-width="${0.15 * k}" stroke-dasharray="${2.4 * k} ${5.4 * k}"/>`);
  // Buildings, rotated as in src/village.ts: local x runs along (cos yaw, −sin yaw).
  for (const h of map.houses) {
    const deg = (-h.yaw * 180) / Math.PI;
    svg.push(
      `<rect x="${(-h.w / 2) * k}" y="${(-h.d / 2) * k}" width="${h.w * k}" height="${h.d * k}" fill="${roofColour(h.roof)}" stroke="#4b3f35" stroke-width="1.5" transform="translate(${px(h.x)} ${pz(h.z)}) rotate(${deg.toFixed(2)})"/>`,
    );
  }
  // Real buildings: OpenStreetMap footprints, roof colour from their spec (outlined darker when described).
  for (const o of map.osm) {
    const fill = o.roof.startsWith('#') ? roofColour(parseInt(o.roof.slice(1), 16)) : o.roof;
    svg.push(`<polygon points="${pts(o.points)}" fill="${fill}" stroke="${o.described ? '#1f1a16' : '#4b3f35'}" stroke-width="${o.described ? 2.5 : 1.5}"/>`);
    if (o.number) {
      const cx = o.points.reduce((a, p) => a + p[0], 0) / o.points.length, cz = o.points.reduce((a, p) => a + p[1], 0) / o.points.length;
      svg.push(`<text x="${px(cx)}" y="${+pz(cz) + 5}" text-anchor="middle" font-size="14" fill="#fff" stroke="#000" stroke-width="3" paint-order="stroke">${o.number}</text>`);
    }
  }
  // Landmarks and the circuit's views.
  for (const l of map.labels) {
    const colour = l.kind === 'view' ? '#2563eb' : '#b91c1c';
    svg.push(`<circle cx="${px(l.x)}" cy="${pz(l.z)}" r="7" fill="${colour}" stroke="#fff" stroke-width="2.5"/>`);
    svg.push(
      `<text x="${+px(l.x) + 12}" y="${+pz(l.z) + 7}" font-size="21" font-weight="bold" fill="${colour}" stroke="#fff" stroke-width="5" paint-order="stroke">${esc(l.text)}</text>`,
    );
  }
  // Title, north arrow and a 50 m scale bar.
  svg.push(`<text x="${width - 24}" y="44" text-anchor="end" font-size="30" font-weight="bold" fill="#333" stroke="#fff" stroke-width="6" paint-order="stroke">${esc(map.title)}</text>`);
  const nx = width - 60, ny = 90;
  svg.push(`<path d="M ${nx} ${ny} l 16 44 l -16 -12 l -16 12 z" fill="#333"/><text x="${nx}" y="${ny + 66}" text-anchor="middle" font-size="22" font-weight="bold" fill="#333">S</text>`);
  const sy = height - 30;
  svg.push(`<rect x="24" y="${sy}" width="${50 * k}" height="10" fill="#333"/><rect x="${24 + 25 * k}" y="${sy}" width="${25 * k}" height="10" fill="#fff" stroke="#333" stroke-width="2"/>`);
  svg.push(`<text x="24" y="${sy - 8}" font-size="18" fill="#333">0</text><text x="${24 + 50 * k}" y="${sy - 8}" text-anchor="middle" font-size="18" fill="#333">50 m</text>`);
  svg.push('</svg>');

  const file = `${map.id}.png`;
  await sharp(Buffer.from(svg.join('\n'))).png({ compressionLevel: 9 }).toFile(here(`../maps/${file}`));
  meta.push({ id: map.id, title: map.title, image: `maps/${file}`, width, height, pxPerMetre: k, minX, minZ });
  console.log(`${file}: ${width}×${height} px, ${map.houses.length} houses, ${map.trees.length} trees`);
}

await writeFile(
  here('../maps/maps.js'),
  `// Generated by annotator/tools/build-maps.mjs. Pixel (u, v) = ((x − minX) · pxPerMetre, (z − minZ) · pxPerMetre),\n` +
    `// where world x points east and world z points south, as in the game.\nwindow.ANNOTATOR_MAPS = ${JSON.stringify(meta, null, 2)};\n`,
);
