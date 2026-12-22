// Builds assets/test-home.glb: a detailed, test-only model of our home (pictures/home-1.png, home-2.png).
// Nothing in the game loads it yet. The house is an L: the main block with a short-ridged hip roof faces the
// street (+z) with two shuttered windows, and a narrower wing on the left is set back, with the front door
// under a glass canopy in the notch. Every roof face is laid with stepped, colour-jittered tiles, and walls
// are extruded with real window reveals. The street fence (concrete pillars, dark slats, green mesh gates)
// is its own node so the game can drop it. Units are metres, the origin is at ground level in the middle of
// the facade's width, and the street side faces +z.
import { writeFile } from 'node:fs/promises';
import {
  BoxGeometry,
  BufferGeometry,
  Color,
  CylinderGeometry,
  DoubleSide,
  Euler,
  ExtrudeGeometry,
  Float32BufferAttribute,
  Group,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  Path,
  Quaternion,
  SRGBColorSpace,
  Shape,
  SphereGeometry,
  Vector3,
} from 'three';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

const hash = (x, y = 0) => {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return s - Math.floor(s);
};
const v3 = (x, y, z) => new Vector3(x, y, z);

// ---------------------------------------------------------------- Materials
const mat = (name, color, extra = {}) =>
  new MeshStandardMaterial({ name, color: new Color(color), roughness: 0.85, metalness: 0, ...extra });
const M = {
  stucco: mat('stucco', 0xc9bea9, { roughness: 0.95 }),
  plinth: mat('plinth', 0x8f8b83, { roughness: 0.95 }),
  tiles: new MeshStandardMaterial({ name: 'tiles', vertexColors: true, roughness: 0.72 }),
  ridge: mat('ridge', 0xa5442b, { roughness: 0.7 }),
  soffit: mat('soffit', 0xe4dfd3),
  fascia: mat('fascia', 0x8d8a84),
  gutter: mat('gutter', 0xb3b5b3, { roughness: 0.45, metalness: 0.35 }),
  frame: mat('frame', 0xf5f5f1, { roughness: 0.5 }),
  glass: mat('glass', 0x9db3bf, { roughness: 0.06, metalness: 0.1, transparent: true, opacity: 0.42 }),
  interior: mat('interior', 0x2b3035, { roughness: 1 }),
  blind: mat('blind', 0xe9e8e2, { roughness: 0.8 }),
  shutter: mat('shutter', 0x202022, { roughness: 0.6 }),
  sill: mat('sill', 0xbfc0bb, { roughness: 0.45, metalness: 0.3 }),
  metal: mat('metal', 0x9fa3a6, { roughness: 0.35, metalness: 0.7 }),
  concrete: mat('concrete', 0xc8c5bd, { roughness: 0.95 }),
  step: mat('step', 0x9e9b94, { roughness: 0.95 }),
  slat: mat('slat', 0x3a3d41, { roughness: 0.55, metalness: 0.2 }),
  green: mat('green', 0x2e8a3c, { roughness: 0.55, metalness: 0.2 }),
  chimney: mat('chimney', 0x8a5b3e, { roughness: 0.95 }),
  cap: mat('cap', 0x6e6b66, { roughness: 0.9 }),
  canopy: mat('canopy', 0xdedbd2, { roughness: 0.5, metalness: 0.2 }),
  canopyGlass: mat('canopy-glass', 0xd4e6ee, { roughness: 0.05, transparent: true, opacity: 0.35, side: DoubleSide }),
  lamp: mat('lamp', 0xf4f1e6, { roughness: 0.3, emissive: new Color(0x2a261c) }),
  dark: mat('dark', 0x34363a, { roughness: 0.7 }),
};

// ---------------------------------------------------------------- Geometry collector
// Every piece is baked into world space and merged per (part, material), so the GLB has a handful of meshes.
const parts = new Map();
function add(part, material, geometry, matrix) {
  let g = geometry.index ? geometry.toNonIndexed() : geometry;
  if (matrix) g.applyMatrix4(matrix);
  for (const name of Object.keys(g.attributes)) if (!['position', 'normal', 'color'].includes(name)) g.deleteAttribute(name);
  if (!g.attributes.normal) g.computeVertexNormals();
  if (!parts.has(part)) parts.set(part, new Map());
  const byMaterial = parts.get(part);
  if (!byMaterial.has(material)) byMaterial.set(material, []);
  byMaterial.get(material).push(g);
}

// A local frame: origin plus a yaw, so windows and doors can be built facing +z and placed on any wall.
const frameAt = (x, y, z, yaw = 0) => new Matrix4().compose(v3(x, y, z), new Quaternion().setFromEuler(new Euler(0, yaw, 0)), v3(1, 1, 1));
const WORLD = new Matrix4();
const local = (frame, x, y, z, rx = 0, ry = 0, rz = 0) =>
  frame.clone().multiply(new Matrix4().compose(v3(x, y, z), new Quaternion().setFromEuler(new Euler(rx, ry, rz)), v3(1, 1, 1)));

function box(part, material, frame, x, y, z, sx, sy, sz, rx = 0, ry = 0, rz = 0) {
  add(part, material, new BoxGeometry(sx, sy, sz), local(frame, x, y, z, rx, ry, rz));
}
function rod(part, material, frame, a, b, radius, segments = 10) {
  const from = v3(...a).applyMatrix4(frame),
    to = v3(...b).applyMatrix4(frame);
  const length = from.distanceTo(to);
  const geometry = new CylinderGeometry(radius, radius, length, segments);
  const q = new Quaternion().setFromUnitVectors(v3(0, 1, 0), to.clone().sub(from).normalize());
  add(part, material, geometry, new Matrix4().compose(from.clone().add(to).multiplyScalar(0.5), q, v3(1, 1, 1)));
}
function disc(part, material, frame, x, y, z, radius, depth, segments = 20) {
  add(part, material, new CylinderGeometry(radius, radius, depth, segments), local(frame, x, y, z, Math.PI / 2));
}

// ---------------------------------------------------------------- Layout (metres)
const WALL_TOP = 3.0,
  WALL_T = 0.38,
  FLOOR = 0.55,
  EAVE = 3.12,
  OVERHANG = 0.5;
const MAIN = { x0: -2.25, x1: 5.15, z0: -4.2, z1: 4.2 };
const WING = { x0: -5.15, x1: -2.25, z0: -4.2, z1: 2.8 };
const WIN_Y = 2.05,
  WIN_H = 1.35;

// ---------------------------------------------------------------- Walls with real openings
// A wall is extruded inward from its outer face; openings become reveals. dir = n × up keeps the winding right.
function wall(part, { from, to, normal, holes = [], y0 = 0, y1 = WALL_TOP, material = M.stucco }) {
  const n = v3(...normal),
    up = v3(0, 1, 0);
  const dir = n.clone().cross(up);
  const a = v3(from[0], 0, from[1]),
    b = v3(to[0], 0, to[1]);
  const start = a.clone().sub(b).dot(dir) < 0 ? a : b;
  const length = a.distanceTo(b);
  const shape = new Shape();
  shape.moveTo(0, y0).lineTo(length, y0).lineTo(length, y1).lineTo(0, y1).closePath();
  for (const h of holes) {
    const u = v3(h.at[0], 0, h.at[1]).sub(start).dot(dir);
    const hole = new Path();
    hole.moveTo(u - h.w / 2, h.y0).lineTo(u - h.w / 2, h.y0 + h.h).lineTo(u + h.w / 2, h.y0 + h.h).lineTo(u + h.w / 2, h.y0).closePath();
    shape.holes.push(hole);
  }
  const geometry = new ExtrudeGeometry(shape, { depth: WALL_T, bevelEnabled: false, curveSegments: 1 });
  const m = new Matrix4().makeBasis(dir, up, n.clone().negate()).setPosition(start);
  add(part, material, geometry, m);
}

// Opening frame: origin on the wall's outer face at the opening's centre, +z out of the wall.
const facing = (normal) => Math.atan2(normal[0], normal[2]);
function windowUnit(at, normal, w, h = WIN_H, { shutters = false, blind = 0.38, vent = false } = {}) {
  const f = frameAt(at[0], WIN_Y, at[1], facing(normal));
  const P = 'house';
  const z = -0.13,
    t = 0.07;
  // Reveal liner, dark room behind the glass.
  box(P, M.interior, f, 0, 0, -WALL_T + 0.02, w, h, 0.02);
  // Outer frame.
  box(P, M.frame, f, 0, h / 2 - t / 2, z, w, t, 0.08);
  box(P, M.frame, f, 0, -h / 2 + t / 2, z, w, t, 0.08);
  box(P, M.frame, f, -w / 2 + t / 2, 0, z, t, h, 0.08);
  box(P, M.frame, f, w / 2 - t / 2, 0, z, t, h, 0.08);
  const sashes = w > 1.3 ? 2 : 1;
  const inner = w - 2 * t;
  if (sashes === 2) box(P, M.frame, f, 0, 0, z, 0.09, h - 2 * t, 0.08);
  const paneW = (inner - (sashes === 2 ? 0.09 : 0)) / sashes;
  for (let i = 0; i < sashes; i++) {
    const cx = sashes === 2 ? (i === 0 ? -1 : 1) * (paneW / 2 + 0.045) : 0;
    const ph = h - 2 * t;
    // Sash profile.
    box(P, M.frame, f, cx, ph / 2 - 0.025, z + 0.01, paneW, 0.05, 0.06);
    box(P, M.frame, f, cx, -ph / 2 + 0.03, z + 0.01, paneW, 0.06, 0.06);
    box(P, M.frame, f, cx - paneW / 2 + 0.025, 0, z + 0.01, 0.05, ph, 0.06);
    box(P, M.frame, f, cx + paneW / 2 - 0.025, 0, z + 0.01, 0.05, ph, 0.06);
    box(P, M.glass, f, cx, 0, z, paneW - 0.08, ph - 0.09, 0.012);
    // A white blind pulled part-way down inside, as in the photos.
    if (blind > 0) box(P, M.blind, f, cx, ph / 2 - (ph * blind) / 2, z - 0.06, paneW - 0.06, ph * blind, 0.01);
    box(P, M.metal, f, cx + (i === 0 ? paneW / 2 - 0.06 : -paneW / 2 + 0.06), 0.05, z + 0.055, 0.025, 0.13, 0.03);
  }
  // Aluminium sill, sloping out over the wall.
  box(P, M.sill, f, 0, -h / 2 - 0.02, 0.02, w + 0.12, 0.035, 0.32, 0.06);
  if (shutters) {
    for (const s of [-1, 1]) {
      const sx = s * (w / 2 + 0.2);
      box(P, M.shutter, f, sx, 0, 0.025, 0.34, h + 0.1, 0.05);
      box(P, M.shutter, f, sx, 0, 0.06, 0.28, h + 0.02, 0.012);
      for (let j = 0; j < 14; j++) box(P, M.dark, f, sx, -h / 2 + 0.08 + j * ((h - 0.1) / 14), 0.07, 0.26, 0.018, 0.03, -0.5);
    }
  }
  if (vent) {
    // Round wall vent below the window.
    disc(P, M.frame, f, 0.22, -h / 2 - 0.62, 0.015, 0.1, 0.03);
    disc(P, M.dark, f, 0.22, -h / 2 - 0.62, 0.03, 0.065, 0.01);
    for (let k = -1; k <= 1; k++) box(P, M.frame, f, 0.22, -h / 2 - 0.62 + k * 0.03, 0.036, 0.12, 0.012, 0.008);
  }
  return { at, y0: WIN_Y - h / 2, w, h };
}

function door(at, normal, w = 0.95, h = 2.1) {
  const f = frameAt(at[0], FLOOR, at[1], facing(normal));
  const P = 'house';
  const z = -0.14;
  box(P, M.interior, f, 0, h / 2, -WALL_T + 0.02, w, h, 0.02);
  box(P, M.frame, f, 0, h - 0.035, z, w, 0.07, 0.09);
  box(P, M.frame, f, -w / 2 + 0.035, h / 2, z, 0.07, h, 0.09);
  box(P, M.frame, f, w / 2 - 0.035, h / 2, z, 0.07, h, 0.09);
  // White leaf with two slim vertical glass strips (home-1.png).
  box(P, M.frame, f, 0, (h - 0.07) / 2, z + 0.01, w - 0.14, h - 0.07, 0.06);
  for (const x of [-0.1, 0.1]) {
    box(P, M.dark, f, x, 1.18, z + 0.041, 0.09, 1.22, 0.01);
    box(P, M.glass, f, x, 1.18, z + 0.048, 0.07, 1.2, 0.01);
  }
  rod(P, M.metal, f, [0.3, 0.85, z + 0.09], [0.3, 1.35, z + 0.09], 0.014, 8);
  for (const y of [0.9, 1.3]) rod(P, M.metal, f, [0.3, y, z + 0.04], [0.3, y, z + 0.09], 0.01, 6);
  box(P, M.metal, f, 0, 0.01, z + 0.02, w - 0.1, 0.02, 0.12);
  return { at, y0: FLOOR, w, h };
}

// ---------------------------------------------------------------- House body
const holes = { mainFront: [], mainRight: [], back: [], wingFront: [], wingLeft: [] };
holes.mainFront.push(windowUnit([0.05, MAIN.z1], [0, 0, 1], 1.62, WIN_H, { shutters: true, vent: true }));
holes.mainFront.push(windowUnit([3.25, MAIN.z1], [0, 0, 1], 1.62, WIN_H, { shutters: true, vent: true }));
holes.mainRight.push(windowUnit([MAIN.x1, 1.9], [1, 0, 0], 1.25, WIN_H, { shutters: true }));
holes.mainRight.push(windowUnit([MAIN.x1, -2.1], [1, 0, 0], 1.62, WIN_H, { shutters: true }));
holes.back.push(windowUnit([-3.7, MAIN.z0], [0, 0, -1], 1.25, WIN_H, { blind: 0.2 }));
holes.back.push(windowUnit([0.3, MAIN.z0], [0, 0, -1], 1.62, WIN_H, { blind: 0.2 }));
holes.back.push(windowUnit([3.6, MAIN.z0], [0, 0, -1], 0.7, 0.7, { blind: 0 }));
holes.wingLeft.push(windowUnit([WING.x0, 1.0], [-1, 0, 0], 1.45, WIN_H, { blind: 0.3 }));
holes.wingLeft.push(windowUnit([WING.x0, -2.2], [-1, 0, 0], 1.45, WIN_H, { blind: 0.3 }));
holes.wingFront.push(door([-3.55, WING.z1], [0, 0, 1]));

wall('house', { from: [MAIN.x0, MAIN.z1], to: [MAIN.x1, MAIN.z1], normal: [0, 0, 1], holes: holes.mainFront });
wall('house', { from: [MAIN.x1, MAIN.z1], to: [MAIN.x1, MAIN.z0], normal: [1, 0, 0], holes: holes.mainRight });
wall('house', { from: [WING.x0, MAIN.z0], to: [MAIN.x1, MAIN.z0], normal: [0, 0, -1], holes: holes.back });
wall('house', { from: [MAIN.x0, WING.z1], to: [MAIN.x0, MAIN.z1], normal: [-1, 0, 0] });
wall('house', { from: [WING.x0, WING.z1], to: [WING.x1, WING.z1], normal: [0, 0, 1], holes: holes.wingFront });
wall('house', { from: [WING.x0, WING.z0], to: [WING.x0, WING.z1], normal: [-1, 0, 0], holes: holes.wingLeft });

// Darker plinth band, a little proud of the stucco; it stops at the door.
const PL = 0.42,
  PD = 0.04;
function plinth(x0, z0, x1, z1, normal) {
  const cx = (x0 + x1) / 2 + normal[0] * PD / 2,
    cz = (z0 + z1) / 2 + normal[2] * PD / 2;
  const len = Math.hypot(x1 - x0, z1 - z0) + 2 * PD;
  box('house', M.plinth, frameAt(cx, 0, cz, facing(normal)), 0, PL / 2, -0.02, len, PL, PD + 0.04);
}
plinth(MAIN.x0, MAIN.z1, MAIN.x1, MAIN.z1, [0, 0, 1]);
plinth(MAIN.x1, MAIN.z1, MAIN.x1, MAIN.z0, [1, 0, 0]);
plinth(WING.x0, MAIN.z0, MAIN.x1, MAIN.z0, [0, 0, -1]);
plinth(MAIN.x0, WING.z1, MAIN.x0, MAIN.z1, [-1, 0, 0]);
plinth(WING.x0, WING.z0, WING.x0, WING.z1, [-1, 0, 0]);
plinth(WING.x0, WING.z1, -4.3, WING.z1, [0, 0, 1]);
plinth(-2.8, WING.z1, WING.x1, WING.z1, [0, 0, 1]);

// Front steps up to the door, and the glass canopy over the notch.
const F = WORLD;
box('house', M.step, F, -3.55, 0.14, WING.z1 + 0.5, 1.5, 0.28, 1.0);
box('house', M.step, F, -3.55, 0.415, WING.z1 + 0.25, 1.5, 0.27, 0.5);
for (const x of [-4.3, -2.8]) box('house', M.step, F, x, 0.29, WING.z1 + 0.25, 0.04, 0.58, 0.5);
{
  const y = 2.82,
    x0 = WING.x0 + 0.1,
    x1 = WING.x1 - 0.02,
    z0 = WING.z1,
    z1 = WING.z1 + 1.15;
  box('house', M.canopy, F, (x0 + x1) / 2, y, z1, x1 - x0, 0.09, 0.06);
  box('house', M.canopy, F, (x0 + x1) / 2, y + 0.06, z0 + 0.04, x1 - x0, 0.12, 0.08);
  for (const x of [x0, (x0 + x1) / 2, x1]) box('house', M.canopy, F, x, y + 0.03, (z0 + z1) / 2, 0.06, 0.07, z1 - z0);
  box('house', M.canopyGlass, F, (x0 + x1) / 2, y + 0.075, (z0 + z1) / 2, x1 - x0, 0.012, z1 - z0, -0.05);
  // Two slim tie rods up to the wall.
  for (const x of [x0 + 0.2, x1 - 0.2]) rod('house', M.metal, F, [x, y, z1 - 0.05], [x, y + 0.42, z0 + 0.02], 0.012, 6);
}

// Small details on the main front: house number, wall lamp, a gas pipe by the door.
box('house', M.frame, F, MAIN.x0 + 0.45, 2.62, MAIN.z1 + 0.015, 0.26, 0.18, 0.02);
box('house', M.dark, F, MAIN.x0 + 0.45, 2.62, MAIN.z1 + 0.027, 0.15, 0.08, 0.005);
add('house', M.lamp, new SphereGeometry(0.1, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), local(F, 1.65, 2.7, MAIN.z1, Math.PI / 2));
rod('house', M.chimney, F, [MAIN.x0 - 0.12, 0.05, WING.z1 + 0.12], [MAIN.x0 - 0.12, 1.45, WING.z1 + 0.12], 0.025, 8);
rod('house', M.metal, F, [1.65, 2.55, MAIN.z1 + 0.02], [1.65, 0.45, MAIN.z1 + 0.02], 0.008, 4);

// ---------------------------------------------------------------- Roof
// A hip roof over a rectangle at EAVE height. Each face is a quad P0-P1 (eave) to Q0-Q1 (ridge or a point).
const TILE_COURSE = 0.33,
  TILE_W = 0.3,
  LIP = 0.032,
  CROWN = 0.012;
const base = new Color(0xc4532f);
function tileFace(P0, P1, Q0, Q1) {
  const pos = [],
    col = [];
  const N = P1.clone().sub(P0).cross(Q0.clone().add(Q1).multiplyScalar(0.5).sub(P0)).normalize();
  const flip = N.y < 0;
  if (flip) N.negate();
  const slope = P0.clone().add(P1).multiplyScalar(0.5).distanceTo(Q0.clone().add(Q1).multiplyScalar(0.5));
  const courses = Math.max(1, Math.round(slope / TILE_COURSE));
  const tri = (a, b, c, color) => {
    for (const p of flip ? [a, c, b] : [a, b, c]) pos.push(p.x, p.y, p.z);
    for (let k = 0; k < 3; k++) col.push(color.r, color.g, color.b);
  };
  for (let i = 0; i < courses; i++) {
    const t0 = i / courses,
      t1 = (i + 1) / courses;
    const L0 = P0.clone().lerp(Q0, t0),
      R0 = P1.clone().lerp(Q1, t0),
      L1 = P0.clone().lerp(Q0, t1),
      R1 = P1.clone().lerp(Q1, t1);
    const width = L0.distanceTo(R0);
    if (width < 0.02 && L1.distanceTo(R1) < 0.02) continue;
    const count = Math.max(1, Math.round(width / TILE_W));
    const stagger = i % 2 ? 0.5 / count : 0;
    const cuts = [0];
    for (let k = 1; k < count; k++) cuts.push(Math.min(1, k / count + stagger));
    cuts.push(1);
    for (let k = 0; k < cuts.length - 1; k++) {
      const s0 = cuts[k],
        s1 = cuts[k + 1];
      if (s1 - s0 < 1e-3) continue;
      const a = L0.clone().lerp(R0, s0),
        b = L0.clone().lerp(R0, s1),
        c = L1.clone().lerp(R1, s1),
        d = L1.clone().lerp(R1, s0);
      const a2 = a.clone().addScaledVector(N, LIP),
        b2 = b.clone().addScaledVector(N, LIP);
      const midLow = a2.clone().lerp(b2, 0.5).addScaledVector(N, CROWN),
        midHigh = d.clone().lerp(c, 0.5).addScaledVector(N, CROWN);
      const j = hash(i * 31.7 + k * 1.3, P0.x * 3.1 + P0.z * 7.7);
      const shade = 0.86 + 0.22 * j;
      const color = base.clone().multiplyScalar(shade);
      color.g *= 0.95 + 0.1 * hash(k, i);
      const dark = color.clone().multiplyScalar(0.55);
      // Two halves meeting on a slight crown, then the riser that makes the step down to the next course.
      tri(a2, midLow, midHigh, color);
      tri(a2, midHigh, d, color);
      tri(midLow, b2, c, color);
      tri(midLow, c, midHigh, color);
      tri(a, b, b2, dark);
      tri(a, b2, a2, dark);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  add('roof', M.tiles, g);
}

function hipRoof({ x0, x1, z0, z1, ridgeA, ridgeB, along, openEnd }) {
  const y = EAVE;
  const c = (x, z) => v3(x, y, z);
  const A = v3(...ridgeA),
    B = v3(...ridgeB);
  const faces =
    along === 'x'
      ? { front: [c(x0, z1), c(x1, z1), A, B], back: [c(x1, z0), c(x0, z0), B, A], left: [c(x0, z0), c(x0, z1), A, A], right: [c(x1, z1), c(x1, z0), B, B] }
      : { front: [c(x0, z1), c(x1, z1), B, B], right: [c(x1, z1), c(x1, z0), B, A], back: [c(x1, z0), c(x0, z0), A, A], left: [c(x0, z0), c(x0, z1), A, B] };
  for (const [side, quad] of Object.entries(faces)) if (side !== openEnd) tileFace(...quad);
  // Soffit and fascia.
  const FH = 0.2;
  box('roof', M.soffit, F, (x0 + x1) / 2, y - FH, (z0 + z1) / 2, x1 - x0, 0.02, z1 - z0);
  const edges = { front: [(x0 + x1) / 2, z1, x1 - x0, 0.03], back: [(x0 + x1) / 2, z0, x1 - x0, 0.03], left: [x0, (z0 + z1) / 2, 0.03, z1 - z0], right: [x1, (z0 + z1) / 2, 0.03, z1 - z0] };
  for (const [side, [x, z, sx, sz]] of Object.entries(edges)) if (side !== openEnd) box('roof', M.fascia, F, x, y - FH / 2 + 0.01, z, sx, FH, sz);
  // Rounded ridge and hip tiles.
  const R = 0.085,
    lift = v3(0, 0.07, 0);
  if (A.distanceTo(B) > 0.01) rod('roof', M.ridge, F, A.clone().add(lift).toArray(), B.clone().add(lift).toArray(), R, 12);
  const hips = along === 'x' ? [[c(x0, z0), A], [c(x0, z1), A], [c(x1, z0), B], [c(x1, z1), B]] : [[c(x0, z0), A], [c(x1, z0), A], [c(x0, z1), B], [c(x1, z1), B]];
  for (const [from, to] of hips) {
    if (openEnd === 'right' && from.x === x1) continue;
    rod('roof', M.ridge, F, from.clone().add(lift).toArray(), to.clone().add(lift).toArray(), R, 12);
  }
}

const mainRoof = { x0: MAIN.x0 - OVERHANG, x1: MAIN.x1 + OVERHANG, z0: MAIN.z0 - OVERHANG, z1: MAIN.z1 + OVERHANG };
const PITCH = 0.78;
{
  const half = (mainRoof.x1 - mainRoof.x0) / 2,
    cx = (mainRoof.x0 + mainRoof.x1) / 2;
  const ridgeY = EAVE + PITCH * half,
    ridgeHalf = (mainRoof.z1 - mainRoof.z0) / 2 - half;
  hipRoof({ ...mainRoof, along: 'z', ridgeA: [cx, ridgeY, -ridgeHalf], ridgeB: [cx, ridgeY, ridgeHalf] });
  // Brick chimney just behind the peak (home-1.png).
  const chX = cx - 0.55,
    chZ = -0.25;
  box('roof', M.chimney, F, chX, 5.95, chZ, 0.52, 2.2, 0.52);
  for (let r = 0; r < 9; r++) box('roof', M.cap, F, chX, 5.0 + r * 0.22, chZ, 0.535, 0.012, 0.535);
  box('roof', M.cap, F, chX, 7.08, chZ, 0.66, 0.07, 0.66);
  box('roof', M.dark, F, chX, 7.13, chZ, 0.3, 0.05, 0.3);
}
// The wing roof is lower: its ridge runs along x from a hip on the left and dies into the main roof.
const wingRoof = { x0: WING.x0 - OVERHANG, x1: (mainRoof.x0 + mainRoof.x1) / 2, z0: WING.z0 - OVERHANG, z1: WING.z1 + OVERHANG };
{
  const half = (wingRoof.z1 - wingRoof.z0) / 2,
    cz = (wingRoof.z0 + wingRoof.z1) / 2,
    rise = 2.6;
  const ridgeY = EAVE + rise;
  hipRoof({ ...wingRoof, y: EAVE - 0.001, along: 'x', openEnd: 'right', ridgeA: [wingRoof.x0 + half, ridgeY, cz], ridgeB: [wingRoof.x1, ridgeY, cz] });
}

// Half-round gutters on every visible eave and downpipes at the corners.
const GY = EAVE - 0.13,
  GO = 0.07;
const gutter = (a, b) => rod('roof', M.gutter, F, a, b, 0.065, 10);
gutter([mainRoof.x0 - GO, GY, mainRoof.z1 + GO], [mainRoof.x1 + GO, GY, mainRoof.z1 + GO]);
gutter([mainRoof.x1 + GO, GY, mainRoof.z1 + GO], [mainRoof.x1 + GO, GY, mainRoof.z0 - GO]);
gutter([wingRoof.x0 - GO, GY, mainRoof.z0 - GO], [mainRoof.x1 + GO, GY, mainRoof.z0 - GO]);
gutter([mainRoof.x0 - GO, GY, wingRoof.z1 + GO], [mainRoof.x0 - GO, GY, mainRoof.z1 + GO]);
gutter([wingRoof.x0 - GO, GY, wingRoof.z0 - GO], [wingRoof.x0 - GO, GY, wingRoof.z1 + GO]);
gutter([wingRoof.x0 - GO, GY, wingRoof.z1 + GO], [mainRoof.x0 - GO, GY, wingRoof.z1 + GO]);
function downpipe(wx, wz, gx, gz) {
  rod('house', M.gutter, F, [wx, 0.18, wz], [wx, 2.62, wz], 0.048, 10);
  rod('house', M.gutter, F, [wx, 2.62, wz], [gx, GY - 0.02, gz], 0.048, 10);
  rod('house', M.gutter, F, [wx, 0.18, wz], [wx + (gx - wx) * 0.18, 0.06, wz + (gz - wz) * 0.18], 0.048, 10);
  for (const y of [0.8, 1.6, 2.4]) box('house', M.gutter, F, wx, y, wz, 0.12, 0.03, 0.12);
}
downpipe(MAIN.x0 + 0.12, MAIN.z1 + 0.08, MAIN.x0 + 0.12, mainRoof.z1 + GO);
downpipe(MAIN.x1 - 0.12, MAIN.z1 + 0.08, MAIN.x1 - 0.12, mainRoof.z1 + GO);
downpipe(MAIN.x1 - 0.12, MAIN.z0 - 0.08, MAIN.x1 - 0.12, mainRoof.z0 - GO);
downpipe(WING.x0 - 0.08, WING.z0 + 0.12, wingRoof.x0 - GO, WING.z0 + 0.12);
downpipe(WING.x0 - 0.08, WING.z1 - 0.12, wingRoof.x0 - GO, WING.z1 - 0.12);

// ---------------------------------------------------------------- Street fence and gates (home-1.png)
const FZ = MAIN.z1 + 4.3;
{
  const P = 'fence';
  const pillars = [-2.6, -0.1, 2.4, 4.9, 7.4];
  for (const x of pillars) {
    box(P, M.concrete, F, x, 0.78, FZ, 0.42, 1.56, 0.42);
    box(P, M.concrete, F, x, 1.59, FZ, 0.48, 0.06, 0.48);
  }
  for (let i = 0; i < pillars.length - 1; i++) {
    const a = pillars[i] + 0.21,
      b = pillars[i + 1] - 0.21,
      cx = (a + b) / 2,
      len = b - a;
    box(P, M.concrete, F, cx, 0.3, FZ, len, 0.6, 0.28);
    box(P, M.concrete, F, cx, 0.62, FZ, len, 0.04, 0.32);
    for (let s = 0; s < 4; s++) box(P, M.slat, F, cx, 0.8 + s * 0.17, FZ, len, 0.1, 0.035);
    for (const u of [0.33, 0.67]) box(P, M.slat, F, a + len * u, 1.06, FZ - 0.03, 0.04, 0.6, 0.02);
  }
  // A dark letterbox on the first panel.
  box(P, M.dark, F, -1.8, 1.12, FZ + 0.12, 0.34, 0.4, 0.16);
  box(P, M.metal, F, -1.8, 1.24, FZ + 0.205, 0.24, 0.02, 0.01);

  // Green mesh gates: a double driveway gate and a pedestrian gate, then a mesh return along the side.
  const gateY0 = 0.06,
    gateH = 1.45;
  function meshPanel(f, w, h) {
    // f: frame at the panel's bottom-left corner, panel runs along +x.
    const t = 0.03;
    box(P, M.green, f, w / 2, h - t / 2, 0, w, t, t);
    box(P, M.green, f, w / 2, t / 2, 0, w, t, t);
    box(P, M.green, f, t / 2, h / 2, 0, t, h, t);
    box(P, M.green, f, w - t / 2, h / 2, 0, t, h, t);
    box(P, M.green, f, w / 2, h / 2, 0, w, 0.025, 0.025);
    for (let x = 0.1; x < w - 0.05; x += 0.1) box(P, M.green, f, x, h / 2, 0, 0.008, h - 2 * t, 0.008);
    for (let y = 0.12; y < h - 0.05; y += 0.12) box(P, M.green, f, w / 2, y, 0, w - 2 * t, 0.008, 0.008);
  }
  const posts = [-6.9, -3.95, -2.86];
  for (const x of posts) box(P, M.green, F, x, 0.82, FZ, 0.08, 1.64, 0.08);
  meshPanel(frameAt(-6.84, gateY0, FZ), 1.4, gateH);
  meshPanel(frameAt(-5.41, gateY0, FZ), 1.4, gateH);
  meshPanel(frameAt(-3.89, gateY0, FZ), 0.97, gateH);
  rod(P, M.metal, F, [-3.0, 1.0, FZ + 0.03], [-3.0, 1.0, FZ + 0.13], 0.012, 6);
  // Side return toward the house, on a low concrete kerb.
  for (let i = 0; i < 2; i++) {
    const z = FZ - i * 1.9;
    box(P, M.green, F, -6.9, 0.82, z - 1.9, 0.07, 1.64, 0.07);
    meshPanel(frameAt(-6.9, 0.2, z - 0.04, Math.PI / 2), 1.82, 1.3);
    box(P, M.concrete, F, -6.9, 0.1, z - 0.95, 0.2, 0.2, 1.9);
  }
}

// ---------------------------------------------------------------- Yard: path to the door, gravel strip
{
  const P = 'yard';
  for (let z = WING.z1 + 1.05; z < FZ - 0.2; z += 0.52) box(P, M.concrete, F, -3.42, 0.025, z + 0.25, 0.95, 0.05, 0.5);
  box(P, M.step, F, (MAIN.x0 + MAIN.x1) / 2, 0.015, MAIN.z1 + 0.35, MAIN.x1 - MAIN.x0 + 0.3, 0.03, 0.5);
}

// ---------------------------------------------------------------- Assemble and export
const root = new Group();
root.name = 'test-home';
let triangles = 0;
for (const [part, byMaterial] of parts) {
  const group = new Group();
  group.name = part;
  for (const [material, geometries] of byMaterial) {
    const withColor = geometries.some((g) => g.attributes.color);
    const merged = mergeVertices(mergeGeometries(geometries.map((g) => (withColor || !g.attributes.color ? g : (g.deleteAttribute('color'), g)))), 1e-4);
    const mesh = new Mesh(merged, material);
    mesh.name = `${part}-${material.name}`;
    group.add(mesh);
    triangles += merged.index.count / 3;
  }
  root.add(group);
}

globalThis.FileReader ??= class FileReader {
  async readAsArrayBuffer(blob) {
    this.result = await blob.arrayBuffer();
    this.onloadend?.();
  }
};
const binary = await new GLTFExporter().parseAsync(root, { binary: true });
const glb = Buffer.from(binary);
await writeFile(new URL('../assets/test-home.glb', import.meta.url), glb);
console.log(`Test home GLB written (${Math.round(glb.length / 1024)} KiB, ${triangles.toLocaleString('en-US')} triangles).`);
