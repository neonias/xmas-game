// Builds assets/unicorn.glb: a rigged unicorn for the vehicle picker.
// The body is one SkinnedMesh swept from anatomical cross-sections and bound to a horse
// skeleton (spine, neck, head, tail and four jointed legs). It ships with Idle, Walk and
// Gallop clips. Run with: node tools/build-unicorn.mjs
import { writeFile } from 'node:fs/promises';
import {
  AnimationClip,
  Bone,
  BufferGeometry,
  Color,
  Euler,
  Float32BufferAttribute,
  Group,
  MathUtils,
  MeshStandardMaterial,
  Object3D,
  Quaternion,
  QuaternionKeyframeTrack,
  SRGBColorSpace,
  Skeleton,
  SkinnedMesh,
  Uint16BufferAttribute,
  Vector3,
} from 'three';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const { lerp, clamp, smoothstep } = MathUtils;
const TAU = Math.PI * 2;
const srgb = (hex) => new Color().setHex(hex, SRGBColorSpace);
const hash = (x, y = 0) => {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return s - Math.floor(s);
};

// ---------------------------------------------------------------- Skeleton
// [name, parent, rest position in model space]. The unicorn faces +z, y is up.
const boneLayout = [
  ['Root', null, [0, 0, 0]],
  ['Hips', 'Root', [0, 1.4, -0.55]],
  ['Spine', 'Hips', [0, 1.39, -0.05]],
  ['Chest', 'Spine', [0, 1.39, 0.4]],
  ['Neck1', 'Chest', [0, 1.52, 0.62]],
  ['Neck2', 'Neck1', [0, 1.8, 0.85]],
  ['Head', 'Neck2', [0, 2.05, 1.0]],
  ['Tail1', 'Hips', [0, 1.47, -1.0]],
  ['Tail2', 'Tail1', [0, 1.3, -1.14]],
  ['Tail3', 'Tail2', [0, 1.0, -1.22]],
];
const legs = [];
for (const [side, s] of [
  ['L', 1],
  ['R', -1],
]) {
  const fx = 0.15 * s,
    hx = 0.16 * s;
  boneLayout.push(
    [`FrontUpper${side}`, 'Chest', [fx, 1.3, 0.5]],
    [`FrontForearm${side}`, `FrontUpper${side}`, [fx, 1.0, 0.52]],
    [`FrontCannon${side}`, `FrontForearm${side}`, [fx, 0.6, 0.55]],
    [`FrontPastern${side}`, `FrontCannon${side}`, [fx, 0.22, 0.556]],
    [`FrontHoof${side}`, `FrontPastern${side}`, [fx, 0.09, 0.59]],
    [`HindUpper${side}`, 'Hips', [hx, 1.32, -0.62]],
    [`HindGaskin${side}`, `HindUpper${side}`, [hx, 0.94, -0.48]],
    [`HindCannon${side}`, `HindGaskin${side}`, [hx, 0.6, -0.69]],
    [`HindPastern${side}`, `HindCannon${side}`, [hx, 0.22, -0.665]],
    [`HindHoof${side}`, `HindPastern${side}`, [hx, 0.09, -0.628]],
  );
  legs.push({ side, s });
}
const boneIndex = new Map(boneLayout.map(([name], i) => [name, i]));
const boneWorld = new Map(boneLayout.map(([name, , p]) => [name, new Vector3(...p)]));

// ---------------------------------------------------------------- Materials
const coatMaterial = new MeshStandardMaterial({ name: 'Pearl coat', vertexColors: true, roughness: 0.62 });
const hairMaterial = new MeshStandardMaterial({ name: 'Rainbow hair', vertexColors: true, roughness: 0.55 });
const goldMaterial = new MeshStandardMaterial({
  name: 'Gold horn and hooves',
  vertexColors: true,
  // The game has no reflection map, so a mostly diffuse gold reads better than true metal.
  roughness: 0.35,
  metalness: 0.35,
});
const tackMaterial = new MeshStandardMaterial({ name: 'Saddle and bridle', vertexColors: true, roughness: 0.5 });
const eyeMaterial = new MeshStandardMaterial({ name: 'Eyes', vertexColors: true, roughness: 0.12, metalness: 0.1 });
const geometryByMaterial = new Map();

const coat = srgb(0xfbf8fb),
  belly = srgb(0xe6e0ec),
  blush = srgb(0xf4c3d3),
  muzzle = srgb(0xf2c9d4),
  dark = srgb(0x231a2c),
  gold = srgb(0xf0c04c),
  paleGold = srgb(0xfff0c2);
const rainbow = [0xf05a5a, 0xf7a035, 0xf8dc4a, 0x63cf6b, 0x4fa3ec, 0x9a6ad8].map(srgb);

// Each ring: centre p, half widths rx (side) and ryTop / ryBottom (up / down in the ring frame),
// and skin weights { bone: weight }. Rings are joined into a tube with optional end caps.
function tube(material, rings, { segments = 24, color, caps = [true, true], exponent = 2, side = [1, 0, 0] } = {}) {
  const positions = [],
    colors = [],
    skinIndex = [],
    skinWeight = [],
    indices = [];
  const centers = rings.map((r) => new Vector3(...r.p));
  const sideAxis = new Vector3(...side);
  const pushWeights = (w) => {
    const entries = Object.entries(w)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 4);
    const total = entries.reduce((sum, [, v]) => sum + v, 0);
    for (let k = 0; k < 4; k++) {
      const entry = entries[k];
      if (entry && !boneIndex.has(entry[0])) throw new Error(`Unknown bone ${entry[0]}`);
      skinIndex.push(entry ? boneIndex.get(entry[0]) : 0);
      skinWeight.push(entry ? entry[1] / total : 0);
    }
  };
  const frames = centers.map((c, i) => {
    const t = centers[Math.min(i + 1, centers.length - 1)].clone().sub(centers[Math.max(i - 1, 0)]).normalize();
    let x = sideAxis.clone().addScaledVector(t, -sideAxis.dot(t));
    if (x.lengthSq() < 1e-6) x = new Vector3(0, 0, 1).addScaledVector(t, -t.z);
    x.normalize();
    const y = new Vector3().crossVectors(t, x).normalize();
    return { t, x, y };
  });
  rings.forEach((ring, i) => {
    const { x, y } = frames[i];
    for (let j = 0; j < segments; j++) {
      const a = (j / segments) * TAU;
      const c = Math.cos(a),
        s = Math.sin(a);
      const sc = Math.sign(c) * Math.abs(c) ** (2 / exponent),
        ss = Math.sign(s) * Math.abs(s) ** (2 / exponent);
      const scale = ring.scale?.(a) ?? 1;
      const p = centers[i]
        .clone()
        .addScaledVector(x, sc * ring.rx * scale)
        .addScaledVector(y, ss * (s >= 0 ? ring.ryTop ?? ring.rx : ring.ryBottom ?? ring.rx) * scale);
      positions.push(p.x, p.y, p.z);
      const col = color ? color(i / Math.max(1, rings.length - 1), a, p) : coat;
      colors.push(col.r, col.g, col.b);
      pushWeights(ring.w);
      if (i < rings.length - 1) {
        const a0 = i * segments + j,
          a1 = i * segments + ((j + 1) % segments);
        indices.push(a0, a1, a0 + segments, a1, a1 + segments, a0 + segments);
      }
    }
  });
  const cap = (i, flip) => {
    const center = centers[i];
    const index = positions.length / 3;
    positions.push(center.x, center.y, center.z);
    const col = color ? color(i / Math.max(1, rings.length - 1), 0, center) : coat;
    colors.push(col.r, col.g, col.b);
    pushWeights(rings[i].w);
    for (let j = 0; j < segments; j++) {
      const a = i * segments + j,
        b = i * segments + ((j + 1) % segments);
      if (flip) indices.push(index, b, a);
      else indices.push(index, a, b);
    }
  };
  if (caps[0]) cap(0, false);
  if (caps[1]) cap(rings.length - 1, true);
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
  geometry.setAttribute('skinIndex', new Uint16BufferAttribute(skinIndex, 4));
  geometry.setAttribute('skinWeight', new Float32BufferAttribute(skinWeight, 4));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  if (!geometryByMaterial.has(material)) geometryByMaterial.set(material, []);
  geometryByMaterial.get(material).push(geometry);
  return geometry;
}

// A lock of hair or a strap along a smooth path: a thin tube with tapering radius.
function lock(material, points, radius, weightsAt, colorAt, { segments = 8, taper = 0.25 } = {}) {
  const rings = [];
  const count = 14;
  for (let i = 0; i <= count; i++) {
    const t = i / count;
    const p = catmull(points, t);
    const r = radius * lerp(1, taper, t ** 1.4);
    rings.push({ p: p.toArray(), rx: r, ryTop: r, ryBottom: r, w: weightsAt(t, p) });
  }
  return tube(material, rings, { segments, color: (t) => colorAt(t) });
}

function catmull(points, t) {
  const n = points.length - 1;
  const f = clamp(t, 0, 1) * n;
  const i = Math.min(n - 1, Math.floor(f));
  const u = f - i;
  const p0 = new Vector3(...points[Math.max(0, i - 1)]),
    p1 = new Vector3(...points[i]),
    p2 = new Vector3(...points[i + 1]),
    p3 = new Vector3(...points[Math.min(n, i + 2)]);
  const u2 = u * u,
    u3 = u2 * u;
  return new Vector3()
    .addScaledVector(p0, -0.5 * u3 + u2 - 0.5 * u)
    .addScaledVector(p1, 1.5 * u3 - 2.5 * u2 + 1)
    .addScaledVector(p2, -1.5 * u3 + 2 * u2 + 0.5 * u)
    .addScaledVector(p3, 0.5 * u3 - 0.5 * u2);
}

// ---------------------------------------------------------------- Torso
// [z, centre y, half width, top, bottom] from the dock of the tail to the breast.
const torsoProfile = [
  [-1.04, 1.43, 0.05, 0.04, 0.05],
  [-0.98, 1.42, 0.17, 0.13, 0.19],
  [-0.88, 1.41, 0.26, 0.18, 0.28],
  [-0.72, 1.41, 0.3, 0.2, 0.33],
  [-0.5, 1.39, 0.3, 0.18, 0.34],
  [-0.25, 1.37, 0.29, 0.17, 0.37],
  [0.0, 1.37, 0.3, 0.17, 0.38],
  [0.24, 1.38, 0.29, 0.19, 0.36],
  [0.44, 1.41, 0.27, 0.21, 0.33],
  [0.6, 1.44, 0.22, 0.23, 0.29],
  [0.7, 1.48, 0.15, 0.19, 0.21],
  [0.76, 1.51, 0.06, 0.07, 0.08],
];
const torsoWeights = (z) => {
  if (z < -0.6) return { Hips: 1 };
  if (z < -0.2) {
    const t = smoothstep(z, -0.6, -0.2);
    return { Hips: 1 - t, Spine: t };
  }
  if (z < 0.2) return { Spine: 1 };
  if (z < 0.48) {
    const t = smoothstep(z, 0.2, 0.48);
    return { Spine: 1 - t, Chest: t };
  }
  return { Chest: 1 };
};
// Shades the pearl coat: a lavender belly, a warm back and a faint shimmer.
const coatColor = (p, up) => {
  const shade = smoothstep(-up, 0.1, 0.9);
  return coat
    .clone()
    .lerp(belly, shade * 0.75)
    .lerp(blush, 0.04 + 0.03 * Math.sin(p.z * 9 + p.y * 7));
};
function torsoRing(z) {
  let i = 0;
  while (i < torsoProfile.length - 2 && torsoProfile[i + 1][0] < z) i++;
  const [z0, ...a] = torsoProfile[i],
    [z1, ...b] = torsoProfile[i + 1];
  const t = smoothstep(z, z0, z1) * 0.5 + clamp((z - z0) / (z1 - z0), 0, 1) * 0.5;
  return a.map((v, k) => lerp(v, b[k], t));
}
function torsoPoint(z, angle, offset = 0) {
  const [cy, rx, top, bottom] = torsoRing(z);
  const c = Math.cos(angle),
    s = Math.sin(angle);
  const e = 2 / 2.3;
  const sc = Math.sign(c) * Math.abs(c) ** e,
    ss = Math.sign(s) * Math.abs(s) ** e;
  return new Vector3(sc * (rx + offset), cy + ss * ((s >= 0 ? top : bottom) + offset), z);
}
{
  const rings = [];
  for (let i = 0; i <= 40; i++) {
    const z = lerp(-1.04, 0.76, i / 40);
    const [cy, rx, top, bottom] = torsoRing(z);
    rings.push({ p: [0, cy, z], rx, ryTop: top, ryBottom: bottom, w: torsoWeights(z) });
  }
  tube(coatMaterial, rings, {
    segments: 40,
    exponent: 2.3,
    side: [1, 0, 0],
    color: (t, a, p) => coatColor(p, Math.sin(a)),
  });
}

// ---------------------------------------------------------------- Neck and head
tube(
  coatMaterial,
  [
    { p: [0, 1.4, 0.4], rx: 0.2, ryTop: 0.2, ryBottom: 0.24, w: { Chest: 1 } },
    { p: [0, 1.48, 0.55], rx: 0.205, ryTop: 0.24, ryBottom: 0.23, w: { Chest: 0.7, Neck1: 0.3 } },
    { p: [0, 1.55, 0.63], rx: 0.19, ryTop: 0.23, ryBottom: 0.2, w: { Chest: 0.3, Neck1: 0.7 } },
    { p: [0, 1.64, 0.71], rx: 0.17, ryTop: 0.21, ryBottom: 0.17, w: { Neck1: 1 } },
    { p: [0, 1.8, 0.83], rx: 0.14, ryTop: 0.17, ryBottom: 0.14, w: { Neck1: 0.5, Neck2: 0.5 } },
    { p: [0, 1.94, 0.92], rx: 0.12, ryTop: 0.14, ryBottom: 0.12, w: { Neck2: 1 } },
    { p: [0, 2.05, 0.99], rx: 0.11, ryTop: 0.12, ryBottom: 0.12, w: { Neck2: 0.4, Head: 0.6 } },
    { p: [0, 2.1, 1.02], rx: 0.1, ryTop: 0.1, ryBottom: 0.11, w: { Head: 1 } },
  ],
  { segments: 28, caps: [true, false], color: (t, a, p) => coatColor(p, -Math.sin(a) * 0.5) },
);
const headRings = [
  [[0, 2.1, 0.97], 0.1, 0.1, 0.12],
  [[0, 2.1, 1.06], 0.12, 0.11, 0.17],
  [[0, 2.06, 1.17], 0.118, 0.1, 0.16],
  [[0, 2.0, 1.29], 0.098, 0.088, 0.115],
  [[0, 1.94, 1.4], 0.087, 0.078, 0.096],
  [[0, 1.89, 1.49], 0.083, 0.074, 0.088],
  [[0, 1.855, 1.55], 0.07, 0.06, 0.07],
  [[0, 1.84, 1.585], 0.04, 0.035, 0.04],
];
tube(
  coatMaterial,
  headRings.map(([p, rx, ryTop, ryBottom]) => ({ p, rx, ryTop, ryBottom, w: { Head: 1 } })),
  {
    segments: 32,
    color: (t, a, p) => coatColor(p, -Math.sin(a) * 0.4).lerp(muzzle, smoothstep(t, 0.62, 0.86)),
  },
);
const head = { Head: 1 };
for (const s of [-1, 1]) {
  // Eyes with a glint, lashes and a soft lid.
  const eye = [s * 0.104, 2.085, 1.175];
  tube(eyeMaterial, [
    { p: [eye[0] - s * 0.012, eye[1], eye[2]], rx: 0.028, ryTop: 0.03, ryBottom: 0.03, w: head },
    { p: [eye[0] + s * 0.008, eye[1], eye[2]], rx: 0.028, ryTop: 0.03, ryBottom: 0.03, w: head },
  ], { segments: 16, side: [0, 0, 1], color: () => dark });
  tube(eyeMaterial, [
    { p: [eye[0] + s * 0.009, eye[1] + 0.012, eye[2] + 0.01], rx: 0.007, w: head },
    { p: [eye[0] + s * 0.012, eye[1] + 0.012, eye[2] + 0.01], rx: 0.007, w: head },
  ], { segments: 8, color: () => srgb(0xffffff) });
  for (let k = 0; k < 4; k++) {
    const z = eye[2] - 0.02 + k * 0.014;
    lock(
      eyeMaterial,
      [
        [eye[0] + s * 0.012, eye[1] + 0.026, z],
        [eye[0] + s * 0.03, eye[1] + 0.04, z - 0.004],
        [eye[0] + s * 0.04, eye[1] + 0.045, z - 0.012],
      ],
      0.0035,
      () => head,
      () => dark,
      { segments: 5 },
    );
  }
  // Ears with a pink lining.
  const ear = [];
  for (let k = 0; k <= 6; k++) {
    const t = k / 6;
    ear.push({
      p: [s * lerp(0.06, 0.075, t), lerp(2.18, 2.34, t), lerp(1.02, 0.99, t)],
      rx: lerp(0.035, 0.004, t ** 1.2),
      ryTop: lerp(0.026, 0.004, t),
      ryBottom: lerp(0.018, 0.003, t),
      w: head,
    });
  }
  tube(coatMaterial, ear, {
    segments: 14,
    side: [1, 0, 0],
    color: (t, a) => (Math.sin(a) > 0.3 && t > 0.15 && t < 0.85 ? blush : coat),
  });
  // Nostrils.
  tube(eyeMaterial, [
    { p: [s * 0.032, 1.852, 1.57], rx: 0.012, ryTop: 0.018, ryBottom: 0.018, w: head },
    { p: [s * 0.036, 1.852, 1.585], rx: 0.012, ryTop: 0.018, ryBottom: 0.018, w: head },
  ], { segments: 10, color: () => srgb(0x7a4258) });
}
// Mouth line.
lock(eyeMaterial, [[-0.05, 1.81, 1.5], [0, 1.8, 1.565], [0.05, 1.81, 1.5]], 0.005, () => head, () => srgb(0xa86a80), { taper: 1, segments: 6 });

// The spiral horn: a tapering cone with a helical ridge.
{
  const base = new Vector3(0, 2.17, 1.12);
  const axis = new Vector3(0, 0.82, 0.57).normalize();
  const rings = [];
  for (let i = 0; i <= 36; i++) {
    const t = i / 36;
    const r = lerp(0.048, 0.003, t ** 0.9);
    rings.push({
      p: base.clone().addScaledVector(axis, t * 0.46).toArray(),
      rx: r,
      ryTop: r,
      ryBottom: r,
      w: head,
      scale: (a) => 1 + 0.2 * Math.max(0, Math.sin(a * 2 + t * 34)),
    });
  }
  tube(goldMaterial, rings, {
    segments: 24,
    side: [1, 0, 0],
    color: (t) => gold.clone().lerp(paleGold, smoothstep(t, 0.4, 1)),
  });
}

// ---------------------------------------------------------------- Legs
function legChain(x, joints, bones, { root }) {
  // joints: [y, z, radius]; each joint blends the two bones meeting there.
  const rings = [];
  joints.forEach(([y, z, r, w]) => rings.push({ p: [x, y, z], rx: r, ryTop: r * 1.05, ryBottom: r, w }));
  tube(coatMaterial, rings, {
    segments: 20,
    caps: [true, false],
    side: [1, 0, 0],
    color: (t, a, p) => coatColor(p, 0).lerp(blush, smoothstep(t, 0.82, 1) * 0.35),
  });
  void bones;
  void root;
}
for (const { side, s } of legs) {
  const F = (n) => `Front${n}${side}`,
    H = (n) => `Hind${n}${side}`;
  const fx = 0.15 * s,
    hx = 0.16 * s;
  legChain(
    fx,
    [
      [1.42, 0.47, 0.07, { Chest: 1 }],
      [1.3, 0.49, 0.115, { Chest: 0.5, [F('Upper')]: 0.5 }],
      [1.14, 0.51, 0.125, { [F('Upper')]: 1 }],
      [1.0, 0.52, 0.11, { [F('Upper')]: 0.5, [F('Forearm')]: 0.5 }],
      [0.8, 0.535, 0.085, { [F('Forearm')]: 1 }],
      [0.6, 0.55, 0.066, { [F('Forearm')]: 0.5, [F('Cannon')]: 0.5 }],
      [0.42, 0.552, 0.05, { [F('Cannon')]: 1 }],
      [0.24, 0.556, 0.058, { [F('Cannon')]: 0.5, [F('Pastern')]: 0.5 }],
      [0.16, 0.572, 0.046, { [F('Pastern')]: 1 }],
      [0.1, 0.59, 0.05, { [F('Pastern')]: 0.3, [F('Hoof')]: 0.7 }],
    ],
    F,
    { root: 'Chest' },
  );
  legChain(
    hx,
    [
      [1.42, -0.64, 0.08, { Hips: 1 }],
      [1.3, -0.62, 0.14, { Hips: 0.5, [H('Upper')]: 0.5 }],
      [1.12, -0.56, 0.15, { [H('Upper')]: 1 }],
      [0.94, -0.48, 0.12, { [H('Upper')]: 0.5, [H('Gaskin')]: 0.5 }],
      [0.76, -0.58, 0.086, { [H('Gaskin')]: 1 }],
      [0.6, -0.69, 0.066, { [H('Gaskin')]: 0.5, [H('Cannon')]: 0.5 }],
      [0.42, -0.68, 0.05, { [H('Cannon')]: 1 }],
      [0.24, -0.665, 0.057, { [H('Cannon')]: 0.5, [H('Pastern')]: 0.5 }],
      [0.16, -0.645, 0.046, { [H('Pastern')]: 1 }],
      [0.1, -0.628, 0.05, { [H('Pastern')]: 0.3, [H('Hoof')]: 0.7 }],
    ],
    H,
    { root: 'Hips' },
  );
  // Golden hooves and a tuft of white feathering above each.
  for (const [x, z, bone, pastern] of [
    [fx, 0.59, F('Hoof'), F('Pastern')],
    [hx, -0.628, H('Hoof'), H('Pastern')],
  ]) {
    tube(goldMaterial, [
      { p: [x, 0.11, z], rx: 0.05, w: { [bone]: 1 } },
      { p: [x, 0.05, z + 0.012], rx: 0.062, w: { [bone]: 1 } },
      { p: [x, 0.0, z + 0.02], rx: 0.07, ryTop: 0.078, ryBottom: 0.066, w: { [bone]: 1 } },
    ], { segments: 20, color: (t) => gold.clone().lerp(paleGold, t * 0.3) });
    for (let k = 0; k < 9; k++) {
      const a = (k / 9) * TAU;
      lock(
        hairMaterial,
        [
          [x + Math.cos(a) * 0.045, 0.2, z + Math.sin(a) * 0.045],
          [x + Math.cos(a) * 0.065, 0.14, z + Math.sin(a) * 0.065],
          [x + Math.cos(a) * 0.072, 0.1, z + Math.sin(a) * 0.072],
        ],
        0.02,
        () => ({ [pastern]: 1 }),
        () => srgb(0xffffff),
        { segments: 6 },
      );
    }
  }
}

// ---------------------------------------------------------------- Mane, forelock and tail
const neckCrest = [
  [0, 2.17, 0.97],
  [0, 2.06, 0.9],
  [0, 1.95, 0.82],
  [0, 1.82, 0.73],
  [0, 1.69, 0.63],
  [0, 1.6, 0.53],
];
const neckWeights = (y) =>
  y > 2.02 ? { Head: 0.6, Neck2: 0.4 } : y > 1.86 ? { Neck2: 1 } : y > 1.72 ? { Neck2: 0.5, Neck1: 0.5 } : { Neck1: 1 };
for (let i = 0; i < 26; i++) {
  const t = i / 25;
  const root = catmull(neckCrest, t);
  const s = i % 2 ? 1 : -1;
  const length = lerp(0.24, 0.34, Math.sin(t * Math.PI)) * (0.85 + hash(i) * 0.3);
  const band = rainbow[Math.min(5, Math.floor(t * 6))];
  const next = rainbow[Math.min(5, Math.floor(t * 6) + 1)];
  lock(
    hairMaterial,
    [
      root.toArray(),
      [root.x + s * 0.06, root.y + 0.02, root.z - 0.04],
      [root.x + s * 0.12, root.y - length * 0.45, root.z - 0.08],
      [root.x + s * 0.14, root.y - length, root.z - 0.04 + hash(i, 3) * 0.04],
    ],
    0.034,
    () => neckWeights(root.y),
    (u) => band.clone().lerp(next, u * 0.35).lerp(srgb(0xffffff), 0.08),
    { segments: 8, taper: 0.2 },
  );
}
for (let i = 0; i < 5; i++) {
  const s = (i - 2) * 0.022;
  lock(
    hairMaterial,
    [
      [s, 2.19, 1.01],
      [s * 1.4, 2.22, 1.08],
      [s * 2, 2.17, 1.16],
      [s * 2.4, 2.12, 1.2],
    ],
    0.026,
    () => head,
    () => rainbow[i % 6].clone().lerp(srgb(0xffffff), 0.1),
    { segments: 8, taper: 0.25 },
  );
}
for (let i = 0; i < 18; i++) {
  const a = (i / 18) * TAU;
  const spread = 0.05 + hash(i, 7) * 0.05;
  const x = Math.cos(a) * spread,
    yOff = Math.sin(a) * 0.03;
  lock(
    hairMaterial,
    [
      [x * 0.5, 1.47 + yOff, -1.0],
      [x, 1.42 + yOff, -1.14],
      [x * 1.5, 1.2 + yOff, -1.24],
      [x * 2.2, 0.92, -1.26 + hash(i, 2) * 0.06],
      [x * 2.6, 0.7 + hash(i) * 0.08, -1.2],
    ],
    0.04,
    (t) => {
      if (t < 0.3) return { Tail1: 1 - t / 0.3, Tail2: t / 0.3 };
      if (t < 0.65) return { Tail2: 1 - (t - 0.3) / 0.35, Tail3: (t - 0.3) / 0.35 };
      return { Tail3: 1 };
    },
    (u) => rainbow[i % 6].clone().lerp(rainbow[(i + 1) % 6], u * 0.4),
    { segments: 8, taper: 0.15 },
  );
}

// ---------------------------------------------------------------- Saddle and bridle
// A draped patch over the torso between two angles and two z values.
function drape(material, z0, z1, a0, a1, offset, color, weights) {
  const rows = 12,
    cols = 22;
  const positions = [],
    colors = [],
    skinIndex = [],
    skinWeight = [],
    indices = [];
  for (let i = 0; i <= rows; i++) {
    for (let j = 0; j <= cols; j++) {
      const u = i / rows,
        v = j / cols;
      const z = lerp(z0, z1, u);
      const p = torsoPoint(z, lerp(a0, a1, v), offset(u, v));
      positions.push(p.x, p.y, p.z);
      const c = color(u, v);
      colors.push(c.r, c.g, c.b);
      const w = Object.entries(weights(z));
      for (let k = 0; k < 4; k++) {
        skinIndex.push(w[k] ? boneIndex.get(w[k][0]) : 0);
        skinWeight.push(w[k] ? w[k][1] : 0);
      }
      if (i < rows && j < cols) {
        const a = i * (cols + 1) + j;
        indices.push(a, a + 1, a + cols + 1, a + 1, a + cols + 2, a + cols + 1);
      }
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
  geometry.setAttribute('skinIndex', new Uint16BufferAttribute(skinIndex, 4));
  geometry.setAttribute('skinWeight', new Float32BufferAttribute(skinWeight, 4));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  if (!geometryByMaterial.has(material)) geometryByMaterial.set(material, []);
  geometryByMaterial.get(material).push(geometry);
}
const saddleWeights = (z) => torsoWeights(z);
// Blanket in violet with a gold border, then the pink seat with a raised pommel and cantle.
drape(
  tackMaterial,
  -0.34,
  0.2,
  0.35,
  Math.PI - 0.35,
  () => 0.014,
  (u, v) => {
    const edge = Math.min(u, 1 - u, v * 1.6, (1 - v) * 1.6);
    return edge < 0.07 ? gold : srgb(0x7a4fc4).lerp(srgb(0x9d74e0), 0.3 * Math.sin(u * 20) ** 2);
  },
  saddleWeights,
);
drape(
  tackMaterial,
  -0.26,
  0.13,
  0.75,
  Math.PI - 0.75,
  (u, v) => 0.035 + 0.11 * smoothstep(1 - u, 0.78, 1) * Math.sin(v * Math.PI) + 0.07 * smoothstep(u, 0.82, 1) * Math.sin(v * Math.PI),
  (u, v) => (Math.min(u, 1 - u, v, 1 - v) < 0.06 ? gold : srgb(0xe0559c).lerp(srgb(0xf07ab4), 0.4 * v * (1 - v) * 4)),
  saddleWeights,
);
// Girth strap, stirrup leathers and golden stirrups.
for (const s of [-1, 1]) {
  const top = torsoPoint(-0.05, s > 0 ? 0.55 : Math.PI - 0.55, 0.03);
  const strap = [
    top.toArray(),
    [s * 0.31, 1.42, -0.04],
    [s * 0.33, 1.25, -0.03],
    [s * 0.34, 1.1, -0.02],
  ];
  lock(tackMaterial, strap, 0.012, () => ({ Spine: 1 }), () => srgb(0x5b3a2a), { taper: 1, segments: 6 });
  const ring = [];
  for (let k = 0; k <= 12; k++) {
    const a = (k / 12) * TAU;
    ring.push([s * 0.34 + Math.cos(a) * 0.004, 1.06 + Math.sin(a) * 0.045, -0.02 + Math.cos(a) * 0.05]);
  }
  lock(goldMaterial, ring, 0.011, () => ({ Spine: 1 }), () => gold, { taper: 1, segments: 6 });
}
{
  const girth = [];
  for (let k = 0; k <= 10; k++) girth.push(torsoPoint(0.02, -0.25 - (k / 10) * (Math.PI - 0.5), 0.012).toArray());
  lock(tackMaterial, girth, 0.022, () => ({ Spine: 1 }), () => srgb(0xc04a8a), { taper: 1, segments: 6 });
}
// Bridle: noseband, cheek straps and reins up to the rider's hands.
for (const [ring, index] of [
  [5, 'nose'],
  [1, 'crown'],
]) {
  const [p, rx, top, bottom] = headRings[ring];
  const loop = [];
  for (let k = 0; k <= 16; k++) {
    const a = (k / 16) * TAU;
    loop.push([Math.cos(a) * (rx + 0.008), p[1] + Math.sin(a) * ((Math.sin(a) > 0 ? top : bottom) + 0.008), p[2]]);
  }
  void index;
  lock(tackMaterial, loop, 0.009, () => head, () => srgb(0xc04a8a), { taper: 1, segments: 6 });
}
for (const s of [-1, 1]) {
  lock(
    tackMaterial,
    [
      [s * 0.11, 2.12, 1.05],
      [s * 0.112, 2.0, 1.26],
      [s * 0.09, 1.9, 1.45],
    ],
    0.008,
    () => head,
    () => srgb(0xc04a8a),
    { taper: 1, segments: 6 },
  );
  tube(goldMaterial, [
    { p: [s * 0.08, 1.88, 1.47], rx: 0.016, w: head },
    { p: [s * 0.095, 1.88, 1.47], rx: 0.016, w: head },
  ], { segments: 10, color: () => gold });
  lock(
    tackMaterial,
    [
      [s * 0.095, 1.88, 1.46],
      [s * 0.13, 1.8, 1.2],
      [s * 0.14, 1.72, 0.9],
      [s * 0.13, 1.78, 0.56],
    ],
    0.008,
    (t) => (t < 0.35 ? { Head: 1 - t / 0.35, Neck2: t / 0.35 } : t < 0.7 ? { Neck2: 1 - (t - 0.35) / 0.35, Chest: (t - 0.35) / 0.35 } : { Chest: 1 }),
    () => srgb(0x8a3a6a),
    { taper: 1, segments: 6 },
  );
}

// ---------------------------------------------------------------- Assemble
const materials = [],
  merged = [];
for (const [material, geometries] of geometryByMaterial) {
  const geometry = mergeGeometries(geometries);
  if (!geometry) throw new Error(`Could not merge ${material.name}`);
  materials.push(material);
  merged.push(geometry);
}
const bodyGeometry = mergeGeometries(merged, true);
bodyGeometry.computeBoundingBox();
bodyGeometry.computeBoundingSphere();

const bones = boneLayout.map(([name]) => {
  const bone = new Bone();
  bone.name = name;
  return bone;
});
boneLayout.forEach(([name, parent], i) => {
  const world = boneWorld.get(name).clone();
  if (parent) {
    world.sub(boneWorld.get(parent));
    bones[boneIndex.get(parent)].add(bones[i]);
  }
  bones[i].position.copy(world);
});
// The horn carries an anchor for the tape patch when the unicorn hits a tree.
const hornAnchor = new Object3D();
hornAnchor.name = 'Horn anchor';
hornAnchor.position.copy(new Vector3(0, 2.29, 1.2).sub(boneWorld.get('Head')));
bones[boneIndex.get('Head')].add(hornAnchor);

const model = new Group();
model.name = 'Unicorn';
const mesh = new SkinnedMesh(bodyGeometry, materials);
mesh.name = 'Unicorn body';
model.add(bones[0], mesh);
model.updateMatrixWorld(true);
mesh.bind(new Skeleton(bones));

// ---------------------------------------------------------------- Animations
function clip(name, duration, frames, pose) {
  const times = Array.from({ length: frames + 1 }, (_, i) => (i / frames) * duration);
  const rotations = new Map();
  for (const t of times) {
    const rotate = pose((t / duration) * TAU);
    for (const [bone, euler] of Object.entries(rotate)) {
      if (!boneIndex.has(bone)) throw new Error(`Unknown bone ${bone}`);
      const q = new Quaternion().setFromEuler(new Euler(...euler, 'XYZ'));
      if (!rotations.has(bone)) rotations.set(bone, []);
      rotations.get(bone).push(...q.toArray());
    }
  }
  const tracks = [...rotations].map(([bone, values]) => new QuaternionKeyframeTrack(`${bone}.quaternion`, times, values));
  return new AnimationClip(name, duration, tracks);
}
const swing = (phase) => Math.sin(phase);
const lift = (phase, shift = 0) => Math.max(0, Math.sin(phase + shift));

// One leg through a stride. Positive x rotation swings the lower end backwards.
function frontLeg(rotate, side, phase, reach, fold) {
  rotate[`FrontUpper${side}`] = [-reach * swing(phase), 0, 0];
  rotate[`FrontForearm${side}`] = [-0.2 * reach * swing(phase) - 0.15 * fold * lift(phase, 0.9), 0, 0];
  rotate[`FrontCannon${side}`] = [1.35 * fold * lift(phase, 0.5), 0, 0];
  rotate[`FrontPastern${side}`] = [0.6 * fold * lift(phase, 0.3) - 0.18 * Math.max(0, -Math.sin(phase)), 0, 0];
  rotate[`FrontHoof${side}`] = [0.3 * fold * lift(phase, 0.2), 0, 0];
}
function hindLeg(rotate, side, phase, reach, fold) {
  rotate[`HindUpper${side}`] = [-reach * swing(phase), 0, 0];
  rotate[`HindGaskin${side}`] = [0.55 * fold * lift(phase, 0.6), 0, 0];
  rotate[`HindCannon${side}`] = [-0.85 * fold * lift(phase, 0.45) + 0.12 * fold * Math.max(0, -Math.sin(phase)), 0, 0];
  rotate[`HindPastern${side}`] = [0.55 * fold * lift(phase, 0.3), 0, 0];
  rotate[`HindHoof${side}`] = [0.25 * fold * lift(phase, 0.2), 0, 0];
}

const idle = clip('Idle', 4, 48, (phase) => {
  const rotate = {};
  const breath = Math.sin(phase);
  rotate.Chest = [0.01 * breath, 0, 0];
  rotate.Neck1 = [0.03 * Math.sin(phase + 0.5), 0.03 * Math.sin(phase * 0.5), 0];
  rotate.Neck2 = [0.02 * Math.sin(phase + 1), 0, 0];
  rotate.Head = [0.05 * Math.sin(phase * 2 + 0.3), 0.06 * Math.sin(phase), 0];
  rotate.Tail1 = [-0.1, 0.18 * Math.sin(phase * 2), 0];
  rotate.Tail2 = [0.05, 0.22 * Math.sin(phase * 2 - 0.6), 0];
  rotate.Tail3 = [0.05, 0.25 * Math.sin(phase * 2 - 1.2), 0];
  for (const { side } of legs) {
    frontLeg(rotate, side, 0, 0, 0);
    hindLeg(rotate, side, 0, 0, 0);
  }
  // Rest one hind leg on its toe, as horses do.
  rotate.HindCannonR = [-0.08, 0, 0];
  rotate.HindPasternR = [0.35, 0, 0];
  rotate.HindHoofR = [0.3, 0, 0];
  return rotate;
});

// Four-beat walk: left hind, left fore, right hind, right fore.
const walk = clip('Walk', 1.2, 48, (phase) => {
  const rotate = {};
  frontLeg(rotate, 'L', phase + TAU * 0.25, 0.32, 0.7);
  frontLeg(rotate, 'R', phase + TAU * 0.75, 0.32, 0.7);
  hindLeg(rotate, 'L', phase, 0.28, 0.7);
  hindLeg(rotate, 'R', phase + TAU * 0.5, 0.28, 0.7);
  rotate.Spine = [0, 0.02 * Math.sin(phase), 0];
  rotate.Neck1 = [0.05 * Math.sin(phase * 2), 0, 0];
  rotate.Head = [-0.04 * Math.sin(phase * 2 + 0.4), 0, 0];
  rotate.Tail1 = [-0.15, 0.1 * Math.sin(phase), 0];
  rotate.Tail2 = [0.05, 0.12 * Math.sin(phase - 0.6), 0];
  rotate.Tail3 = [0.05, 0.14 * Math.sin(phase - 1.2), 0];
  return rotate;
});

// Transverse gallop: right hind, left hind, right fore, left fore, then a moment of suspension.
const gallop = clip('Gallop', 0.62, 48, (phase) => {
  const rotate = {};
  hindLeg(rotate, 'R', phase, 0.62, 1);
  hindLeg(rotate, 'L', phase - TAU * 0.12, 0.62, 1);
  frontLeg(rotate, 'R', phase - TAU * 0.42, 0.75, 1);
  frontLeg(rotate, 'L', phase - TAU * 0.52, 0.75, 1);
  // The back flexes and the neck pumps once per stride.
  rotate.Spine = [0.06 * Math.sin(phase + 0.8), 0, 0];
  rotate.Chest = [-0.05 * Math.sin(phase + 0.8), 0, 0];
  rotate.Neck1 = [0.12 * Math.sin(phase - 0.6) - 0.08, 0, 0];
  rotate.Neck2 = [0.06 * Math.sin(phase - 0.9), 0, 0];
  rotate.Head = [-0.1 * Math.sin(phase - 1.1) + 0.05, 0, 0];
  rotate.Tail1 = [-0.75 + 0.1 * Math.sin(phase), 0.06 * Math.sin(phase * 2), 0];
  rotate.Tail2 = [-0.25 + 0.12 * Math.sin(phase - 0.7), 0.08 * Math.sin(phase * 2 - 0.5), 0];
  rotate.Tail3 = [-0.15 + 0.15 * Math.sin(phase - 1.4), 0.1 * Math.sin(phase * 2 - 1), 0];
  return rotate;
});

// ---------------------------------------------------------------- Export
globalThis.FileReader ??= class FileReader {
  async readAsArrayBuffer(blob) {
    this.result = await blob.arrayBuffer();
    this.onloadend?.();
  }
};
const binary = await new GLTFExporter().parseAsync(model, { binary: true, animations: [idle, walk, gallop] });
const glb = Buffer.from(binary);
await writeFile(new URL('../assets/unicorn.glb', import.meta.url), glb);
const box = bodyGeometry.boundingBox;
console.log(
  `Unicorn GLB written (${Math.round(glb.length / 1024)} KiB, ${bodyGeometry.getAttribute('position').count} vertices, ` +
    `${bones.length} bones, height ${box.max.y.toFixed(2)} m, length ${(box.max.z - box.min.z).toFixed(2)} m, clips: Idle, Walk, Gallop).`,
);
