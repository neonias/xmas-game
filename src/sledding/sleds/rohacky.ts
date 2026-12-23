// „Pancierové rohačky“ — dedove staré drevené rohačky na zvážanie dreva: hrubé ohýbané sanice, ktoré vpredu
// vybiehajú do dvoch vysokých rohov (jazdec sa ich drží a nimi kormidluje), okované železom s nitmi, ložná plocha
// z latiek a na pretek „obrnené“: vpredu debnička a prisrutkovaná lopata na sneh ako pluh, vzadu vrece zemiakov
// a kanva na mlieko ako záťaž, vyrezávaná tabuľka PANCIER, lampáš na rohu a slamená hviezda.
// Units are metres, forward +z, up +y, origin on the snow under the middle of the sled.
import {
  BoxGeometry,
  BufferGeometry,
  CanvasTexture,
  CatmullRomCurve3,
  ConeGeometry,
  CylinderGeometry,
  Float32BufferAttribute,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  Quaternion,
  SphereGeometry,
  SRGBColorSpace,
  TorusGeometry,
  Vector3,
  type Material,
  type Object3D,
} from 'three';
import type { SledDesign, SledRig, SledTheme } from './types';

// ---- shared geometries (unit sized, scaled per mesh)
const BOX = new BoxGeometry();
const BALL = new SphereGeometry(1, 10, 7);
const LUMP = new SphereGeometry(1, 7, 5);
const SNOW = new SphereGeometry(1, 10, 3, 0, Math.PI * 2, 0, Math.PI / 2);
const CYL = new CylinderGeometry(1, 1, 1, 10);
const CYL6 = new CylinderGeometry(1, 1, 1, 6);
const CONE = new ConeGeometry(1, 1, 10);
const SHOULDER = new CylinderGeometry(0.55, 1, 1, 10);
const RING = new TorusGeometry(1, 0.14, 4, 10);

// ---- materials (cached per theme)
const materialCache = new Map<string, MeshStandardMaterial>();
function mat(color: number, roughness = 0.9, metalness = 0, emissive = 0) {
  const key = `${color}/${roughness}/${metalness}/${emissive}`;
  let m = materialCache.get(key);
  if (!m) {
    m = new MeshStandardMaterial({ color, roughness, metalness, emissive, flatShading: false });
    materialCache.set(key, m);
  }
  return m;
}

type Palette = {
  runner: number;
  beam: number;
  slats: number[];
  dark: number;
  iron: number;
  rivet: number;
  burlap: number;
  churn: number;
  shovel: number;
  rope: number;
  straw: number;
  plate: string;
};
const NORMAL: Palette = {
  runner: 0x6a4a30,
  beam: 0x7a5838,
  slats: [0x8a6a48, 0x7b5c3e, 0x917556, 0x857661, 0x7f6145],
  dark: 0x2e2117,
  iron: 0x34322f,
  rivet: 0x5a5753,
  burlap: 0xa88a5c,
  churn: 0xaab0b5,
  shovel: 0xb8402f,
  rope: 0xbfa877,
  straw: 0xe0c065,
  plate: '#8a5a33',
};
const CARTOON: Palette = {
  runner: 0xb8692e,
  beam: 0xcf7f3c,
  slats: [0xe6a35a, 0xd99449, 0xf0b56b, 0xdda05e, 0xe8ac62],
  dark: 0x5a2d14,
  iron: 0x4a4f63,
  rivet: 0xc9ccd6,
  burlap: 0xd9b26e,
  churn: 0xc5d9ea,
  shovel: 0xe8352b,
  rope: 0xf0d48a,
  straw: 0xffd447,
  plate: '#c9813f',
};

// ---- little builders
function put(parent: Object3D, geometry: BufferGeometry, material: Material, x: number, y: number, z: number, sx: number, sy: number, sz: number) {
  const mesh = new Mesh(geometry, material);
  mesh.position.set(x, y, z);
  mesh.scale.set(sx, sy, sz);
  parent.add(mesh);
  return mesh;
}
const box = (p: Object3D, m: Material, x: number, y: number, z: number, w: number, h: number, d: number) => put(p, BOX, m, x, y, z, w, h, d);
const UP = new Vector3(0, 1, 0);
function rod(p: Object3D, m: Material, a: Vector3, b: Vector3, r: number, geometry: BufferGeometry = CYL) {
  const d = b.clone().sub(a);
  const mesh = put(p, geometry, m, (a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2, r, d.length(), r);
  mesh.quaternion.setFromUnitVectors(UP, d.normalize());
  return mesh;
}
const v = (x: number, y: number, z: number) => new Vector3(x, y, z);

/** A rectangular beam swept along a path in the y–z plane; `w` across x, `h(i)` along the path's in-plane normal. */
function sweep(points: Vector3[], w: number, h: (u: number) => number, offset = 0): BufferGeometry {
  const n = points.length;
  const rings: Vector3[][] = [];
  for (let i = 0; i < n; i++) {
    const a = points[Math.max(0, i - 1)];
    const b = points[Math.min(n - 1, i + 1)];
    const t = b.clone().sub(a).normalize();
    const normal = new Vector3(0, t.z, -t.y); // in-plane, pointing "up" where the path runs +z
    const hh = h(i / (n - 1)) / 2;
    const c = points[i].clone().addScaledVector(normal, offset);
    rings.push([
      c.clone().add(v(-w / 2, 0, 0)).addScaledVector(normal, -hh),
      c.clone().add(v(w / 2, 0, 0)).addScaledVector(normal, -hh),
      c.clone().add(v(w / 2, 0, 0)).addScaledVector(normal, hh),
      c.clone().add(v(-w / 2, 0, 0)).addScaledVector(normal, hh),
    ]);
  }
  const pos: number[] = [];
  const index: number[] = [];
  // four sides, each with its own vertices so the edges stay crisp
  for (let s = 0; s < 4; s++) {
    const base = pos.length / 3;
    for (let i = 0; i < n; i++) {
      const p0 = rings[i][s], p1 = rings[i][(s + 1) % 4];
      pos.push(p0.x, p0.y, p0.z, p1.x, p1.y, p1.z);
    }
    for (let i = 0; i < n - 1; i++) {
      const a = base + i * 2, b = a + 1, c = a + 2, d = a + 3;
      index.push(a, c, b, b, c, d);
    }
  }
  // end caps
  for (const [i, flip] of [[0, true], [n - 1, false]] as const) {
    const base = pos.length / 3;
    for (const p of rings[i]) pos.push(p.x, p.y, p.z);
    if (flip) index.push(base, base + 1, base + 2, base, base + 2, base + 3);
    else index.push(base, base + 2, base + 1, base, base + 3, base + 2);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  // the winding above may face inwards depending on the side order; check one face and flip everything if so
  return fixWinding(g);
}
function fixWinding(g: BufferGeometry) {
  const p = g.getAttribute('position');
  const idx = g.getIndex()!;
  // side 0 is the bottom (−normal), so at the start of a path running +z its first face must point down
  const a = new Vector3().fromBufferAttribute(p, idx.getX(0));
  const b = new Vector3().fromBufferAttribute(p, idx.getX(1));
  const c = new Vector3().fromBufferAttribute(p, idx.getX(2));
  const faceN = b.clone().sub(a).cross(c.clone().sub(a));
  if (faceN.y > 0) {
    const arr = idx.array as Uint16Array | Uint32Array;
    for (let i = 0; i < arr.length; i += 3) [arr[i + 1], arr[i + 2]] = [arr[i + 2], arr[i + 1]];
    idx.needsUpdate = true;
    g.computeVertexNormals();
  }
  return g;
}

// ---- the runner: rear upturn, long flat run, then the big front curl up into a horn bending back to the rider
const RUNNER_X = 0.27;
const RUNNER_PATH = new CatmullRomCurve3(
  [
    v(0, 0.135, -1.0),
    v(0, 0.08, -0.95),
    v(0, 0.053, -0.84),
    v(0, 0.05, -0.4),
    v(0, 0.05, 0.2),
    v(0, 0.062, 0.56),
    v(0, 0.135, 0.79),
    v(0, 0.3, 0.94),
    v(0, 0.5, 0.985),
    v(0, 0.66, 0.935),
    v(0, 0.77, 0.82),
    v(0, 0.815, 0.68),
  ],
  false,
  'centripetal',
);
const SAMPLES = 44;
const runnerPoints = RUNNER_PATH.getSpacedPoints(SAMPLES);
/** Where the runner turns into the steerable horn (the top of the front curl). */
const HORN_SPLIT = runnerPoints.findIndex((p, i) => i > SAMPLES / 2 && p.y > 0.6);
const HORN_PIVOT = runnerPoints[HORN_SPLIT].clone();
const runnerThickness = (u: number) => 0.088 - 0.03 * Math.max(0, (u - 0.6) / 0.4);
let runnerGeometries: { body: BufferGeometry; horn: BufferGeometry; shoe: BufferGeometry } | null = null;
function runnerGeometry() {
  if (!runnerGeometries) {
    const total = SAMPLES;
    const body = runnerPoints.slice(0, HORN_SPLIT + 1);
    const horn = runnerPoints.slice(HORN_SPLIT).map((p) => p.clone().sub(HORN_PIVOT));
    const shoeEnd = runnerPoints.findIndex((p, i) => i > SAMPLES / 2 && p.y > 0.4);
    runnerGeometries = {
      body: sweep(body, 0.068, (u) => runnerThickness((u * HORN_SPLIT) / total)),
      horn: sweep(horn, 0.062, (u) => runnerThickness((HORN_SPLIT + u * (total - HORN_SPLIT)) / total)),
      // the iron shoe hugs the underside / front face of the runner
      shoe: sweep(runnerPoints.slice(1, shoeEnd + 1), 0.074, () => 0.014, -0.047),
    };
  }
  return runnerGeometries;
}

let plateMaterial: MeshStandardMaterial | null = null;
let plateMaterialCartoon: MeshStandardMaterial | null = null;
function namePlate(cartoon: boolean) {
  const cached = cartoon ? plateMaterialCartoon : plateMaterial;
  if (cached) return cached;
  const W = 512, H = 128;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;
  const pal = cartoon ? CARTOON : NORMAL;
  ctx.fillStyle = pal.plate;
  ctx.fillRect(0, 0, W, H);
  // wood grain
  for (let i = 0; i < 26; i++) {
    ctx.strokeStyle = `rgba(40,22,10,${0.08 + (i % 4) * 0.04})`;
    ctx.lineWidth = 1 + (i % 3);
    ctx.beginPath();
    const y = (i * 37) % H;
    ctx.moveTo(0, y);
    ctx.bezierCurveTo(W * 0.3, y + 6, W * 0.6, y - 7, W, y + 3);
    ctx.stroke();
  }
  ctx.strokeStyle = 'rgba(30,16,6,0.7)';
  ctx.lineWidth = 8;
  ctx.strokeRect(10, 10, W - 20, H - 20);
  ctx.font = 'bold 82px Georgia, "DejaVu Serif", serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  // carved: light lower-right edge, dark letters
  ctx.fillStyle = cartoon ? '#ffe2b0' : '#c9a57a';
  ctx.fillText('PANCIER', W / 2 + 3, H / 2 + 7);
  ctx.fillStyle = cartoon ? '#4a1e08' : '#24140a';
  ctx.fillText('PANCIER', W / 2, H / 2 + 4);
  // tiny hearts, as a village carver would
  ctx.fillStyle = cartoon ? '#e8352b' : '#7a2418';
  for (const x of [34, W - 34]) {
    ctx.beginPath();
    ctx.arc(x - 6, H / 2 - 4, 7, 0, Math.PI * 2);
    ctx.arc(x + 6, H / 2 - 4, 7, 0, Math.PI * 2);
    ctx.moveTo(x - 13, H / 2);
    ctx.lineTo(x, H / 2 + 16);
    ctx.lineTo(x + 13, H / 2);
    ctx.fill();
  }
  const map = new CanvasTexture(canvas);
  map.colorSpace = SRGBColorSpace;
  map.anisotropy = 4;
  const m = new MeshStandardMaterial({ map, roughness: 0.85 });
  if (cartoon) plateMaterialCartoon = m;
  else plateMaterial = m;
  return m;
}

function build(theme: SledTheme = {}): SledRig {
  const pal = theme.cartoon ? CARTOON : NORMAL;
  const winter = !!theme.winter;
  const runnerM = mat(pal.runner, 0.92);
  const beamM = mat(pal.beam, 0.9);
  const darkM = mat(pal.dark, 1);
  const ironM = mat(pal.iron, 0.55, 0.55);
  const rivetM = mat(pal.rivet, 0.4, 0.7);
  const ropeM = mat(pal.rope, 1);
  const snowM = mat(0xf2f6fc, 1);
  const slatMs = pal.slats.map((c) => mat(c, 0.95));
  const leatherM = mat(theme.cartoon ? 0x7a3b1c : 0x3b2516, 0.8);

  const root = new Group();
  root.name = 'Pancierové rohačky';
  const geo = runnerGeometry();

  // ---- runners, iron shoes, horns
  // each horn turns about its own root, so the joint with the runner stays closed
  const hornGroups = new Map<number, Group>();
  const rivetSpots: Vector3[] = [];
  for (const side of [-1, 1]) {
    const x = side * RUNNER_X;
    const body = new Mesh(geo.body, runnerM);
    body.position.x = x;
    const shoe = new Mesh(geo.shoe, ironM);
    shoe.position.x = x;
    const horns = new Group();
    horns.name = side < 0 ? 'Ľavý roh' : 'Pravý roh';
    horns.position.copy(HORN_PIVOT).setX(x);
    hornGroups.set(side, horns);
    root.add(body, shoe, horns);
    horns.add(new Mesh(geo.horn, runnerM));
    // rivets along both faces of the shoe
    for (let i = 2; i < SAMPLES; i += 4) {
      const p = runnerPoints[i];
      if (p.y > 0.38 && p.z > 0) break;
      const a = runnerPoints[i - 1], b = runnerPoints[i + 1];
      const t = b.clone().sub(a).normalize();
      const below = p.clone().addScaledVector(v(0, t.z, -t.y), -0.045);
      for (const face of [-1, 1]) rivetSpots.push(v(x + face * 0.038, below.y, below.z));
    }
    // worn leather wrap and a round knob where the hands hold the horn
    const tip = runnerPoints[SAMPLES].clone().sub(HORN_PIVOT);
    const before = runnerPoints[SAMPLES - 6].clone().sub(HORN_PIVOT);
    rod(horns, leatherM, before, tip, 0.042, CYL6);
    put(horns, BALL, runnerM, 0, tip.y, tip.z - 0.005, 0.045, 0.045, 0.045);
    // a few dark knots and an axe nick on the runners
    put(root, LUMP, darkM, x + side * 0.034, 0.07, -0.3 + side * 0.25, 0.004, 0.012, 0.018);
  }
  const rivets = new InstancedMesh(BOX, rivetM, rivetSpots.length);
  const q = new Quaternion().setFromUnitVectors(UP, v(1, 0, 0));
  rivetSpots.forEach((p, i) => rivets.setMatrixAt(i, new Matrix4().compose(p, q, v(0.014, 0.006, 0.014))));
  root.add(rivets);

  // ---- frame: posts (kolíky), cross beams, side rails, slatted bed
  const postZ = [-0.72, -0.2, 0.32];
  for (const z of postZ) {
    for (const side of [-1, 1]) {
      box(root, beamM, side * RUNNER_X, 0.16, z, 0.05, 0.14, 0.055);
      // iron corner straps
      box(root, ironM, side * (RUNNER_X + 0.026), 0.12, z, 0.004, 0.09, 0.03);
    }
    box(root, beamM, 0, 0.255, z, 0.68, 0.05, 0.075);
    // peg ends sticking out of the beams
    for (const side of [-1, 1]) put(root, CYL6, darkM, side * 0.345, 0.255, z, 0.014, 0.012, 0.014).rotation.z = Math.PI / 2;
  }
  // a diagonal brace on each side between the front and middle posts
  for (const side of [-1, 1]) {
    rod(root, beamM, v(side * RUNNER_X, 0.09, -0.16), v(side * RUNNER_X, 0.23, 0.28), 0.016, CYL6);
    box(root, runnerM, side * RUNNER_X, 0.3, -0.21, 0.064, 0.05, 1.42);
  }
  // slats: weathered boards in slightly different shades, not quite straight
  const slatCount = 6;
  for (let i = 0; i < slatCount; i++) {
    const x = -0.28 + (i * 0.56) / (slatCount - 1);
    const len = 1.38 - (i % 3) * 0.03;
    const s = box(root, slatMs[i % slatMs.length], x, 0.338, -0.21 + (i % 2 ? 0.015 : -0.01), 0.088, 0.024, len);
    s.rotation.y = ((i * 7) % 5 - 2) * 0.004;
    s.rotation.z = ((i * 3) % 4 - 1.5) * 0.01;
    // nail heads over each beam
    for (const z of postZ) box(root, rivetM, x, 0.351, z, 0.012, 0.004, 0.012);
  }
  // axe marks: little wedge cuts in the boards and a beam
  for (const [x, z, r] of [[-0.17, 0.12, 0.5], [0.06, -0.42, -0.4], [0.23, 0.05, 0.9]] as const) {
    const cut = box(root, darkM, x, 0.349, z, 0.006, 0.004, 0.07);
    cut.rotation.y = r;
  }
  box(root, darkM, 0.12, 0.282, postZ[1] + 0.038, 0.06, 0.012, 0.004).rotation.z = 0.3;
  for (const [x, z] of [[-0.06, -0.62], [0.17, 0.28], [-0.25, -0.05]]) put(root, LUMP, darkM, x, 0.35, z, 0.014, 0.003, 0.02);

  // ---- front: cross bar between the front curls with the name plate
  const front = runnerPoints.reduce((best, p) => (p.z > best.z ? p : best));
  box(root, beamM, 0, 0.46, front.z - 0.03, 0.62, 0.07, 0.06);
  for (const side of [-1, 1]) put(root, CYL6, rivetM, side * RUNNER_X, 0.46, front.z - 0.03, 0.012, 0.09, 0.012).rotation.z = Math.PI / 2;
  const plate = box(root, namePlate(!!theme.cartoon), 0, 0.46, front.z + 0.004, 0.36, 0.09, 0.012);
  plate.rotation.x = -0.05;

  // crate bumper between the runners, nailed slats
  const crate = new Group();
  crate.position.set(0, 0.07, 0.68);
  root.add(crate);
  const crateM = slatMs[3];
  for (let i = 0; i < 3; i++) {
    const y = 0.04 + i * 0.1;
    box(crate, crateM, 0, y, 0.11, 0.46, 0.075, 0.016); // front
    box(crate, crateM, 0, y, -0.11, 0.46, 0.075, 0.016); // back
    for (const side of [-1, 1]) box(crate, crateM, side * 0.222, y, 0, 0.016, 0.075, 0.22);
  }
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) box(crate, beamM, sx * 0.21, 0.13, sz * 0.1, 0.03, 0.3, 0.03);
  box(crate, darkM, 0, -0.005, 0, 0.44, 0.01, 0.2); // shadowy bottom
  // a few split logs of firewood in the crate — what rohačky were made for
  const barkM = mat(theme.cartoon ? 0x8a5530 : 0x4e3b2a, 1);
  const cutM = mat(theme.cartoon ? 0xf2c98a : 0xc9a777, 0.9);
  for (const [x, y, r, a] of [[-0.1, 0.07, 0.055, 0.1], [0.03, 0.07, 0.06, -0.05], [0.14, 0.075, 0.05, 0.15], [-0.04, 0.17, 0.055, -0.2], [0.09, 0.18, 0.05, 0.08]]) {
    const log = new Group();
    log.position.set(x, y, 0);
    log.rotation.set(Math.PI / 2, 0, a);
    crate.add(log);
    put(log, CYL6, barkM, 0, 0, 0, r, 0.26, r);
    put(log, CYL6, cutM, 0, -0.131, 0, r * 0.86, 0.004, r * 0.86);
  }

  // the snow shovel bolted on as a cowcatcher: blade leaning back, handle lashed along the crate top
  const shovel = new Group();
  shovel.position.set(0, 0.03, front.z + 0.12);
  shovel.rotation.x = -0.38;
  root.add(shovel);
  const bladeM = mat(pal.shovel, 0.55, 0.35);
  box(shovel, bladeM, 0, 0.14, 0, 0.5, 0.28, 0.012);
  for (const side of [-1, 1]) {
    const wing = box(shovel, bladeM, side * 0.25, 0.14, -0.03, 0.012, 0.28, 0.07);
    wing.rotation.y = side * 0.25;
  }
  box(shovel, mat(0x8d9196, 0.35, 0.6), 0, 0.005, 0.004, 0.52, 0.014, 0.018); // worn steel edge
  box(shovel, bladeM, 0, 0.15, -0.012, 0.06, 0.25, 0.02); // pressed rib
  for (const side of [-1, 1]) {
    // bolted iron straps from the blade to the runners
    box(shovel, ironM, side * 0.17, 0.24, -0.06, 0.03, 0.008, 0.13);
    put(shovel, CYL6, rivetM, side * 0.17, 0.24, 0.008, 0.013, 0.012, 0.013).rotation.x = Math.PI / 2;
    put(shovel, CYL6, rivetM, side * 0.17, 0.07, 0.008, 0.013, 0.012, 0.013).rotation.x = Math.PI / 2;
  }
  const socket = new Vector3(0, 0.36, front.z + 0.0);
  rod(root, ironM, v(0, 0.29, front.z + 0.05), socket, 0.02);
  const handleEnd = v(0, 0.39, 0.5);
  rod(root, beamM, socket, handleEnd, 0.017);
  // D-grip at the end of the handle
  const dGrip = put(root, RING, mat(0x222222, 0.6), 0, 0.39, 0.45, 0.05, 0.04, 0.05);
  dGrip.rotation.x = Math.PI / 2;
  dGrip.rotation.z = Math.PI / 2;
  // rope lashing the handle to the crate
  for (const z of [0.62, 0.75]) {
    const lash = put(root, RING, ropeM, 0, 0.385, z, 0.03, 0.03, 0.12);
    lash.rotation.y = Math.PI / 2;
  }
  // hitch: an iron eye bolt on the blade front, for the dog team's towline
  const hitch = v(0, 0.21, front.z + 0.09);
  const eye = put(root, RING, ironM, hitch.x, hitch.y, hitch.z, 0.035, 0.035, 0.035);
  eye.rotation.y = Math.PI / 2;
  rod(root, ironM, v(0, 0.21, front.z + 0.03), v(0, 0.21, front.z + 0.07), 0.008);

  // mistletoe sprig tucked into the crate corner
  const mistletoe = new Group();
  mistletoe.position.set(-0.19, 0.42, 0.78);
  root.add(mistletoe);
  const leafM = mat(theme.cartoon ? 0x6cc04a : 0x5f7d3a, 0.8);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    const leaf = put(mistletoe, LUMP, leafM, Math.cos(a) * 0.03, 0.03 + (i % 2) * 0.02, Math.sin(a) * 0.03, 0.012, 0.035, 0.008);
    leaf.rotation.set(Math.sin(a) * 0.6, a, -Math.cos(a) * 0.6);
  }
  for (const [x, z] of [[0.008, 0.006], [-0.01, 0.0], [0.0, -0.01]]) put(mistletoe, BALL, mat(0xf5f2e4, 0.3), x, 0.04, z, 0.009, 0.009, 0.009);
  rod(mistletoe, mat(0x6b5a2e, 1), v(0, -0.06, 0), v(0, 0.03, 0), 0.005, CYL6);
  box(mistletoe, mat(0xb3121b, 0.6), 0, -0.01, 0, 0.03, 0.02, 0.012);

  // ---- lantern hanging off the right horn (it swings)
  const hornSample = (k: number) => runnerPoints[k].clone().sub(HORN_PIVOT);
  const hangAt = hornSample(HORN_SPLIT + Math.round((SAMPLES - HORN_SPLIT) * 0.55));
  const rightHorn = hornGroups.get(1)!;
  const leftHorn = hornGroups.get(-1)!;
  const arm0 = v(0.03, hangAt.y - 0.01, hangAt.z);
  const arm1 = v(0.095, hangAt.y + 0.01, hangAt.z);
  rod(rightHorn, ironM, arm0, arm1, 0.006, CYL6);
  const lantern = new Group();
  lantern.name = 'Lampáš';
  lantern.position.copy(arm1);
  rightHorn.add(lantern);
  const glassM = new MeshStandardMaterial({ color: 0xffd08a, emissive: 0xffa640, emissiveIntensity: 1.5, roughness: 0.3, transparent: true, opacity: 0.92 });
  const tinM = mat(theme.cartoon ? 0x2f6b3a : 0x2b2b2b, 0.5, 0.6);
  const bail = put(lantern, RING, tinM, 0, -0.02, 0, 0.022, 0.022, 0.022);
  bail.rotation.y = Math.PI / 2;
  put(lantern, CONE, tinM, 0, -0.065, 0, 0.042, 0.04, 0.042);
  put(lantern, CYL, tinM, 0, -0.09, 0, 0.042, 0.01, 0.042);
  put(lantern, CYL, glassM, 0, -0.14, 0, 0.032, 0.09, 0.032);
  put(lantern, BALL, mat(0xfff2c0, 0.3, 0, 0xffe08a), 0, -0.145, 0, 0.009, 0.018, 0.009);
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    box(lantern, tinM, Math.cos(a) * 0.036, -0.14, Math.sin(a) * 0.036, 0.006, 0.1, 0.006);
  }
  put(lantern, CYL, tinM, 0, -0.195, 0, 0.04, 0.016, 0.04);

  // ---- straw star with a red ribbon hanging from the left horn
  const starAt = hornSample(HORN_SPLIT + Math.round((SAMPLES - HORN_SPLIT) * 0.45));
  const star = new Group();
  star.position.set(-0.045, starAt.y - 0.1, starAt.z);
  leftHorn.add(star);
  const strawM = mat(pal.straw, 0.7);
  for (let i = 0; i < 4; i++) {
    const s = box(star, strawM, 0, 0, 0, 0.004, 0.11, 0.008);
    s.rotation.x = (i * Math.PI) / 4;
  }
  put(star, BALL, mat(0xc0141c, 0.5), 0, 0, 0, 0.008, 0.012, 0.012);
  rod(leftHorn, mat(0xc0141c, 0.6), v(-0.045, starAt.y + 0.06 - 0.1, starAt.z), v(-0.03, starAt.y - 0.01, starAt.z), 0.003, CYL6);

  // ---- back: a rail, a sack of potatoes and a milk churn strapped on as ballast
  for (const side of [-1, 1]) box(root, beamM, side * RUNNER_X, 0.44, -0.89, 0.05, 0.2, 0.05);
  box(root, beamM, 0, 0.52, -0.89, 0.62, 0.055, 0.045);
  box(root, darkM, -0.1, 0.548, -0.89, 0.07, 0.004, 0.047).rotation.z = 0.4; // axe mark on the top rail

  const ballast = new Group();
  ballast.name = 'Záťaž';
  ballast.position.set(0, 0.35, -0.68);
  root.add(ballast);
  const sackM = mat(pal.burlap, 1);
  const sack = new Group();
  sack.position.set(-0.13, 0, 0);
  ballast.add(sack);
  put(sack, BALL, sackM, 0, 0.13, 0, 0.15, 0.14, 0.13);
  put(sack, LUMP, sackM, 0.05, 0.07, 0.06, 0.1, 0.07, 0.08); // potatoes pushing at the cloth
  put(sack, LUMP, sackM, -0.06, 0.08, -0.05, 0.09, 0.08, 0.08);
  put(sack, LUMP, sackM, -0.02, 0.22, 0.03, 0.1, 0.08, 0.09);
  put(sack, CYL, sackM, 0, 0.29, 0, 0.035, 0.06, 0.035);
  put(sack, RING, ropeM, 0, 0.285, 0, 0.04, 0.04, 0.04).rotation.x = Math.PI / 2;
  const tuft = put(sack, LUMP, sackM, 0.01, 0.33, 0, 0.055, 0.03, 0.045);
  tuft.rotation.z = 0.3;
  // a stamped patch "ZEMIAKY" would be too much text; a darker patch reads as a mended hole
  const patch = put(sack, BOX, mat(theme.cartoon ? 0x9c6b3a : 0x7a6040, 1), 0.06, 0.15, 0.115, 0.06, 0.05, 0.01);
  patch.rotation.set(-0.3, 0.4, 0.1);
  // a couple of loose potatoes
  const potatoM = mat(theme.cartoon ? 0xc99a5a : 0x9a7448, 0.95);
  put(ballast, LUMP, potatoM, -0.24, 0.025, 0.12, 0.035, 0.026, 0.028);
  put(ballast, LUMP, potatoM, -0.02, 0.022, 0.16, 0.03, 0.022, 0.026).rotation.y = 0.8;

  const churnM = mat(pal.churn, 0.4, 0.25);
  const churn = new Group();
  churn.position.set(0.14, 0, -0.02);
  ballast.add(churn);
  put(churn, CYL, churnM, 0, 0.14, 0, 0.1, 0.28, 0.1);
  put(churn, RING, churnM, 0, 0.012, 0, 0.1, 0.1, 0.1).rotation.x = Math.PI / 2;
  put(churn, RING, churnM, 0, 0.2, 0, 0.1, 0.1, 0.1).rotation.x = Math.PI / 2;
  put(churn, SHOULDER, churnM, 0, 0.32, 0, 0.1, 0.08, 0.1);
  put(churn, CYL, churnM, 0, 0.39, 0, 0.056, 0.07, 0.056);
  const lid = new Group();
  lid.position.set(0, 0.43, 0);
  churn.add(lid);
  put(lid, CYL, churnM, 0, 0, 0, 0.068, 0.025, 0.068);
  put(lid, BALL, churnM, 0, 0.02, 0, 0.022, 0.015, 0.022);
  for (const side of [-1, 1]) {
    const handle = put(churn, RING, churnM, side * 0.1, 0.33, 0, 0.035, 0.035, 0.035);
    handle.rotation.y = Math.PI / 2;
  }
  // the rope strap holding both to the back rail
  rod(ballast, ropeM, v(-RUNNER_X, 0.0, 0.0), v(-0.2, 0.2, 0.08), 0.008, CYL6);
  rod(ballast, ropeM, v(-0.2, 0.2, 0.08), v(0.02, 0.23, 0.11), 0.008, CYL6);
  rod(ballast, ropeM, v(0.02, 0.23, 0.11), v(0.14, 0.2, 0.08), 0.008, CYL6);
  rod(ballast, ropeM, v(0.14, 0.2, 0.08), v(0.25, 0.18, 0.02), 0.008, CYL6);
  rod(ballast, ropeM, v(0.25, 0.18, 0.02), v(RUNNER_X, 0.0, 0.0), 0.008, CYL6);

  // ---- winter: snow on the bed, the sack, the churn lid, the crate and the cross bars
  if (winter) {
    // drifts piled against the ballast and the crate, a dusting along the rails; soft mounds, not sheets
    for (const [x, z, w, h, d, r] of [
      [-0.15, -0.5, 0.13, 0.035, 0.07, 0.2],
      [0.12, -0.5, 0.1, 0.028, 0.06, -0.3],
      [0.0, -0.46, 0.07, 0.02, 0.05, 0],
      [-0.14, 0.42, 0.14, 0.03, 0.06, -0.1],
      [0.13, 0.4, 0.1, 0.025, 0.07, 0.3],
      [-0.25, -0.15, 0.035, 0.014, 0.2, 0],
      [0.25, 0.1, 0.035, 0.012, 0.16, 0],
      [0.02, 0.05, 0.05, 0.01, 0.05, 0.5],
    ]) put(root, SNOW, snowM, x, 0.348, z, w, h, d).rotation.y = r;
    put(sack, SNOW, snowM, -0.01, 0.235, 0.01, 0.1, 0.04, 0.09);
    put(sack, SNOW, snowM, -0.08, 0.17, 0.04, 0.05, 0.025, 0.05).rotation.z = 0.7;
    put(lid, SNOW, snowM, 0, 0.012, 0, 0.068, 0.03, 0.068);
    put(churn, SNOW, snowM, 0.05, 0.35, 0.02, 0.05, 0.02, 0.05).rotation.z = -0.5;
    put(crate, SNOW, snowM, 0.0, 0.29, 0, 0.21, 0.03, 0.1);
    put(root, SNOW, snowM, 0, 0.495, front.z - 0.03, 0.3, 0.02, 0.034);
    put(root, SNOW, snowM, 0, 0.547, -0.89, 0.3, 0.018, 0.024);
    for (const side of [-1, 1]) {
      put(root, SNOW, snowM, side * RUNNER_X, 0.325, -0.4, 0.034, 0.016, 0.3);
      const tipSnow = runnerPoints[HORN_SPLIT + 3].clone().sub(HORN_PIVOT);
      put(hornGroups.get(side)!, SNOW, snowM, 0, tipSnow.y + 0.03, tipSnow.z, 0.03, 0.02, 0.05);
      for (const z of postZ) put(root, SNOW, snowM, side * 0.31, 0.278, z, 0.035, 0.014, 0.036);
    }
  }

  const seat = v(0, 0.36, -0.12);
  const tip = runnerPoints[SAMPLES];
  const grip = v(0, tip.y - 0.01, tip.z + 0.02);
  let lastT = 0;
  let swing = 0;
  let swingVel = 0;
  return {
    root,
    seat,
    grip,
    gripSpread: RUNNER_X * 2,
    hitch,
    steering: [
      { node: leftHorn, factor: 0.16 },
      { node: rightHorn, factor: 0.16 },
    ],
    animate(t, speed, special) {
      const dt = Math.min(0.05, Math.max(0, t - lastT));
      lastT = t;
      // lantern: a damped pendulum, pushed back by speed, sideways by the horns turning, jiggled by bumps
      const target = Math.min(Math.abs(speed), 14) * 0.022;
      swingVel += ((target - swing) * 30 - swingVel * 2.2) * dt;
      swing += swingVel * dt;
      const bump = Math.sin(t * 9.1) * Math.sin(t * 3.7) * Math.min(Math.abs(speed), 10) * 0.006;
      lantern.rotation.x = swing + bump + Math.sin(t * 2.6) * 0.03;
      lantern.rotation.z = -rightHorn.rotation.y * 2.5 + Math.sin(t * 1.9 + 1) * 0.04;
      glassM.emissiveIntensity = 1.4 + 0.25 * Math.sin(t * 17) * Math.sin(t * 6.3);
      // Dedkov rev: the ballast hops, the churn lid rattles, the star spins
      const hop = Math.abs(Math.sin(t * 13)) * special;
      ballast.position.y = 0.35 + hop * 0.05;
      ballast.rotation.z = Math.sin(t * 21) * 0.03 * special;
      lid.position.y = 0.43 + Math.abs(Math.sin(t * 19)) * 0.04 * special;
      lid.rotation.x = Math.sin(t * 23) * 0.25 * special;
      star.rotation.z = Math.sin(t * 1.3) * 0.2 + special * t * 6;
    },
  };
}

export const design: SledDesign = {
  id: 'rohacky',
  name: 'Pancierové rohačky',
  tagline: 'Dedo na nich voľakedy zviezol z hory celý les. Dnes zvezú aj teba — a s tebou všetko, čo stojí v ceste.',
  stats: { speed: 3, acceleration: 2, steering: 3, weight: 5 },
  special: {
    name: 'Dedkov rev',
    description: 'Dedo sa nadýchne a zarve „Uhnite!“ — všetko pred tebou (sánky, husi, deti) sa na 3 sekundy rozpŕchne nabok.',
  },
  length: 2.18,
  width: 0.7,
  build,
};
