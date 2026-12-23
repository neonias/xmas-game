// Renders the village with the house kit, to compare house specs with the Street View photos.
//
//   node tools/houses/render.mjs --photo harry-front.png            photo (top) and the same view rendered (bottom)
//   node tools/houses/render.mjs --house n91 [--side front|back|left|right|top] [--dist 22]
//   node tools/houses/render.mjs --camera x,z,bearing [--height 2.5]   (with --photo: the photo above this corrected view)
//
// Options: --map eggs|circuit (which annotated photos and roads; default eggs), --fov <horizontal degrees, default 100>, --pitch <degrees up, default 2>, --height <camera metres
// above ground, default 2.5>, --width 1400, --out <png path>. Photo cameras come from
// annotator/annotations-exports/annotations-eggs.json. Specs are read fresh from src/houses/specs/*.json on
// every run, so several people can render at once. Prints the path of the PNG it wrote.
import { build } from 'esbuild';
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readdir, readFile, rm, stat, writeFile, rename } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const root = fileURLToPath(new URL('../../', import.meta.url));
const args = process.argv.slice(2);
const opt = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : fallback;
};
const fov = +opt('fov', 100);
const camHeight = +opt('height', 2.5);
const pitchDeg = +opt('pitch', 2);
const W = +opt('width', 1400);

// ---- camera
const terrain = (z) => 7 * (1 - smooth(z, 88, 185)) + 12 * smooth(z, 338, 478);
function smooth(x, a, b) {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}
// --map eggs (default) or circuit: which annotations and which roads.
const mapId = opt('map', 'eggs');
if (!['eggs', 'circuit'].includes(mapId)) throw new Error('--map must be eggs or circuit');
const annotations = JSON.parse(await readFile(join(root, `annotator/annotations-exports/annotations-${mapId}.json`), 'utf8')).annotations;
const buildings = JSON.parse(await readFile(join(root, 'src/houses/buildings.json'), 'utf8'));
let camera, photoFile = null, aspect = 16 / 9, label;
const photo = opt('photo');
const houseId = opt('house');
const cam = opt('camera');
if (photo) {
  const a = annotations.find((q) => q.image === photo || q.image === `${photo}.png`);
  if (!a) throw new Error(`No annotated photo "${photo}". Known: ${annotations.map((q) => q.image).join(', ')}`);
  photoFile = join(root, 'annotator/streetview-images', a.image);
  const meta = await sharp(photoFile).metadata();
  aspect = meta.width / meta.height;
  camera = { x: a.x, z: a.z, bearing: a.bearingDeg };
  label = `${a.image}  (#${a.number}, x ${a.x}, z ${a.z}, ${Math.round(a.bearingDeg)}°)`;
  // --photo with --camera: the photo above a corrected view.
  if (cam) {
    const [x, z, bearing] = cam.split(',').map(Number);
    camera = { x, z, bearing };
    label += `  → corrected camera ${cam}`;
  }
} else if (houseId) {
  const b = buildings.find((q) => q.id === houseId);
  if (!b) throw new Error(`No building "${houseId}" in src/houses/buildings.json`);
  const side = opt('side', 'front');
  const dist = +opt('dist', Math.max(16, Math.max(b.frame.width, b.frame.depth) * 1.6));
  const { x, z, yaw } = b.frame;
  if (side === 'top') {
    camera = { x, z, y: terrain(z) + dist * 2.2, yaw: yaw, pitch: -Math.PI / 2 + 0.001 };
  } else {
    const turn = { front: 0, right: Math.PI / 2, back: Math.PI, left: -Math.PI / 2 }[side] ?? 0;
    // Stand off the chosen side, a little to the left, looking at the house.
    const a = yaw + turn + 0.35;
    const cx = x + Math.sin(a) * dist, cz = z + Math.cos(a) * dist;
    const bearing = (Math.atan2(x - cx, -(z - cz)) * 180) / Math.PI;
    camera = { x: cx, z: cz, bearing, height: 4.5 };
  }
  label = `${houseId} ${b.number ? '(č. ' + b.number + ')' : ''} – ${side}`;
} else if (cam) {
  const [x, z, bearing] = cam.split(',').map(Number);
  camera = { x, z, bearing };
  label = `camera ${cam}`;
} else {
  console.error('Pass --photo <file>, --house <id> or --camera x,z,bearing.');
  process.exit(2);
}
if (camera.yaw === undefined) {
  const b = (camera.bearing * Math.PI) / 180;
  camera = { x: camera.x, z: camera.z, y: terrain(camera.z) + (camera.height ?? camHeight), yaw: -b, pitch: (pitchDeg * Math.PI) / 180 };
}
camera.fov = fov;
const H = Math.round(W / aspect);

// ---- specs
const specDir = join(root, 'src/houses/specs');
const specs = [];
const problems = [];
for (const f of (await readdir(specDir)).filter((n) => n.endsWith('.json'))) {
  try {
    const s = JSON.parse(await readFile(join(specDir, f), 'utf8'));
    if (!buildings.some((b) => b.id === s.id) && !(String(s.id).startsWith('x-') && s.frame)) problems.push(`${f}: unknown building id "${s.id}" (extra buildings need an id starting with "x-" and a "frame")`);
    if (f !== `${s.id}.json`) problems.push(`${f}: the file should be named ${s.id}.json`);
    specs.push(s);
  } catch (e) {
    problems.push(`${f}: ${e.message}`);
  }
}
for (const p of problems) console.warn('SPEC PROBLEM', p);

// ---- bundle (cached; rebuilt when any source is newer)
const cacheDir = join(root, 'tools/houses/.cache');
await mkdir(cacheDir, { recursive: true });
const bundlePath = join(cacheDir, 'preview.js');
const sources = ['tools/houses/preview/main.ts', 'src/houses/kit.ts', 'src/houses/village-houses.ts', 'src/route.ts', 'src/village.ts', 'src/egg-map.ts', 'src/circuit-map.ts'];
const newest = Math.max(...(await Promise.all(sources.map(async (s) => (await stat(join(root, s))).mtimeMs))));
if (!existsSync(bundlePath) || (await stat(bundlePath)).mtimeMs < newest) {
  const out = await build({ entryPoints: [join(root, 'tools/houses/preview/main.ts')], bundle: true, format: 'iife', write: false, logLevel: 'error', minify: true });
  const tmp = `${bundlePath}.${process.pid}.tmp`;
  await writeFile(tmp, out.outputFiles[0].text);
  await rename(tmp, bundlePath);
}

// ---- render in headless Chrome
const work = await mkdtemp(join(tmpdir(), 'house-render-'));
const data = { buildings, specs, camera, width: W, height: H, map: mapId };
await writeFile(
  join(work, 'index.html'),
  `<!DOCTYPE html><html><head><meta charset="utf-8"><style>html,body{margin:0;background:#000;overflow:hidden}</style></head><body>` +
    `<script>window.__DATA=${JSON.stringify(data)}</script><script src="file://${bundlePath}"></script></body></html>`,
);
const chromeDir = join(process.env.HOME, '.cache/ms-playwright');
const chromium = (await readdir(chromeDir)).filter((d) => /^chromium-\d+$/.test(d)).sort().at(-1);
const chrome = join(chromeDir, chromium, 'chrome-linux64/chrome');
const shot = join(work, 'render.png');
await new Promise((done, fail) => {
  const p = spawn(chrome, [
    '--headless=new', '--no-sandbox', '--disable-gpu-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader',
    '--allow-file-access-from-files', `--user-data-dir=${join(work, 'profile')}`, `--window-size=${W},${H}`, '--hide-scrollbars',
    '--virtual-time-budget=20000', `--screenshot=${shot}`, `file://${join(work, 'index.html')}`,
  ], { stdio: ['ignore', 'ignore', 'pipe'] });
  let err = '';
  p.stderr.on('data', (d) => (err += d));
  const timer = setTimeout(() => p.kill('SIGKILL'), 90000);
  p.on('exit', () => (clearTimeout(timer), existsSync(shot) ? done() : fail(new Error('Chrome made no screenshot:\n' + err.slice(-2000)))));
});

// ---- compose
const name = (photo ?? houseId ?? cam).replace(/[^\w.-]+/g, '_').replace(/\.png$/, '');
const out = opt('out', join(tmpdir(), `house-render-${name}-${process.pid}.png`));
const caption = (text, w) =>
  Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="34"><rect width="100%" height="100%" fill="#222"/><text x="10" y="23" font-family="DejaVu Sans" font-size="17" fill="#fff">${text.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</text></svg>`);
if (photoFile) {
  const ph = await sharp(photoFile).resize(W, H, { fit: 'fill' }).png().toBuffer();
  await sharp({ create: { width: W, height: H * 2 + 68, channels: 3, background: '#222' } })
    .composite([
      { input: caption('PHOTO ' + label, W), top: 0, left: 0 },
      { input: ph, top: 34, left: 0 },
      { input: caption(`RENDER  fov ${fov}°, camera ${camHeight} m`, W), top: H + 34, left: 0 },
      { input: shot, top: H + 68, left: 0 },
    ])
    .png()
    .toFile(out);
} else {
  await sharp({ create: { width: W, height: H + 34, channels: 3, background: '#222' } })
    .composite([{ input: caption(label, W), top: 0, left: 0 }, { input: shot, top: 34, left: 0 }])
    .png()
    .toFile(out);
}
await rm(work, { recursive: true, force: true });
console.log(out);
