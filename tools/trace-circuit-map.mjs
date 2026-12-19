// Writes src/circuit-map.ts: houses, tree cover and side streets for the "Kolečko okolo dediny" race track
// where it leaves the area of the egg route's traced map (east of x ≈ 326 m and north of z ≈ -28 m).
// It reads the local reference maps in pictures/ (not published) and uses the same colour tests as
// tools/trace-egg-map.html: grey building fills and outlines on the Google map, roof colours and tree
// canopies from the satellite view.
// Usage: node tools/trace-circuit-map.mjs
import { writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const read = async (file) => {
  const { data, info } = await sharp(fileURLToPath(new URL(`../pictures/${file}`, import.meta.url))).raw().toBuffer({ resolveWithObject: true });
  return { w: info.width, h: info.height, c: info.channels, d: data };
};
const map = await read('okruh-2-mapa-topview-map.png');
const sat = await read('okruh-2-mapa-topview-satellite.png');
const at = (img, x, y) => {
  const i = (Math.round(y) * img.w + Math.round(x)) * img.c;
  return [img.d[i], img.d[i + 1], img.d[i + 2]];
};

function affine(pairs) {
  // Least squares for u = a x + b y + c, v = d x + e y + f.
  const A = [[0, 0, 0], [0, 0, 0], [0, 0, 0]], bu = [0, 0, 0], bv = [0, 0, 0];
  for (const [[x, y], [u, v]] of pairs) {
    const r = [x, y, 1];
    for (let i = 0; i < 3; i++) {
      for (let j = 0; j < 3; j++) A[i][j] += r[i] * r[j];
      bu[i] += r[i] * u;
      bv[i] += r[i] * v;
    }
  }
  const solve = (M, b) => {
    const m = M.map((row, i) => [...row, b[i]]);
    for (let i = 0; i < 3; i++) {
      let p = i;
      for (let k = i + 1; k < 3; k++) if (Math.abs(m[k][i]) > Math.abs(m[p][i])) p = k;
      [m[i], m[p]] = [m[p], m[i]];
      for (let k = 0; k < 3; k++) {
        if (k === i) continue;
        const f = m[k][i] / m[i][i];
        for (let j = i; j < 4; j++) m[k][j] -= f * m[i][j];
      }
    }
    return m.map((row, i) => row[3] / row[i]);
  };
  const [a, b, c] = solve(A, bu), [d, e, f] = solve(A, bv);
  return { at: ([x, y]) => [a * x + b * y + c, d * x + e * y + f], scale: Math.sqrt(Math.abs(a * e - b * d)) };
}

// Route corners on the circuit map: home, the bend at the bus stop, and the four street corners (Pohľad 1–4).
const corners = [[277, 318], [551, 478], [478, 738], [823, 918], [945, 542], [686, 325]];
// The same places in world metres, from src/egg-map.ts (the egg route and its traced side streets).
const world = [[-58.12, 0], [106.83, 93.55], [56.5, 257.4], [267.3, 353.1], [333.2, 126.2], [188.2, 2.8]];
// And on the satellite view.
const satCorners = [[245, 253], [523, 410], [449, 676], [793, 855], [918, 478], [658, 262]];
const toWorld = affine(corners.map((p, i) => [p, world[i]]));
const toSat = affine(corners.map((p, i) => [p, satCorners[i]]));
const scale = toWorld.scale;
const round = (v) => +v.toFixed(2);
const worldOf = (p) => toWorld.at(p).map(round);
// Only what the egg route's map does not cover, and not too far from the track.
const outsideEggMap = ([x, z]) => (x > 326 || z < -28) && x < 470 && z > -150 && z < 470;

function hull(points) {
  points.sort((p, q) => p[0] - q[0] || p[1] - q[1]);
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lower = [], upper = [];
  for (const p of points) {
    while (lower.length >= 2 && cross(lower.at(-2), lower.at(-1), p) <= 0) lower.pop();
    lower.push(p);
  }
  for (const p of points.slice().reverse()) {
    while (upper.length >= 2 && cross(upper.at(-2), upper.at(-1), p) <= 0) upper.pop();
    upper.push(p);
  }
  return lower.slice(0, -1).concat(upper.slice(0, -1));
}
function minRect(points) {
  const h = hull(points);
  let best = null;
  for (let i = 0; i < h.length; i++) {
    const [x0, y0] = h[i], [x1, y1] = h[(i + 1) % h.length];
    const angle = Math.atan2(y1 - y0, x1 - x0);
    const c = Math.cos(angle), s = Math.sin(angle);
    let minU = Infinity, maxU = -Infinity, minV = Infinity, maxV = -Infinity;
    for (const [x, y] of h) {
      const u = x * c + y * s, v = -x * s + y * c;
      minU = Math.min(minU, u); maxU = Math.max(maxU, u);
      minV = Math.min(minV, v); maxV = Math.max(maxV, v);
    }
    const area = (maxU - minU) * (maxV - minV);
    if (!best || area < best.area) {
      const cu = (minU + maxU) / 2, cv = (minV + maxV) / 2;
      best = { area, angle, w: maxU - minU + 1, d: maxV - minV + 1, cx: cu * c - cv * s, cy: cu * s + cv * c };
    }
  }
  return best;
}

// Grey buildings, and the pale yellow of shops and businesses; then the blue-grey building outline.
const fill = (r, g, b) =>
  (Math.abs(r - 232) <= 2 && Math.abs(g - 233) <= 2 && Math.abs(b - 237) <= 2) ||
  (Math.abs(r - 253) <= 2 && Math.abs(g - 249) <= 2 && Math.abs(b - 239) <= 3);
const edge = (r, g, b) => r >= 203 && r <= 233 && b - r >= 3 && b >= 226 && g >= 212 && g <= b + 1;
const mask = new Uint8Array(map.w * map.h);
for (let y = 0; y < map.h; y++)
  for (let x = 0; x < map.w; x++) {
    const [r, g, b] = at(map, x, y);
    if (fill(r, g, b)) mask[y * map.w + x] = 2;
    else if (edge(r, g, b)) mask[y * map.w + x] = 1;
  }
const seen = new Uint8Array(map.w * map.h);
const houses = [];
for (let start = 0; start < mask.length; start++) {
  if (!mask[start] || seen[start]) continue;
  const stack = [start], points = [];
  let core = 0;
  seen[start] = 1;
  while (stack.length) {
    const p = stack.pop();
    const x = p % map.w, y = (p / map.w) | 0;
    points.push([x, y]);
    if (mask[p] === 2) core++;
    for (const q of [p - 1, p + 1, p - map.w, p + map.w]) {
      if (q >= 0 && q < mask.length && mask[q] && !seen[q] && Math.abs((q % map.w) - x) <= 1) {
        seen[q] = 1;
        stack.push(q);
      }
    }
  }
  if (core < 25 || points.length < 45) continue;
  const rect = minRect(points);
  if (points.length / rect.area < 0.55 || Math.min(rect.w, rect.d) < 5) continue;
  // Map-wide fills (the grey village background) are not buildings.
  if (rect.w * rect.d > 9000) continue;
  const [wx, wz] = worldOf([rect.cx, rect.cy]);
  if (!outsideEggMap([wx, wz])) continue;
  const c = Math.cos(rect.angle), s = Math.sin(rect.angle);
  const samples = [];
  for (let i = -2; i <= 2; i++)
    for (let j = -2; j <= 2; j++) {
      const u = (i / 2) * rect.w * 0.3, v = (j / 2) * rect.d * 0.3;
      const [sx, sy] = toSat.at([rect.cx + u * c - v * s, rect.cy + u * s + v * c]);
      if (sx >= 0 && sy >= 0 && sx < sat.w && sy < sat.h) samples.push(at(sat, sx, sy));
    }
  const median = (k) => samples.map((p) => p[k]).sort((a, b) => a - b)[samples.length >> 1] ?? 150;
  const roof = samples.length ? (median(0) << 16) | (median(1) << 8) | median(2) : 0x8a6a55;
  houses.push([wx, wz, round(rect.w * scale), round(rect.d * scale), +(-rect.angle).toFixed(3), roof]);
}

// Tree cover: dark, mottled green on the satellite, away from buildings and roads.
const trees = [];
const step = 9;
for (let y = step / 2; y < map.h; y += step)
  for (let x = step / 2; x < map.w; x += step) {
    const jx = x + ((Math.sin(x * 12.9 + y * 78.2) * 43758.5) % 1) * step * 0.6;
    const jy = y + ((Math.sin(x * 39.3 + y * 11.1) * 24634.6) % 1) * step * 0.6;
    const [mr, mg, mb] = at(map, jx, jy);
    if (fill(mr, mg, mb) || edge(mr, mg, mb) || (mr < 200 && mb > mr + 10)) continue;
    const [wx, wz] = worldOf([jx, jy]);
    if (!outsideEggMap([wx, wz])) continue;
    const [sx, sy] = toSat.at([jx, jy]);
    if (sx < 2 || sy < 2 || sx >= sat.w - 2 || sy >= sat.h - 2) continue;
    let r = 0, g = 0, b = 0, sq = 0;
    for (let i = -2; i <= 2; i++)
      for (let j = -2; j <= 2; j++) {
        const p = at(sat, sx + i, sy + j);
        r += p[0]; g += p[1]; b += p[2];
        sq += ((p[0] + p[1] + p[2]) / 3) ** 2;
      }
    r /= 25; g /= 25; b /= 25;
    const light = (r + g + b) / 3;
    const texture = Math.sqrt(Math.max(0, sq / 25 - light * light));
    if (g > r + 6 && g > b + 4 && light < 88 && light > 25 && texture > 11) trees.push([wx, wz, +(light / 92).toFixed(2)]);
  }

// Streets the egg route's map does not reach: on past Pohľad 3 to the east, and north from Pohľad 4.
const streets = [
  [2.4, [945, 542], [1060, 610], [1180, 680], [1300, 735], [1403, 770]],
  [2.2, [686, 325], [690, 262], [682, 205]],
].map(([halfWidth, ...points]) => [halfWidth, ...points.map(worldOf)]);

const lines = [
  '// Generated by tools/trace-circuit-map.mjs from the local circuit map and satellite views.',
  `// Scale: ${scale.toFixed(4)} m per map pixel. Only what lies beyond the egg route's traced map is listed.`,
  '',
  '/** Building footprints: centre x, centre z, width, depth, yaw, roof colour. */',
  `export const circuitHouses: [number, number, number, number, number, number][] = ${JSON.stringify(houses)};`,
  '',
  '/** Side streets: half width in metres, then the centreline points. */',
  `export const circuitSideRoads: [number, ...[number, number][]][] = ${JSON.stringify(streets)};`,
  '',
  '/** Tree cover samples from the satellite view: x, z, shade (0 dark to 1 light). */',
  `export const circuitTrees: [number, number, number][] = ${JSON.stringify(trees)};`,
  '',
];
await writeFile(new URL('../src/circuit-map.ts', import.meta.url), lines.join('\n'));
console.log(`scale ${scale.toFixed(4)} m/px, ${houses.length} houses, ${trees.length} tree samples`);
