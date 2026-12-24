// „Kravský Expres“ – a wooden feeding trough that "fell off" the JRD farm cooperative's truck, painted white with
// black cow spots and turned into a sled: two old boards for runners, a pair of real cow horns bolted to a swivel
// hub at the front as the handlebar, a big brass cow bell under them, a pink udder squeeze-bulb on a brass klaxon,
// a cow face painted on the front board (with an iron nose ring – the dog team's hitch), floppy ears, a hay
// backrest, a milk can strapped to the side and a rope tail with a tassel. Heavy, honest and loud.
// Forward is +z, up +y, origin on the snow under the middle (see types.ts).
import {
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  CatmullRomCurve3,
  ConeGeometry,
  CylinderGeometry,
  DoubleSide,
  ExtrudeGeometry,
  Group,
  LatheGeometry,
  Material,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Shape,
  SphereGeometry,
  Sprite,
  SpriteMaterial,
  SRGBColorSpace,
  TorusGeometry,
  TubeGeometry,
  Vector2,
  Vector3,
} from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { SledDesign, SledRig, SledTheme } from './types';

type V2 = [number, number];

// ---------------------------------------------------------------- dimensions of the trough
const Y0 = 0.115; // underside of the trough bottom
const H = 0.3; // trough height
const BOT = 0.21; // outer half-width at the bottom
const TOP = 0.31; // outer half-width at the rim
const LEN = 1.24; // wall length (the end boards sit outside it)
const T = 0.025; // board thickness
const SLANT = Math.atan2(TOP - BOT, H);
const WALL_L = Math.hypot(TOP - BOT, H);

// ---------------------------------------------------------------- shared geometry (built once, lazily)

function smooth(geo: BufferGeometry) {
  geo.deleteAttribute('normal');
  geo.deleteAttribute('uv');
  const welded = mergeVertices(geo, 1e-4);
  welded.computeVertexNormals();
  return welded;
}

/** A side-profile shape (z → shape x, y → shape y) extruded across x, centred on x = 0. */
function profileSlab(outline: V2[], thickness: number, bevel: number, curveSegments = 6) {
  const shape = new Shape();
  shape.moveTo(outline[0][0], outline[0][1]);
  shape.splineThru(outline.slice(1).map(([a, b]) => new Vector2(a, b)));
  shape.closePath();
  const geo = new ExtrudeGeometry(shape, {
    depth: thickness,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel * 0.9,
    bevelSegments: 1,
    curveSegments,
  });
  geo.translate(0, 0, -thickness / 2);
  geo.rotateY(-Math.PI / 2);
  return smooth(geo);
}

/** The trapezoid end board in the xy plane (bottom on y = 0), `depth` thick along z, UVs spanning its bounding box. */
function endBoard(depth: number) {
  const s = new Shape([new Vector2(-BOT, 0), new Vector2(BOT, 0), new Vector2(TOP, H), new Vector2(-TOP, H)]);
  const geo = new ExtrudeGeometry(s, { depth, bevelEnabled: false });
  geo.translate(0, 0, -depth / 2);
  const p = geo.getAttribute('position');
  const uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    uv[i * 2] = (p.getX(i) + TOP) / (2 * TOP);
    uv[i * 2 + 1] = p.getY(i) / H;
  }
  geo.setAttribute('uv', new BufferAttribute(uv, 2));
  return geo;
}

/** A tapered, ivory-to-dark cow horn along a curve (vertex colours). */
function hornGeometry() {
  const curve = new CatmullRomCurve3(
    [[0.04, 0.0, 0.0], [0.12, 0.018, -0.035], [0.2, 0.05, -0.11], [0.255, 0.1, -0.145], [0.295, 0.18, -0.115], [0.305, 0.25, -0.04], [0.285, 0.29, 0.02]].map(
      ([x, y, z]) => new Vector3(x, y, z),
    ),
  );
  const seg = 26, rad = 8;
  const geo = new TubeGeometry(curve, seg, 1, rad, false);
  const p = geo.getAttribute('position');
  const colors = new Float32Array(p.count * 3);
  const c = new Vector3(), v = new Vector3();
  for (let i = 0; i <= seg; i++) {
    const u = i / seg;
    curve.getPointAt(u, c);
    const r = 0.034 * (1 - u) ** 0.8 + 0.004;
    const dark = Math.min(1, Math.max(0, (u - 0.6) / 0.4)) ** 1.3;
    for (let j = 0; j <= rad; j++) {
      const k = i * (rad + 1) + j;
      v.fromBufferAttribute(p, k).sub(c).multiplyScalar(r).add(c);
      p.setXYZ(k, v.x, v.y, v.z);
      colors[k * 3] = 0.95 - dark * 0.7;
      colors[k * 3 + 1] = 0.9 - dark * 0.68;
      colors[k * 3 + 2] = 0.76 - dark * 0.56;
    }
  }
  geo.setAttribute('color', new BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  return { geo, curve };
}

let shared: ReturnType<typeof makeShared> | undefined;
function makeShared() {
  const box = new BoxGeometry();
  const wall = new BoxGeometry(T, WALL_L, LEN);
  const end = endBoard(0.03);
  // Runner board standing on edge, sweeping up into a blunt curl at the front.
  const runner = profileSlab(
    [[-0.72, 0.035], [-0.69, 0.0], [0.45, 0.0], [0.62, 0.025], [0.73, 0.09], [0.79, 0.18], [0.78, 0.255], [0.72, 0.27], [0.69, 0.2], [0.62, 0.12], [0.5, 0.098], [-0.7, 0.098]],
    0.032,
    0.006,
  );
  const horn = hornGeometry();
  const cylinder = new CylinderGeometry(1, 1, 1, 10);
  const strand = new CylinderGeometry(1, 1, 1, 4, 1, true);
  const sphere = new SphereGeometry(1, 12, 8);
  const lowSphere = new SphereGeometry(1, 8, 6);
  const cone = new ConeGeometry(1, 1, 8);
  const torus = new TorusGeometry(1, 0.12, 6, 18);
  const ring = new TorusGeometry(1, 0.035, 3, 28);
  // Brass cow bell (outside and inside of the lathe), the mouth at y = 0.
  const bell = new LatheGeometry(
    [[0.0, 0.14], [0.03, 0.14], [0.04, 0.128], [0.044, 0.1], [0.048, 0.06], [0.057, 0.025], [0.068, 0.006], [0.071, 0.0], [0.064, 0.0], [0.052, 0.025], [0.04, 0.07], [0.034, 0.12], [0.0, 0.13]].map(
      ([r, y]) => new Vector2(r, y),
    ),
    16,
  );
  // Klaxon trumpet along +z, flaring forward.
  const trumpet = new LatheGeometry(
    [[0.0, 0.0], [0.011, 0.0], [0.011, 0.07], [0.017, 0.1], [0.03, 0.125], [0.046, 0.135], [0.048, 0.138], [0.04, 0.135], [0.0, 0.125]].map(([r, y]) => new Vector2(r, y)),
    12,
  ).rotateX(Math.PI / 2);
  // Aluminium milk can.
  const can = new LatheGeometry(
    [[0.0, 0.0], [0.058, 0.0], [0.064, 0.008], [0.064, 0.145], [0.058, 0.16], [0.034, 0.19], [0.03, 0.205], [0.036, 0.21], [0.037, 0.228], [0.02, 0.236], [0.0, 0.238]].map(
      ([r, y]) => new Vector2(r, y),
    ),
    14,
  );
  return { box, wall, end, runner, horn, cylinder, strand, sphere, lowSphere, cone, torus, ring, bell, trumpet, can };
}

// ---------------------------------------------------------------- canvas textures

/** Deterministic pseudo-random numbers so every trough is painted the same. */
function rng(seed: number) {
  return () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
}

function canvas(w: number, h: number) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')!] as const;
}

function finish(c: HTMLCanvasElement) {
  const tex = new CanvasTexture(c);
  tex.colorSpace = SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/** Hand-painted white with board seams and chipped paint showing the wood. */
function paintBase(g: CanvasRenderingContext2D, w: number, h: number, boards: number, seed: number) {
  const r = rng(seed);
  g.fillStyle = '#f3efe4';
  g.fillRect(0, 0, w, h);
  // brush streaks
  g.globalAlpha = 0.08;
  for (let i = 0; i < 60; i++) {
    g.fillStyle = r() < 0.5 ? '#d9d2c0' : '#ffffff';
    g.fillRect(r() * w, r() * h, 60 + r() * 200, 2 + r() * 3);
  }
  g.globalAlpha = 1;
  // board seams
  g.strokeStyle = 'rgba(90,70,50,0.55)';
  g.lineWidth = 3;
  for (let b = 1; b < boards; b++) {
    const y = (b / boards) * h + Math.sin(b * 7) * 2;
    g.beginPath();
    g.moveTo(0, y);
    g.lineTo(w, y + 2);
    g.stroke();
  }
}

/** Irregular black cow spots built from overlapping blobs. */
function spot(g: CanvasRenderingContext2D, x: number, y: number, s: number, seed: number) {
  const r = rng(seed);
  g.fillStyle = '#17150f';
  for (let i = 0; i < 9; i++) {
    const a = r() * Math.PI * 2, d = r() * s * 0.55;
    g.beginPath();
    g.ellipse(x + Math.cos(a) * d * 1.3, y + Math.sin(a) * d * 0.8, s * (0.35 + r() * 0.3), s * (0.25 + r() * 0.25), r() * 3, 0, Math.PI * 2);
    g.fill();
  }
}

/** Paint chips showing grey-brown wood, plus nail heads. */
function chips(g: CanvasRenderingContext2D, w: number, h: number, n: number, seed: number) {
  const r = rng(seed);
  for (let i = 0; i < n; i++) {
    const x = r() * w, y = r() * h;
    g.fillStyle = r() < 0.5 ? '#8a6a48' : '#a5865f';
    g.globalAlpha = 0.6 + r() * 0.4;
    g.beginPath();
    g.ellipse(x, y, 3 + r() * 10, 1.5 + r() * 4, r() * 0.4, 0, Math.PI * 2);
    g.fill();
  }
  g.globalAlpha = 1;
}

function sideTexture() {
  const [c, g] = canvas(1024, 256);
  paintBase(g, 1024, 256, 3, 11);
  for (const [x, y, s, k] of [[70, 70, 70, 1], [210, 190, 55, 2], [905, 80, 80, 3], [990, 210, 45, 4], [770, 205, 40, 5], [150, 20, 30, 6], [600, 30, 26, 7]])
    spot(g, x, y, s, k);
  chips(g, 1024, 256, 40, 5);
  // „Kravský Expres“ in hand-painted red, then the faded JRD stencil underneath.
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = 'italic 900 64px "DejaVu Serif", Georgia, serif';
  g.lineJoin = 'round';
  g.lineWidth = 10;
  g.strokeStyle = '#f3efe4';
  g.strokeText('Kravský Expres', 500, 100);
  g.fillStyle = '#c0182a';
  g.fillText('Kravský Expres', 500, 100);
  g.font = 'bold 34px "DejaVu Sans Mono", monospace';
  g.fillStyle = 'rgba(40,52,40,0.85)';
  g.fillText('J R D   D O L N É   O T R O K O V C E', 500, 168);
  g.font = 'bold 22px "DejaVu Sans Mono", monospace';
  g.fillText('KORYTO č. 7  ·  inv. č. 1974/0815', 500, 204);
  // stencil bridges: knock little gaps through the letters
  g.fillStyle = '#f3efe4';
  for (let x = 250; x < 760; x += 23) g.fillRect(x, 164, 3, 8);
  chips(g, 1024, 256, 14, 9);
  return finish(c);
}

function faceTexture() {
  const [c, g] = canvas(512, 256);
  paintBase(g, 512, 256, 3, 21);
  spot(g, 120, 50, 70, 31); // patch over the left eye
  spot(g, 440, 20, 30, 32);
  // eyes
  for (const [x, flip] of [[150, -1], [362, 1]]) {
    g.fillStyle = '#ffffff';
    g.strokeStyle = '#111';
    g.lineWidth = 6;
    g.beginPath();
    g.ellipse(x, 100, 42, 48, 0, 0, Math.PI * 2);
    g.fill();
    g.stroke();
    g.fillStyle = '#3a2410';
    g.beginPath();
    g.arc(x + flip * 8, 108, 22, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#000';
    g.beginPath();
    g.arc(x + flip * 9, 110, 12, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#fff';
    g.beginPath();
    g.arc(x + flip * 3, 101, 6, 0, Math.PI * 2);
    g.fill();
    // lashes
    g.lineWidth = 5;
    g.lineCap = 'round';
    for (let k = -2; k <= 2; k++) {
      const a = -Math.PI / 2 + k * 0.38;
      g.beginPath();
      g.moveTo(x + Math.cos(a) * 46, 100 + Math.sin(a) * 52);
      g.lineTo(x + Math.cos(a) * 62, 100 + Math.sin(a) * 70);
      g.stroke();
    }
  }
  // pink muzzle with nostrils and a grin
  g.fillStyle = '#f4a7b9';
  g.strokeStyle = '#b05a70';
  g.lineWidth = 5;
  g.beginPath();
  g.ellipse(256, 212, 118, 48, 0, 0, Math.PI * 2);
  g.fill();
  g.stroke();
  g.fillStyle = '#6b2a3a';
  for (const x of [212, 300]) {
    g.beginPath();
    g.ellipse(x, 206, 16, 22, x < 256 ? 0.3 : -0.3, 0, Math.PI * 2);
    g.fill();
  }
  g.strokeStyle = '#6b2a3a';
  g.lineWidth = 5;
  g.beginPath();
  g.arc(256, 222, 40, 0.25 * Math.PI, 0.75 * Math.PI);
  g.stroke();
  // blush
  g.fillStyle = 'rgba(240,120,150,0.45)';
  for (const x of [80, 432]) {
    g.beginPath();
    g.ellipse(x, 170, 30, 16, 0, 0, Math.PI * 2);
    g.fill();
  }
  chips(g, 512, 256, 16, 23);
  return finish(c);
}

function backTexture() {
  const [c, g] = canvas(512, 256);
  paintBase(g, 512, 256, 3, 41);
  spot(g, 420, 70, 70, 42);
  spot(g, 90, 200, 45, 43);
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = 'bold 70px "DejaVu Sans Mono", monospace';
  g.fillStyle = 'rgba(40,52,40,0.85)';
  g.fillText('JRD', 230, 120);
  g.font = 'bold 24px "DejaVu Sans", sans-serif';
  g.fillStyle = '#c0182a';
  g.fillText('POZOR, KOPE!', 256, 196);
  g.fillStyle = '#f3efe4';
  for (let x = 170; x < 300; x += 30) g.fillRect(x, 112, 4, 14);
  chips(g, 512, 256, 18, 44);
  return finish(c);
}

function mooTexture() {
  const [c, g] = canvas(256, 128);
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = 'italic 900 70px "DejaVu Sans", Arial, sans-serif';
  g.lineJoin = 'round';
  g.lineWidth = 12;
  g.strokeStyle = '#3a1020';
  g.strokeText('MÚÚÚ!', 128, 66);
  g.fillStyle = '#ffd6e2';
  g.fillText('MÚÚÚ!', 128, 66);
  return finish(c);
}

// ---------------------------------------------------------------- materials (one set per theme)

const materialSets = new Map<string, ReturnType<typeof makeMaterials>>();
function makeMaterials(toon: boolean) {
  const std = (color: number, roughness: number, extra: Partial<ConstructorParameters<typeof MeshStandardMaterial>[0]> = {}) =>
    new MeshStandardMaterial({ color, roughness, metalness: 0, ...extra });
  const paint = toon ? 0xffffff : 0xf0ece4;
  return {
    side: std(paint, 0.8, { map: sideTexture() }),
    face: std(paint, 0.8, { map: faceTexture() }),
    back: std(paint, 0.8, { map: backTexture() }),
    wood: std(toon ? 0xc99258 : 0x8d6a47, 0.9),
    oldWood: std(toon ? 0xa77a4a : 0x6f5a45, 0.95),
    iron: std(toon ? 0x6a7590 : 0x3b3a3a, 0.55, { metalness: 0.6 }),
    rust: std(toon ? 0xc8663a : 0x7a4a2c, 0.8, { metalness: 0.3 }),
    horn: std(0xffffff, 0.45, { vertexColors: true }),
    fur: std(toon ? 0xffffff : 0xf2eee6, 1.0),
    furSpot: std(toon ? 0x2a2a3a : 0x1a1712, 1.0),
    curl: std(toon ? 0xb06a2a : 0x7a4b25, 1.0),
    leather: std(toon ? 0x8a4a22 : 0x4e2e18, 0.7),
    brass: std(toon ? 0xffcf4a : 0xe0b048, 0.32, { metalness: 0.35 }),
    pink: std(toon ? 0xff8fb6 : 0xee98ae, 0.45),
    alu: std(toon ? 0xe4eefa : 0xc8ccd2, 0.35, { metalness: 0.3 }),
    hay: std(toon ? 0xffd84a : 0xd9b55a, 0.95, { side: DoubleSide }),
    hayDark: std(toon ? 0xe8b830 : 0xb08d3f, 0.95, { side: DoubleSide }),
    rope: std(toon ? 0xe0b070 : 0xa8865a, 0.95),
    tassel: std(toon ? 0x2b2b3a : 0x1c1a17, 1.0),
    snow: std(0xf6f9ff, 0.9),
    moo: mooTexture(),
  };
}

// ---------------------------------------------------------------- build

function build(theme: SledTheme = {}): SledRig {
  const geo = (shared ??= makeShared());
  const key = theme.cartoon ? 'cartoon' : 'normal';
  let m = materialSets.get(key);
  if (!m) materialSets.set(key, (m = makeMaterials(!!theme.cartoon)));
  const r = rng(7);

  const root = new Group();
  root.name = 'Kravský Expres';
  const add = (parent: Group, g: BufferGeometry, mat: Material | Material[], x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1) => {
    const mesh = new Mesh(g, mat);
    mesh.position.set(x, y, z);
    mesh.scale.set(sx, sy, sz);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  };
  const up = new Vector3(0, 1, 0);
  const rod = (parent: Group, mat: Material, a: Vector3, b: Vector3, rad: number, g: BufferGeometry = geo.cylinder) => {
    const mesh = add(parent, g, mat, (a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2, rad, a.distanceTo(b), rad);
    mesh.quaternion.setFromUnitVectors(up, b.clone().sub(a).normalize());
    return mesh;
  };

  // ---- runners and the cleats that carry the trough
  for (const s of [-1, 1]) {
    add(root, geo.runner, m.oldWood, s * 0.165, 0, 0);
    // rusty iron strap nailed on the curl
    add(root, geo.box, m.rust, s * 0.165, 0.14, 0.725, 0.036, 0.012, 0.05).rotation.x = -0.9;
  }
  for (const z of [-0.5, -0.05, 0.42]) {
    add(root, geo.box, m.oldWood, 0, Y0 - 0.009, z, 0.46, 0.018, 0.07);
    for (const s of [-1, 1]) add(root, geo.cylinder, m.iron, s * 0.165, Y0 - 0.0, z, 0.007, 0.004, 0.007);
  }

  // ---- the trough
  add(root, geo.box, m.oldWood, 0, Y0 + T / 2, 0, 2 * BOT - 0.02, T, LEN);
  const nIn = new Vector2(-Math.cos(SLANT), Math.sin(SLANT)); // inward normal of the right wall (x, y)
  for (const s of [-1, 1]) {
    const outer = s > 0 ? [m.side, m.wood] : [m.wood, m.side];
    const mats = [outer[0], outer[1], m.wood, m.wood, m.wood, m.wood];
    const cx = (BOT + TOP) / 2 + nIn.x * T / 2, cy = Y0 + H / 2 + nIn.y * T / 2;
    const w = add(root, geo.wall, mats, s * cx, cy, 0);
    w.rotation.z = -s * SLANT;
    // worn wooden rim cap along the top edge
    const rx = TOP + nIn.x * T / 2 + Math.sin(SLANT) * 0.008, ry = Y0 + H + nIn.y * T / 2 + Math.cos(SLANT) * 0.008;
    const rim = add(root, geo.box, m.wood, s * rx, ry, 0, 0.042, 0.018, LEN + 0.08);
    rim.rotation.z = -s * SLANT;
    // iron corner brackets
    for (const z of [-1, 1]) {
      const b = add(root, geo.box, m.iron, s * (TOP - 0.012), Y0 + H - 0.05, z * (LEN / 2 + 0.005), 0.006, 0.08, 0.05);
      b.rotation.z = -s * SLANT;
      const b2 = add(root, geo.box, m.iron, s * (BOT + 0.012), Y0 + 0.05, z * (LEN / 2 + 0.005), 0.006, 0.07, 0.05);
      b2.rotation.z = -s * SLANT;
    }
  }
  const endMats = (face: Material) => [face, m.wood];
  add(root, geo.end, endMats(m.face), 0, Y0, LEN / 2 + 0.015);
  add(root, geo.end, endMats(m.back), 0, Y0, -LEN / 2 - 0.015).rotation.y = Math.PI;
  // front cross beam on top of the face board, carrying the swivel of the horns
  add(root, geo.box, m.wood, 0, Y0 + H + 0.02, LEN / 2 + 0.01, 2 * TOP + 0.06, 0.04, 0.07);
  add(root, geo.cylinder, m.iron, 0, Y0 + H + 0.055, LEN / 2 + 0.01, 0.045, 0.03, 0.045);

  // ---- ears: floppy flaps at the top corners of the face board, pink inside
  const ears: Group[] = [];
  for (const s of [-1, 1]) {
    const ear = new Group();
    ear.position.set(s * (TOP + 0.01), Y0 + H - 0.04, LEN / 2 + 0.03);
    ear.rotation.set(0, s * -0.35, s * -0.55);
    root.add(ear);
    add(ear, geo.sphere, m.fur, s * 0.07, 0, 0, 0.08, 0.034, 0.013);
    add(ear, geo.sphere, m.pink, s * 0.072, 0, 0.007, 0.062, 0.022, 0.008);
    add(ear, geo.lowSphere, m.furSpot, s * 0.12, 0.005, -0.004, 0.03, 0.022, 0.011);
    ears.push(ear);
  }

  // ---- nose ring through the painted muzzle: the hitch
  const hitch = new Vector3(0, Y0 + 0.035, LEN / 2 + 0.05);
  const noseRing = add(root, geo.torus, m.brass, hitch.x, hitch.y + 0.012, hitch.z - 0.012, 0.032, 0.032, 0.05);
  noseRing.rotation.y = Math.PI / 2;

  // ---- the horn handlebar (turns about the swivel)
  const bars = new Group();
  bars.position.set(0, Y0 + H + 0.08, LEN / 2 + 0.0);
  root.add(bars);
  const hornSet = new Group(); // vibrates during the special
  bars.add(hornSet);
  // furry forehead hub with a spot and a brown curl
  add(hornSet, geo.sphere, m.fur, 0, 0.0, 0.0, 0.085, 0.055, 0.07);
  add(hornSet, geo.lowSphere, m.furSpot, -0.04, 0.02, 0.03, 0.04, 0.03, 0.035);
  for (const [x, y, z, s] of [[0, 0.05, 0.01, 0.025], [0.022, 0.045, 0.0, 0.02], [-0.02, 0.046, 0.005, 0.02], [0.005, 0.042, 0.03, 0.018]])
    add(hornSet, geo.lowSphere, m.curl, x, y, z, s, s * 0.9, s);
  for (const s of [-1, 1]) {
    const h = add(hornSet, geo.horn.geo, m.horn, 0, 0, 0, s, 1, 1);
    // leather grip wraps where the hands go
    const a = geo.horn.curve.getPointAt(0.3), b = geo.horn.curve.getPointAt(0.47);
    a.x *= s;
    b.x *= s;
    rod(hornSet, m.leather, a, b, 0.03);
    // iron collar at the horn root
    const c0 = geo.horn.curve.getPointAt(0.05), c1 = geo.horn.curve.getPointAt(0.1);
    c0.x *= s;
    c1.x *= s;
    rod(hornSet, m.iron, c0, c1, 0.036);
    void h;
  }
  // Brass klaxon with a pink udder squeeze bulb, clamped to the right horn root.
  const klaxon = new Group();
  klaxon.position.set(0.17, -0.06, 0.03);
  klaxon.rotation.y = 0.45;
  hornSet.add(klaxon);
  add(klaxon, geo.trumpet, m.brass, 0, 0, 0);
  rod(klaxon, m.iron, new Vector3(0, 0, 0.03), new Vector3(-0.0, 0.035, 0.0), 0.006);
  const udder = new Group();
  udder.position.set(0, 0, -0.035);
  klaxon.add(udder);
  add(udder, geo.sphere, m.pink, 0, 0, 0, 0.042, 0.034, 0.04);
  for (const [x, z] of [[-0.018, -0.016], [0.018, -0.016], [-0.018, 0.016], [0.018, 0.016]]) {
    const teat = add(udder, geo.cylinder, m.pink, x, -0.038, z, 0.0075, 0.03, 0.0075);
    teat.rotation.set(z * 8, 0, -x * 8);
    add(udder, geo.lowSphere, m.pink, x * 1.25, -0.053, z * 1.25, 0.0078, 0.006, 0.0078);
  }

  // The big brass bell on a leather strap, hanging in front of the face.
  const bell = new Group();
  bell.position.set(0, -0.03, 0.1);
  bars.add(bell);
  rod(bell, m.leather, new Vector3(0, 0.03, -0.09), new Vector3(0, 0.0, 0), 0.012, geo.box).scale.x = 0.04;
  rod(bell, m.leather, new Vector3(0, 0, 0), new Vector3(0, -0.035, 0), 0.012, geo.box).scale.x = 0.04;
  add(bell, geo.box, m.iron, 0, -0.012, 0.007, 0.046, 0.012, 0.004); // buckle
  add(bell, geo.bell, m.brass, 0, -0.175, 0);
  add(bell, geo.torus, m.brass, 0, -0.03, 0, 0.012, 0.012, 0.012).rotation.y = Math.PI / 2;
  const clapper = new Group();
  clapper.position.set(0, -0.06, 0);
  bell.add(clapper);
  rod(clapper, m.iron, new Vector3(0, 0, 0), new Vector3(0, -0.11, 0), 0.004);
  add(clapper, geo.lowSphere, m.iron, 0, -0.115, 0, 0.018, 0.018, 0.018);

  // ---- hay backrest heaped in the rear, strands poking out everywhere
  const hay = new Group();
  root.add(hay);
  for (const [x, y, z, sx, sy, sz] of [
    [0, 0.31, -0.5, 0.25, 0.14, 0.13], [-0.13, 0.27, -0.42, 0.12, 0.1, 0.1], [0.14, 0.28, -0.44, 0.12, 0.11, 0.1], [0.02, 0.36, -0.57, 0.2, 0.1, 0.07], [0, 0.22, -0.36, 0.17, 0.07, 0.08],
  ] as number[][])
    add(hay, geo.lowSphere, m.hay, x, y, z, sx, sy, sz);
  for (let i = 0; i < 48; i++) {
    const a = r() * Math.PI * 2;
    const base = new Vector3((r() - 0.5) * 0.44, 0.27 + r() * 0.13, -0.42 - r() * 0.2);
    const dir = new Vector3(Math.cos(a) * 0.8, 0.3 + r() * 0.9, Math.sin(a) * 0.6 - 0.45).normalize();
    const len = 0.1 + r() * 0.16;
    rod(hay, i % 3 ? m.hay : m.hayDark, base, base.clone().addScaledVector(dir, len), 0.0035, geo.strand).castShadow = false;
  }
  // a few loose strands sticking out over the rear board, they flutter
  const flutter: Group[] = [];
  for (let i = 0; i < 6; i++) {
    const f = new Group();
    f.position.set(-0.2 + i * 0.08, Y0 + H + 0.02, -LEN / 2 - 0.02);
    f.rotation.set(-1.1 - r() * 0.6, 0, (r() - 0.5) * 0.8);
    root.add(f);
    rod(f, m.hay, new Vector3(0, 0, 0), new Vector3(0, 0.18 + r() * 0.08, 0), 0.0035, geo.strand).castShadow = false;
    flutter.push(f);
  }
  // hay bits blown off the back at speed
  const bits: Mesh[] = [];
  for (let i = 0; i < 8; i++) {
    const b = add(root, geo.strand, m.hay, 0, 0, 0, 0.003, 0.07, 0.003);
    b.castShadow = false;
    b.visible = false;
    bits.push(b);
  }

  // ---- milk can strapped to the outside of the left wall
  const milk = new Group();
  milk.position.set(-(TOP - 0.06) - 0.09, Y0 + 0.06, -0.3);
  milk.rotation.z = SLANT;
  root.add(milk);
  add(milk, geo.can, m.alu, 0, 0, 0);
  for (const s of [-1, 1]) add(milk, geo.torus, m.alu, 0, 0.17, s * 0.045, 0.018, 0.018, 0.018);
  for (const y of [0.04, 0.12]) add(milk, geo.torus, m.leather, 0, y, 0, 0.068, 0.068, 0.14).rotation.x = Math.PI / 2;
  add(milk, geo.box, m.leather, 0.064, 0.08, 0, 0.012, 0.11, 0.03); // strap up to the rim

  // ---- rope tail with a tassel, in three swinging links
  const tailRoot = new Group();
  tailRoot.position.set(0, Y0 + H - 0.06, -LEN / 2 - 0.035);
  root.add(tailRoot);
  add(tailRoot, geo.cylinder, m.iron, 0, 0, 0.01, 0.012, 0.02, 0.012).rotation.x = Math.PI / 2;
  const tail: Group[] = [];
  let parent = tailRoot;
  for (let k = 0; k < 3; k++) {
    const link = new Group();
    if (k > 0) link.position.y = -0.09;
    parent.add(link);
    rod(link, m.rope, new Vector3(0, 0, 0), new Vector3(0, -0.092, 0), 0.008);
    tail.push(link);
    parent = link;
  }
  add(parent, geo.cylinder, m.rope, 0, -0.095, 0, 0.012, 0.015, 0.012);
  add(parent, geo.cone, m.tassel, 0, -0.14, 0, 0.032, 0.09, 0.032).rotation.x = Math.PI;
  for (const [x, z] of [[0.015, 0], [-0.012, 0.01], [0, -0.015]]) add(parent, geo.lowSphere, m.tassel, x, -0.17, z, 0.014, 0.03, 0.014);

  // ---- winter: snow on the rims, the beam, the hay and the can
  if (theme.winter) {
    for (const s of [-1, 1])
      for (const [z, l] of [[-0.35, 0.22], [0.05, 0.3], [0.42, 0.18]]) {
        const sn = add(root, geo.lowSphere, m.snow, s * (TOP + 0.005), Y0 + H + 0.022, z, 0.028, 0.014, l);
        sn.castShadow = false;
      }
    for (const [x, y, z, sx, sy, sz] of [
      [0.12, Y0 + H + 0.042, LEN / 2 + 0.01, 0.16, 0.016, 0.04], [-0.2, Y0 + H + 0.042, LEN / 2 + 0.01, 0.1, 0.014, 0.035],
      [0, 0.43, -0.52, 0.17, 0.035, 0.08], [-0.1, 0.38, -0.43, 0.08, 0.03, 0.06], [0.12, 0.38, -0.45, 0.07, 0.025, 0.06],
      [0, Y0 + H + 0.01, -LEN / 2 - 0.015, 0.26, 0.014, 0.025], [0.04, 0.16, 0.15, 0.12, 0.02, 0.18],
    ] as number[][])
      add(root, geo.lowSphere, m.snow, x, y, z, sx, sy, sz).castShadow = false;
    add(milk, geo.lowSphere, m.snow, 0, 0.238, 0, 0.034, 0.012, 0.034).castShadow = false;
    add(hornSet, geo.lowSphere, m.snow, 0.01, 0.055, 0.0, 0.05, 0.014, 0.04).castShadow = false;
    for (const ear of ears) add(ear, geo.lowSphere, m.snow, (ear.position.x > 0 ? 1 : -1) * 0.07, 0.03, 0, 0.06, 0.01, 0.012).castShadow = false;
  }

  // ---- special „Múúúúú!“: shockwave rings out of the front and a floating MÚÚÚ (own materials, they fade)
  const fx = new Group();
  fx.position.set(0, Y0 + H + 0.05, LEN / 2 + 0.25);
  fx.visible = false;
  root.add(fx);
  const ringMats: MeshBasicMaterial[] = [];
  const rings: Mesh[] = [];
  for (let k = 0; k < 3; k++) {
    const mat = new MeshBasicMaterial({ color: theme.cartoon ? 0xff7fb0 : 0xffa8c4, transparent: true, depthWrite: false, side: DoubleSide });
    ringMats.push(mat);
    const ring = new Mesh(geo.ring, mat);
    fx.add(ring);
    rings.push(ring);
  }
  const mooMat = new SpriteMaterial({ map: m.moo, transparent: true, depthWrite: false });
  const moo = new Sprite(mooMat);
  moo.scale.set(0.5, 0.25, 1);
  fx.add(moo);

  const animate = (t: number, speed: number, special: number) => {
    const v = Math.min(1, Math.abs(speed) / 14);
    const turn = bars.rotation.y; // set by the game from the steering input
    const sp = Math.max(0, Math.min(1, special));
    const on = sp > 0;
    // Bell: trails back with speed, swings sideways in turns, jiggles on bumps; rings wildly during the special.
    const ringAmp = on ? 0.6 + 0.4 * sp : 0;
    bell.rotation.x = 0.35 * v + Math.sin(t * 5.3) * (0.05 + 0.12 * v) + Math.sin(t * 31) * 0.25 * ringAmp;
    bell.rotation.z = turn * 0.9 + Math.sin(t * 3.7 + 1) * (0.04 + 0.1 * v) + Math.sin(t * 26) * 0.7 * ringAmp;
    clapper.rotation.x = -bell.rotation.x * 0.6 + Math.sin(t * 13) * 0.15 * v + Math.sin(t * 37 + 1) * 0.5 * ringAmp;
    clapper.rotation.z = -bell.rotation.z * 0.6 + Math.sin(t * 41) * 0.5 * ringAmp;
    // Horns buzz, the udder bulb gets squeezed.
    hornSet.position.set(on ? Math.sin(t * 95) * 0.006 * sp : 0, on ? Math.sin(t * 83) * 0.005 * sp : 0, 0);
    hornSet.rotation.z = on ? Math.sin(t * 70) * 0.04 * sp : 0;
    const squeeze = on ? 0.5 + 0.5 * Math.sin(t * 18) : 0;
    udder.scale.set(1 + 0.25 * squeeze, 1 - 0.35 * squeeze, 1 + 0.2 * squeeze);
    // Ears flap, the tail swings and streams back with speed.
    for (const [i, ear] of ears.entries()) {
      const s = i ? 1 : -1;
      ear.rotation.x = -0.5 * v + Math.sin(t * 6 + i) * (0.05 + 0.2 * v) + (on ? Math.sin(t * 30 + i) * 0.4 : 0);
      ear.rotation.z = s * (-0.55 + 0.35 * v) + (on ? s * Math.sin(t * 24) * 0.3 : 0);
    }
    tail.forEach((link, k) => {
      const lag = k * 0.7;
      link.rotation.x = (k === 0 ? 0.25 + 1.0 * v : 0.12 * v) + Math.sin(t * 3 - lag) * (0.12 + 0.12 * v);
      link.rotation.z = Math.sin(t * 2.3 - lag) * (0.35 + 0.15 * v) - turn * 0.6 + (on ? Math.sin(t * 20 - lag) * 0.4 : 0);
    });
    flutter.forEach((f, k) => (f.rotation.y = Math.sin(t * (9 + k) + k) * 0.3 * (0.2 + v)));
    bits.forEach((b, k) => {
      const ph = (t * (0.8 + 0.3 * (k % 3)) + k / bits.length) % 1;
      b.visible = v > 0.25;
      b.position.set(((k * 37) % 9) / 9 * 0.4 - 0.2 + Math.sin(t * 5 + k) * 0.03, 0.42 + ph * 0.25 - ph * ph * 0.4, -0.62 - ph * 0.9);
      b.rotation.set(t * 7 + k, k, t * 5);
    });
    // Shockwave.
    fx.visible = on;
    if (on) {
      rings.forEach((ring, k) => {
        const ph = (t * 1.8 + k / rings.length) % 1;
        const s = 0.1 + ph * 0.75;
        ring.scale.set(s, s, 1 + ph * 3);
        ring.position.z = ph * 0.8;
        ringMats[k].opacity = (1 - ph) * 0.65 * Math.min(1, sp * 3);
      });
      moo.position.set(Math.sin(t * 7) * 0.04, 0.25 + 0.1 * (1 - sp), 0.05);
      const wob = 1 + 0.12 * Math.sin(t * 22);
      moo.scale.set(0.55 * wob, 0.275 * wob, 1);
      mooMat.opacity = Math.min(1, sp * 4);
      mooMat.rotation = Math.sin(t * 9) * 0.12;
    }
  };
  animate(0, 0, 0);
  const gripPt = geo.horn.curve.getPointAt(0.385);

  return {
    root,
    seat: new Vector3(0, Y0 + T + 0.03, -0.1),
    // centre between the leather wraps on the horns
    grip: new Vector3(0, gripPt.y, gripPt.z).add(bars.position),
    gripSpread: 2 * gripPt.x,
    hitch,
    steering: [{ node: bars, factor: 0.55 }],
    animate,
  };
}

export const design: Omit<SledDesign, 'id'> & { id: 'kravsky' } = {
  id: 'kravsky',
  name: 'Kravský Expres',
  tagline: 'Koryto z JRD, rohy od Straky a zvonec, čo počuť až v Hlohovci. Mlieko sa cestou samo zmúti na maslo.',
  stats: { speed: 4, acceleration: 4, steering: 3, weight: 4 },
  special: {
    name: 'Múúúúú!',
    description:
      'Koryto zabučí tak mocne, že z družstva pricvála krava a 3 sekundy ťa tlačí rohami do zadku. Letíš ako blesk a kto sa ti priplete do cesty, toho Straka odfúkne nabok.',
  },
  length: 1.6,
  width: 0.7,
  build,
};
