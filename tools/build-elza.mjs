// Builds assets/elza.glb: a rigged, full-body ICE QUEEN driver that Mato turns into for seven seconds during
// a race (the ice-queen ability). She is an original character in the familiar archetype: a young woman with
// platinum hair swept up off the forehead and gathered into a loose, voluminous side braid over her left
// shoulder, fair skin, blue eyes, lilac eye shadow and light pink lips; an ice-blue gown with a crystal-sequin
// sweetheart bodice, a sheer organza yoke and long sheer sleeves with pointed cuffs, a floor-length A-line
// skirt with a slit on her left, a long sheer cape with snowflakes fastened across the shoulder blades, and
// pale ice slippers. Nothing is taken from a photo: the face is sculpted and painted procedurally.
// It is a drop-in driver model (like assets/mato.glb): the same 54-bone skeleton, the same Idle, Walk and Ride
// clips, node names `Driver` / `Driver body`, and the `Face and hair (photo)` material for everything the
// helmet would hide (face, ears, the swept-back hair); the braid uses its own material and stays visible.
// The figure is designed in driver-2's frame and scaled uniformly by BODY_SCALE.
// Skirt: below the hips the front follows the thighs (and lower down the shins) and the back the hips, the
// left half the left leg and the right half the right leg, so it drapes over the lap on the scooter.
// Cape: its top is skinned to the Chest, the rest to `HeadEnd` (a leaf bone nothing else uses). Every clip keys
// HeadEnd so that the cape follows the hips when she stands or walks, and streams back over the pillion seat
// and flutters when she rides.
// With --cartoon it writes assets/elza-cartoon.glb instead: yellow skin, big cartoon eyes, three-fingered
// hands, the same platinum braid, gown and cape.
// Run with: node tools/build-elza.mjs && node tools/build-elza.mjs --cartoon
import { writeFile } from 'node:fs/promises';
import { deflateSync } from 'node:zlib';
import {
  AnimationClip,
  Bone,
  BufferGeometry,
  CatmullRomCurve3,
  Color,
  DoubleSide,
  Euler,
  Float32BufferAttribute,
  Group,
  MathUtils,
  Matrix4,
  MeshStandardMaterial,
  Quaternion,
  QuaternionKeyframeTrack,
  RepeatWrapping,
  SRGBColorSpace,
  Skeleton,
  SkinnedMesh,
  Texture,
  Uint16BufferAttribute,
  Uint8BufferAttribute,
  Vector3,
  VectorKeyframeTrack,
} from 'three';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const { lerp, clamp, smoothstep } = MathUtils;
const TAU = Math.PI * 2;
const gaussian = (value, spread) => Math.exp(-((value / spread) ** 2));
const gauss2 = (dx, dy, sx, sy) => Math.exp(-((dx / sx) ** 2) - (dy / sy) ** 2);
const srgb = (r, g, b) => new Color().setRGB(r / 255, g / 255, b / 255, SRGBColorSpace);
// Deterministic hash noise so every build produces the same file.
const hash = (x, y = 0) => {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return s - Math.floor(s);
};
function valueNoise(x, y) {
  const xi = Math.floor(x),
    yi = Math.floor(y),
    xf = x - xi,
    yf = y - yi;
  const u = xf * xf * (3 - 2 * xf),
    v = yf * yf * (3 - 2 * yf);
  return lerp(lerp(hash(xi, yi), hash(xi + 1, yi), u), lerp(hash(xi, yi + 1), hash(xi + 1, yi + 1), u), v);
}

// ---------------------------------------------------------------- PNG out
const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(bytes) {
  let c = 0xffffffff;
  for (const byte of bytes) c = crcTable[(c ^ byte) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function encodePng(width, height, rgba) {
  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    // Up filter compresses the smooth texture noticeably better than no filter.
    raw[y * (stride + 1)] = 2;
    for (let i = 0; i < stride; i++) {
      const above = y > 0 ? rgba[(y - 1) * stride + i] : 0;
      raw[y * (stride + 1) + 1 + i] = (rgba[y * stride + i] - above) & 255;
    }
  }
  const chunk = (type, data) => {
    const head = Buffer.alloc(8);
    head.writeUInt32BE(data.length, 0);
    head.write(type, 4, 'ascii');
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), data])), 0);
    return Buffer.concat([head, data, crc]);
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  header[9] = 6;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}
function hash3(x, y, z) {
  const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453;
  return s - Math.floor(s);
}
function valueNoise3(x, y, z) {
  const xi = Math.floor(x),
    yi = Math.floor(y),
    zi = Math.floor(z);
  const f = (t) => t * t * (3 - 2 * t);
  const u = f(x - xi),
    v = f(y - yi),
    w = f(z - zi);
  const plane = (zz) =>
    lerp(
      lerp(hash3(xi, yi, zz), hash3(xi + 1, yi, zz), u),
      lerp(hash3(xi, yi + 1, zz), hash3(xi + 1, yi + 1, zz), u),
      v,
    );
  return lerp(plane(zi), plane(zi + 1), w);
}

// ---------------------------------------------------------------- Skeleton (bind pose, metres, +Z forward)
// Person's left is +X. Bones carry no rest rotation, so animation rotations act in model axes.
// Every finger has two bones so hands can grip the handlebar, wave or point.
// Same layout as driver-2 (design space); everything is scaled by BODY_SCALE when the bones are created.
const BODY_SCALE = 0.96;
const boneLayout = [
  ['Hips', null, [0, 0.98, 0]],
  ['Spine', 'Hips', [0, 1.1, -0.006]],
  ['Chest', 'Spine', [0, 1.28, -0.014]],
  ['Neck', 'Chest', [0, 1.49, -0.022]],
  ['Head', 'Neck', [0, 1.572, -0.01]],
  ['HeadEnd', 'Head', [0, 1.775, 0.0]],
];
const KNUCKLE_Y = 0.794,
  HAND_Z = -0.014;
// name, z offset across the palm, length
const FINGERS = [
  ['Index', 0.02, 0.074],
  ['Middle', 0.002, 0.082],
  ['Ring', -0.016, 0.077],
  ['Little', -0.032, 0.062],
];
for (const [side, s] of [
  ['Left', 1],
  ['Right', -1],
]) {
  boneLayout.push(
    [`${side}Shoulder`, 'Chest', [s * 0.042, 1.462, -0.022]],
    [`${side}UpperArm`, `${side}Shoulder`, [s * 0.19, 1.445, -0.026]],
    [`${side}LowerArm`, `${side}UpperArm`, [s * 0.236, 1.15, -0.046]],
    [`${side}Hand`, `${side}LowerArm`, [s * 0.262, 0.886, -0.02]],
  );
  for (const [name, z, length] of FINGERS) {
    boneLayout.push(
      [`${side}${name}1`, `${side}Hand`, [s * 0.267, KNUCKLE_Y, HAND_Z + z]],
      [`${side}${name}2`, `${side}${name}1`, [s * 0.267, KNUCKLE_Y - length * 0.5, HAND_Z + z]],
      [`${side}${name}End`, `${side}${name}2`, [s * 0.267, KNUCKLE_Y - length, HAND_Z + z]],
    );
  }
  boneLayout.push(
    [`${side}Thumb1`, `${side}Hand`, [s * 0.257, 0.862, 0.004]],
    [`${side}Thumb2`, `${side}Thumb1`, [s * 0.25, 0.822, 0.03]],
    [`${side}ThumbEnd`, `${side}Thumb2`, [s * 0.247, 0.787, 0.04]],
    [`${side}UpperLeg`, 'Hips', [s * 0.092, 0.94, 0.0]],
    [`${side}LowerLeg`, `${side}UpperLeg`, [s * 0.097, 0.515, 0.012]],
    [`${side}Foot`, `${side}LowerLeg`, [s * 0.1, 0.09, -0.02]],
    [`${side}Toes`, `${side}Foot`, [s * 0.104, 0.028, 0.12]],
    [`${side}ToesEnd`, `${side}Toes`, [s * 0.104, 0.025, 0.215]],
  );
}
const boneIndex = new Map(boneLayout.map(([name], i) => [name, i]));
const boneWorld = new Map(boneLayout.map(([name, , p]) => [name, new Vector3(...p)]));

// ---------------------------------------------------------------- Geometry builder
const geometryByMaterial = new Map();
function normalizeWeights(weights) {
  const entries = Object.entries(weights)
    .filter(([, w]) => w > 1e-4)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 4);
  const total = entries.reduce((sum, [, w]) => sum + w, 0);
  const index = [0, 0, 0, 0],
    weight = [0, 0, 0, 0];
  entries.forEach(([name, w], i) => {
    if (!boneIndex.has(name)) throw new Error(`Unknown bone ${name}`);
    index[i] = boneIndex.get(name);
    weight[i] = w / total;
  });
  return { index, weight };
}
function mixWeights(a, b, t) {
  const out = {};
  for (const [k, v] of Object.entries(a)) out[k] = (out[k] ?? 0) + v * (1 - t);
  for (const [k, v] of Object.entries(b)) out[k] = (out[k] ?? 0) + v * t;
  return out;
}
function addGeometry(material, geometry) {
  const list = geometryByMaterial.get(material) ?? [];
  list.push(geometry);
  geometryByMaterial.set(material, list);
}
/** Grid surface; point(u, v) returns { p, c, uv?, w }. Columns wrap when `wrap` is set. */
function surface(material, rows, columns, point, { wrap = true, flip = false } = {}) {
  const positions = [],
    colors = [],
    uvs = [],
    skinIndex = [],
    skinWeight = [],
    indices = [];
  for (let row = 0; row <= rows; row++) {
    for (let col = 0; col <= columns; col++) {
      const { p, c, uv = [0, 0], w } = point(row / rows, col / columns);
      positions.push(...p);
      colors.push(...[c.r, c.g, c.b].map((x) => Math.round(clamp(x, 0, 1) * 65535)));
      uvs.push(...uv);
      const { index, weight } = normalizeWeights(w);
      skinIndex.push(...index);
      // 16-bit normalized weights that sum to exactly one.
      const units = weight.map((x) => Math.round(x * 65535));
      units[0] += 65535 - units.reduce((sum, x) => sum + x, 0);
      skinWeight.push(...units);
      if (row < rows && col < columns) {
        const a = row * (columns + 1) + col,
          b = a + 1,
          c2 = a + columns + 1,
          d = a + columns + 2;
        if (flip) indices.push(a, c2, b, b, c2, d);
        else indices.push(a, b, c2, b, d, c2);
      }
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new Uint16BufferAttribute(colors, 3, true));
  geometry.setAttribute('uv', new Float32BufferAttribute(uvs, 2));
  geometry.setAttribute('skinIndex', new Uint8BufferAttribute(skinIndex, 4));
  geometry.setAttribute('skinWeight', new Uint16BufferAttribute(skinWeight, 4, true));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  if (wrap) {
    const normals = geometry.getAttribute('normal');
    const n = new Vector3(),
      m = new Vector3();
    for (let row = 0; row <= rows; row++) {
      const first = row * (columns + 1),
        last = first + columns;
      n.fromBufferAttribute(normals, first).add(m.fromBufferAttribute(normals, last)).normalize();
      normals.setXYZ(first, n.x, n.y, n.z);
      normals.setXYZ(last, n.x, n.y, n.z);
    }
  }
  addGeometry(material, geometry);
  return geometry;
}
const superSin = (a, e) => Math.sign(Math.sin(a)) * Math.abs(Math.sin(a)) ** (2 / e);
const superCos = (a, e) => Math.sign(Math.cos(a)) * Math.abs(Math.cos(a)) ** (2 / e);
/**
 * Tube through nodes { p, rx, rz, w } (rx across the side axis, rz along `forward`).
 * Node weights are interpolated along the tube, which gives smooth joint blending.
 */
/** Evaluates the tube surface at (u along the nodes, v around), so textures can be painted to match. */
function tubeEvaluator(nodes, { forward = [0, 0, 1], shape = 2, roll = 0 } = {}) {
  const curve = new CatmullRomCurve3(
    nodes.map((n) => new Vector3(...n.p)),
    false,
    'catmullrom',
    0.5,
  );
  const fwd = new Vector3(...forward).normalize();
  return (u, v) => {
    const f = u * (nodes.length - 1);
    const i = Math.min(nodes.length - 2, Math.floor(f)),
      t = f - i;
    const ts = t * t * (3 - 2 * t);
    const a = nodes[i],
      b = nodes[i + 1];
    const rx = lerp(a.rx, b.rx, ts),
      rz = lerp(a.rz ?? a.rx, b.rz ?? b.rx, ts);
    const center = curve.getPoint(u);
    const tangent = curve.getTangent(u).normalize();
    // Nodes may carry their own facing direction `n` (the surface a hair lock lies on).
    const facing = a.n && b.n ? new Vector3(...a.n).lerp(new Vector3(...b.n), ts).normalize() : fwd;
    const normal = facing
      .clone()
      .sub(tangent.clone().multiplyScalar(facing.dot(tangent)))
      .normalize();
    const side = tangent.clone().cross(normal);
    const angle = v * TAU + roll;
    const p = center
      .clone()
      .addScaledVector(side, superSin(angle, shape) * rx)
      .addScaledVector(normal, superCos(angle, shape) * rz);
    return { p, w: mixWeights(a.w, b.w, t) };
  };
}
function tube(material, nodes, { columns = 24, segments = 6, forward = [0, 0, 1], shape = 2, color, roll = 0, uv } = {}) {
  const rows = (nodes.length - 1) * segments;
  const evaluate = tubeEvaluator(nodes, { forward, shape, roll });
  return surface(material, rows, columns, (u, v) => {
    const { p, w } = evaluate(u, v);
    const c = typeof color === 'function' ? color(u, v, p) : color;
    return { p: p.toArray(), c, uv: uv ? uv(u, v) : [0, 0], w };
  });
}
/** Ellipsoid with optional rotation (Euler) and position-dependent colour/weights. */
function blob(material, center, radii, { rotation = [0, 0, 0], color, w, rows = 14, columns = 22 }) {
  const q = new Quaternion().setFromEuler(new Euler(...rotation));
  const c0 = new Vector3(...center);
  return surface(material, rows, columns, (u, v) => {
    const polar = u * Math.PI,
      angle = v * TAU;
    const p = new Vector3(
      Math.sin(polar) * Math.sin(angle) * radii[0],
      -Math.cos(polar) * radii[1],
      Math.sin(polar) * Math.cos(angle) * radii[2],
    )
      .applyQuaternion(q)
      .add(c0);
    return {
      p: p.toArray(),
      c: typeof color === 'function' ? color(p) : color,
      w: typeof w === 'function' ? w(p) : w,
    };
  });
}
/** A thin stroke (piping, zipper, strands): a tube with a fixed radius and single colour. */
function stroke(material, points, radius, color, w, columns = 6) {
  return tube(
    material,
    points.map((p) => ({ p, rx: radius, rz: radius, w: typeof w === 'function' ? w(p) : w })),
    { columns, segments: 3, color, forward: [0, 1, 0.3] },
  );
}

// ---------------------------------------------------------------- Look (--cartoon)
const CARTOON = process.argv.includes('--cartoon');
const CARTOON_YELLOW = [255, 214, 26];
const CARTOON_EYE = 0.025;
const mixRgb = (a, b, t) => a.map((x, i) => lerp(x, b[i], clamp(t, 0, 1)));

// ---------------------------------------------------------------- Materials
// Everything on the head (face, ears, swept-back hair) is named like the other drivers' photo face, so the game
// hides it under the helmet. The braid hangs below the helmet and keeps its own material (always visible).
const faceMaterial = new MeshStandardMaterial({ name: 'Face and hair (photo)', vertexColors: true, roughness: 0.6 });
const eyeMaterial = new MeshStandardMaterial({ name: 'Face and hair (photo)', vertexColors: true, roughness: 0.2 });
const skinMaterial = new MeshStandardMaterial({ name: 'Skin', vertexColors: true, roughness: 0.58, side: DoubleSide });
const braidMaterial = new MeshStandardMaterial({ name: 'Platinum braid', vertexColors: true, roughness: 0.48, side: DoubleSide });
const bodiceMaterial = new MeshStandardMaterial({
  name: 'Crystal bodice (sequins)',
  vertexColors: true,
  roughness: 0.28,
  side: DoubleSide,
});
const skirtMaterial = new MeshStandardMaterial({
  name: 'Ice gown skirt (glitter)',
  vertexColors: true,
  roughness: 0.42,
  side: DoubleSide,
});
const sheerMaterial = new MeshStandardMaterial({
  name: 'Sheer ice sleeves and yoke',
  vertexColors: true,
  roughness: 0.35,
  transparent: true,
  side: DoubleSide,
});
const capeMaterial = new MeshStandardMaterial({
  name: 'Snowflake cape (sheer)',
  vertexColors: true,
  roughness: 0.4,
  transparent: true,
  side: DoubleSide,
});
const crystalMaterial = new MeshStandardMaterial({ name: 'Crystal trim', vertexColors: true, roughness: 0.12 });
const shoeMaterial = new MeshStandardMaterial({ name: 'Ice slippers', vertexColors: true, roughness: 0.22 });
const nailMaterial = new MeshStandardMaterial({ name: 'Nails', vertexColors: true, roughness: 0.3 });
const white = new Color(1, 1, 1);

// ---------------------------------------------------------------- Colours
const SKIN = CARTOON ? CARTOON_YELLOW : [247, 219, 205];
const skinColor = (k = 1, dr = 0, dg = 0, db = 0) => srgb((SKIN[0] + dr) * k, (SKIN[1] + dg) * k, (SKIN[2] + db) * k);
const neckTone = skinColor(0.965);
const bodyTone = skinColor(0.99);
const earTone = skinColor(0.97, 0, -6, -4);
const nailTone = srgb(246, 230, 236);
// Platinum hair: cool silvery shadows, ivory lengths and near-white highlights.
const HAIR = CARTOON
  ? { shadow: [206, 210, 222], base: [236, 234, 226], light: [250, 248, 240] }
  : { shadow: [184, 188, 202], base: [232, 228, 218], light: [252, 250, 242] };
function hairRgb(t, k = 1) {
  const c = t < 0.5 ? mixRgb(HAIR.shadow, HAIR.base, t / 0.5) : mixRgb(HAIR.base, HAIR.light, (t - 0.5) / 0.5);
  return c.map((x) => clamp(x * k, 0, 255));
}
// Ice gown: deep glacier blue in the folds, turquoise ice, pale frost.
const GOWN = { deep: [50, 118, 162], ice: [102, 182, 216], pale: [178, 222, 240], frost: [232, 247, 252] };

// ---------------------------------------------------------------- Head
const HEAD_ORIGIN = new Vector3(0, 1.636, 0.004);
// Horizontal head sections from under the chin to the crown: height, half-width, back, front.
const profile = [
  [-0.09, 0.004, -0.028, 0.03],
  [-0.085, 0.016, -0.033, 0.045],
  [-0.078, 0.026, -0.042, 0.056],
  [-0.068, 0.034, -0.052, 0.062],
  [-0.055, 0.042, -0.061, 0.066],
  [-0.03, 0.055, -0.071, 0.072],
  [-0.005, 0.063, -0.08, 0.077],
  [0.022, 0.066, -0.087, 0.079],
  [0.05, 0.067, -0.092, 0.08],
  [0.075, 0.066, -0.093, 0.077],
  [0.095, 0.061, -0.09, 0.07],
  [0.11, 0.053, -0.082, 0.059],
  [0.12, 0.041, -0.068, 0.045],
  [0.127, 0.025, -0.046, 0.027],
  [0.131, 0.01, -0.019, 0.01],
  [0.132, 0.002, -0.003, 0.002],
].map(([y, ...rest]) => [y < 0 ? y * 1.05 : y, ...rest]);
if (CARTOON) {
  // A taller, rounder cartoon head: the cranium rises and everything widens a little.
  for (const row of profile) {
    if (row[0] > 0.02) row[0] = 0.02 + (row[0] - 0.02) * 1.32;
    row[1] *= 1.12;
    row[2] *= 1.1;
    row[3] *= 1.04;
  }
}
const HEAD_BOTTOM = profile[0][0],
  HEAD_TOP = profile[profile.length - 1][0];
function headSection(y) {
  let i = profile.findIndex((row) => row[0] >= y);
  if (i < 1) i = i === 0 ? 1 : profile.length - 1;
  const from = profile[i - 1],
    to = profile[i];
  const before = profile[Math.max(0, i - 2)],
    after = profile[Math.min(profile.length - 1, i + 1)];
  const u = clamp((y - from[0]) / (to[0] - from[0]), 0, 1);
  return from.slice(1).map((value, j) => {
    const dest = to[j + 1],
      m = (dest - before[j + 1]) * 0.5,
      n = (after[j + 1] - value) * 0.5;
    return (
      (2 * u ** 3 - 3 * u * u + 1) * value +
      (u ** 3 - 2 * u * u + u) * m +
      (-2 * u ** 3 + 3 * u * u) * dest +
      (u ** 3 - u * u) * n
    );
  });
}
function segmentDistance(x, y, [ax, ay], [bx, by]) {
  const dx = bx - ax,
    dy = by - ay;
  const t = clamp(((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy), 0, 1);
  return Math.hypot(x - (ax + t * dx), y - (ay + t * dy));
}
// Facial landmarks in head space (x to her left, y up from the head origin). An original face: wide-set
// almond eyes with an upturned outer corner, high cheekbones, a small straight nose with a lifted tip, full
// lips with a pronounced bow and a narrow, softly pointed chin.
const L = {
  eye: [0.0305, 0.0215],
  brow: [0.033, 0.042],
  bridge: [0, 0.027],
  tip: [0, -0.0125],
  wing: [0.0128, -0.0165],
  cheek: [0.046, -0.004],
  mouth: [0, -0.0435],
  chin: [0, -0.091],
};
function cartoonRelief(x, y) {
  let r = 0;
  r += 0.015 * gauss2(x, y + 0.05, 0.04, 0.032);
  r += 0.022 * gauss2(x, y - 0.004, 0.0115, 0.013);
  return r;
}
function faceRelief(x, y) {
  if (CARTOON) return cartoonRelief(x, y);
  const side = Math.abs(x);
  let r = 0;
  // Slim straight nose; the tip turns up a little.
  const ridgeT = clamp((L.bridge[1] - y) / (L.bridge[1] - L.tip[1]), 0, 1);
  const overshoot = y > L.bridge[1] ? (y - L.bridge[1]) / 0.009 : y < L.tip[1] ? (L.tip[1] - y) / 0.0065 : 0;
  r += (0.003 + 0.0088 * ridgeT ** 1.35) * gaussian(x, 0.0056 + 0.0038 * ridgeT) * Math.exp(-(overshoot ** 2));
  const tipY = y - L.tip[1] - 0.001;
  r += 0.006 * gauss2(x, tipY, 0.0095, tipY < 0 ? 0.0095 : 0.0085);
  r += 0.003 * gauss2(side - L.wing[0], y - L.wing[1], 0.0068, 0.0075);
  // Upper lip, philtrum, full lips and the groove under them.
  r += 0.0042 * gauss2(x, y - (L.mouth[1] + 0.0095), 0.017, 0.006);
  r -= 0.0011 * gauss2(x, y - (L.mouth[1] + 0.0135), 0.0028, 0.0045);
  r += 0.0036 * gauss2(x, y - (L.mouth[1] + 0.004), 0.0165, 0.0035);
  r += 0.0046 * gauss2(x, y - (L.mouth[1] - 0.0052), 0.0145, 0.0042);
  r -= 0.0018 * gauss2(x, y - (L.mouth[1] + 0.0002), 0.021, 0.0014);
  r -= 0.0016 * gauss2(x, y - (L.mouth[1] - 0.0165), 0.013, 0.0038);
  r -= 0.0012 * gaussian(segmentDistance(side, y, [0.021, -0.041], [0.026, -0.048]), 0.0025);
  // Eye sockets, the eyeballs under the lids and the brow ridge.
  r -= 0.0072 * gauss2(side - L.eye[0], y - L.eye[1] - 0.002, 0.018, 0.012);
  r += 0.0034 * gauss2(side - L.eye[0], y - L.eye[1], 0.0115, 0.0062);
  r += 0.0032 * gauss2(side - L.brow[0], y - L.brow[1] + 0.002, 0.022, 0.008);
  // High cheekbones, a soft hollow below them, and a small pointed chin.
  r += 0.0085 * gauss2(side - L.cheek[0], y - L.cheek[1], 0.02, 0.015);
  r -= 0.0008 * gauss2(side - 0.05, y + 0.036, 0.014, 0.012);
  r += 0.006 * gauss2(x, y - (L.chin[1] + 0.014), 0.02, 0.013);
  r += 0.004 * gauss2(side - 0.038, y + 0.03, 0.02, 0.02);
  return r;
}
function headLocal(angle, y) {
  const [width0, back, front] = headSection(y);
  // A slightly narrower jaw than the base sculpt.
  const width = width0 * (y < -0.03 ? lerp(1, 0.97, smoothstep(-y, 0.03, 0.08)) : 1);
  const x = Math.sin(angle) * width,
    cosine = Math.cos(angle);
  const center = (front + back) * 0.5;
  let z;
  if (cosine < 0) z = center + (center - back) * cosine;
  else {
    const flatten = Math.max(0, 1 - (x / width) ** 2) ** 0.31;
    z = center + (front - center) * flatten + faceRelief(x, y) * smoothstep(cosine, 0.15, 0.78);
  }
  return new Vector3(x, y, z);
}
function headNormal(angle, y) {
  const da = 0.004,
    dy = 0.0015;
  const ta = headLocal(angle + da, y).sub(headLocal(angle - da, y));
  const ty = headLocal(angle, y + dy).sub(headLocal(angle, y - dy));
  const n = ta.cross(ty).normalize();
  return n.lengthSq() > 0 ? n : new Vector3(Math.sin(angle), 0, Math.cos(angle));
}

// Hairline height (head space) around the head; angle 0 faces forward, positive angles are her left. The hair
// is swept up and back, so the hairline is clean and high; on her right it passes above the ear, on her left
// the hair covers the ear on its way to the braid.
const hairlineRight = [
  [0, 0.087],
  [0.3, 0.085],
  [0.65, 0.074],
  [0.95, 0.052],
  [1.15, 0.026],
  [1.3, 0.004],
  [1.42, 0.03],
  [1.62, 0.043],
  [1.85, 0.006],
  [2.2, -0.045],
  [2.7, -0.064],
  [Math.PI + 0.01, -0.07],
];
const hairlineLeft = [
  [0, 0.087],
  [0.3, 0.085],
  [0.65, 0.074],
  [0.95, 0.052],
  [1.15, 0.028],
  [1.35, -0.002],
  [1.6, -0.03],
  [1.95, -0.048],
  [2.4, -0.062],
  [Math.PI + 0.01, -0.07],
];
function hairline(angle) {
  const signed = Math.atan2(Math.sin(angle), Math.cos(angle));
  const points = signed >= 0 ? hairlineLeft : hairlineRight;
  const a = Math.abs(signed);
  let i = points.findIndex(([x]) => x >= a);
  if (i < 1) i = 1;
  const [a0, y0] = points[i - 1],
    [a1, y1] = points[i];
  return lerp(y0, y1, smoothstep(a, a0, a1));
}
/** Thickness of the hair shell over the scalp: thin at the hairline, a swept-up volume over the forehead and
 * a fuller sweep over her left ear. */
function shellThickness(angle, y) {
  const a = Math.atan2(Math.sin(angle), Math.cos(angle));
  const start = hairline(angle);
  const edge = smoothstep(y - start, 0, 0.014);
  const lift = 0.017 * gaussian(a, 0.85) * smoothstep(y, start, start + 0.03) * (1 - smoothstep(y, 0.11, 0.14));
  const overEar = 0.008 * gaussian(a - 1.62, 0.32) * gaussian(y - 0.006, 0.034);
  return (0.0045 + lift + overEar + 0.003 * smoothstep(y, 0.04, 0.12)) * edge;
}
/** Shell thickness plus fine ridges along the hair flow (sections of combed-back hair). */
function shellRelief(angle, y) {
  const local = headLocal(angle, y);
  const [bearing, polar] = flowCoords(local);
  const start = hairline(angle);
  const ridge = valueNoise(bearing * 34 + 3, polar * 1.6) * 0.65 + valueNoise(bearing * 110 + 1, polar * 4) * 0.35;
  return shellThickness(angle, y) + (CARTOON ? 0.001 : 0.0022) * (ridge - 0.3) * smoothstep(y - start, 0.004, 0.02);
}
// Where the hair is gathered into the braid: low behind her left ear. The strands on the scalp texture run
// along great circles through this point (a flow field converging on the braid).
const ROOT = { angle: 2.32, y: -0.044 };
const HEAD_CENTRE = new Vector3(0, 0.02, -0.006);
const ROOT_DIR = headLocal(ROOT.angle, ROOT.y).sub(HEAD_CENTRE).normalize();
const FLOW_E1 = new Vector3(0, 1, 0).sub(ROOT_DIR.clone().multiplyScalar(ROOT_DIR.y)).normalize();
const FLOW_E2 = ROOT_DIR.clone().cross(FLOW_E1);
function flowCoords(local) {
  const d = local.clone().sub(HEAD_CENTRE).normalize();
  return [Math.atan2(d.dot(FLOW_E2), d.dot(FLOW_E1)), Math.acos(clamp(d.dot(ROOT_DIR), -1, 1))];
}

// --- Head texture: the face is painted procedurally (no photo), in a cylindrical layout.
const ATLAS_W = CARTOON ? 1024 : 2048,
  HEAD_ROWS = CARTOON ? 512 : 1024,
  ATLAS_H = HEAD_ROWS + 32;
const HAIR_UV = [0.5, (HEAD_ROWS + 16) / ATLAS_H];
const atlas = new Uint8Array(ATLAS_W * ATLAS_H * 4).fill(255);

function scalpHair(angle, y) {
  const [bearing, polar] = flowCoords(headLocal(angle, y));
  const streak =
    valueNoise(bearing * 34 + 3, polar * 1.6) * 0.5 + valueNoise(bearing * 110 + 1, polar * 4) * 0.3 + valueNoise(bearing * 300, polar * 10) * 0.2;
  return CARTOON ? hairRgb(streak > 0.5 ? 0.82 : 0.6) : hairRgb(0.34 + 0.6 * streak);
}

const EYE = { x: L.eye[0], y: L.eye[1], hw: 0.0128, up: 0.0054, down: 0.0037, tilt: 0.085 };
/** Upper and lower lid heights (relative to the eye centre) at `u` metres outward from the eye centre. */
function lids(u) {
  const k = clamp(u / EYE.hw, -1, 1);
  const s = Math.max(0, 1 - k * k);
  return [EYE.up * s ** 0.6 * (1 - 0.14 * k) + EYE.tilt * u, -EYE.down * s ** 0.8 + EYE.tilt * u * 0.5];
}
const band = (value, low, high, soft) => smoothstep(value - low, -soft, soft) * smoothstep(high - value, -soft, soft);
function paintEye(c, x, y, side, sgn) {
  const u = side - EYE.x,
    v = y - EYE.y,
    k = u / EYE.hw;
  if (Math.abs(u) > 0.026 || v < -0.014 || v > 0.016) return c;
  const [up, down] = lids(clamp(u, -EYE.hw, EYE.hw));
  const soft = 0.00028;
  // Lilac shadow on the lid, deeper towards the outer corner, then a soft crease.
  const lid = band(v, up - 0.0004, up + 0.0058 + 0.0016 * k, 0.0016) * smoothstep(1.45 - Math.abs(k), 0, 0.55);
  c = mixRgb(c, [178, 138, 180], lid * (0.2 + 0.26 * smoothstep(k, -0.6, 1)));
  const crease = gaussian(v - (up + 0.0046 + 0.0006 * (1 - k * k)), 0.0009) * smoothstep(1.25 - Math.abs(k), 0, 0.45);
  c = mixRgb(c, c.map((value) => value * 0.82), crease * 0.55);
  // The opening: sclera, iris and pupil, shaded under the upper lid.
  const inside = smoothstep(up - v, -soft, soft) * smoothstep(v - down, -soft, soft) * smoothstep(1 - Math.abs(k), -0.01, 0.05);
  if (inside > 0) {
    const lidShadow = smoothstep(up - v, 0, 0.003);
    let e = [226, 224, 228].map((value) => value * lerp(0.55, 1, lidShadow) * (1 - 0.22 * smoothstep(Math.abs(k), 0.5, 1)));
    if (k < -0.7) e = mixRgb(e, [216, 150, 152], smoothstep(-k, 0.7, 0.95) * 0.75);
    const ix = u + 0.0002,
      iy = v - 0.0003;
    const d = Math.hypot(ix, iy),
      R = 0.0056;
    if (d < R + soft) {
      const r = d / R;
      const a = Math.atan2(iy, ix);
      let iris = r < 0.55 ? mixRgb([138, 198, 238], [88, 158, 222], r / 0.55) : mixRgb([88, 158, 222], [42, 92, 150], smoothstep(r, 0.55, 1));
      iris = iris.map((value) => value * (0.84 + 0.3 * valueNoise(a * 13 + 5, r * 8)));
      iris = mixRgb(iris, [24, 50, 92], smoothstep(r, 0.84, 1) * 0.85);
      iris = mixRgb(iris, [12, 14, 22], smoothstep(0.4 - r, -0.03, 0.02));
      iris = iris.map((value) => value * lerp(0.5, 1, lidShadow));
      e = mixRgb(e, iris, smoothstep(R - d, -soft, soft));
    }
    // Catch-light at the viewer's upper left, the same for both eyes.
    const hx = x - sgn * EYE.x + 0.0017,
      hy = v - 0.0017;
    e = mixRgb(e, [255, 255, 255], smoothstep(0.00095 - Math.hypot(hx, hy), -0.0002, 0.0002) * 0.92);
    c = mixRgb(c, e, inside);
  }
  // Lash line along the upper lid, heavier at the outer corner, ending in a short winged flick.
  const th = 0.0006 + 0.0013 * smoothstep(k, -0.7, 1);
  const lash = band(v, up - 0.0001, up + th, soft) * smoothstep(1.02 - Math.abs(k), 0, 0.04);
  const w0 = EYE.hw * 0.78,
    wingLength = EYE.hw * 0.22 + 0.0048;
  const wt = (u - w0) / wingLength;
  let wing = 0;
  if (wt > 0 && wt < 1) {
    const vw = lids(w0)[0] + 0.0006 + (u - w0) * 0.52;
    wing = band(v, vw - 0.0011 * (1 - wt), vw + 0.0005 * (1 - wt), soft) * smoothstep(1 - wt, 0, 0.15);
  }
  c = mixRgb(c, [44, 32, 40], Math.max(lash, wing) * 0.95);
  // Lower lashes: a soft line on the outer two thirds.
  const lower = band(v, down - 0.0006, down + 0.0001, soft) * smoothstep(k, -0.5, 0.3) * smoothstep(1.03 - Math.abs(k), 0, 0.05);
  c = mixRgb(c, [112, 86, 96], lower * 0.55);
  // Painted upper lashes: short strokes fanning out above the outer half of the lid.
  if (k > -0.2 && k < 1.12 && v > up && v < up + 0.0024) {
    const along = (u * 1400) % 1;
    const stroke = gaussian(Math.abs(along - 0.5) - (v - up) * 60, 0.12) * smoothstep(up + 0.0024 - v, 0, 0.001);
    c = mixRgb(c, [44, 32, 40], stroke * 0.6 * smoothstep(k, -0.2, 0.4));
  }
  return c;
}
function paintBrow(c, y, side) {
  const t = (side - 0.0108) / 0.0435;
  if (t < -0.1 || t > 1.1) return c;
  const tc = clamp(t, 0, 1);
  const yb = 0.0378 + 0.0096 * Math.sin(Math.PI * tc * 0.92) - 0.0034 * tc;
  const th = lerp(0.0048, 0.0016, tc ** 0.9);
  const d = Math.abs(y - yb) / (th / 2);
  const ends = smoothstep(t, -0.06, 0.06) * smoothstep(1.05 - t, 0, 0.08);
  let a = smoothstep(1.12 - d, 0, 0.32) * ends;
  a *= (0.7 + 0.3 * valueNoise(side * 2600 + y * 1400, y * 260 - side * 300)) * lerp(0.6, 0.92, smoothstep(t, 0, 0.32));
  return mixRgb(c, [128, 100, 86], a);
}
const MOUTH_Y = L.mouth[1],
  MOUTH_W = 0.0205;
function paintLips(c, x, y) {
  const k = x / MOUTH_W;
  if (Math.abs(k) > 1.2 || Math.abs(y - MOUTH_Y) > 0.014) return c;
  const ax = Math.abs(x);
  const soft = 0.0004;
  // A closed, confident half-smile: the corners lift.
  const line = MOUTH_Y + 0.0018 * k * k - 0.0003;
  const shape = Math.max(0, 1 - k * k);
  const top = MOUTH_Y + 0.0066 * shape ** 0.55 + 0.0011 * gaussian(ax - 0.0047, 0.0028) - 0.001 * gaussian(x, 0.0016);
  const bottom = MOUTH_Y - 0.0083 * Math.max(0, 1 - (x / 0.0186) ** 2) ** 0.6;
  const fade = smoothstep(1.1 - Math.abs(k), 0, 0.12);
  let lip;
  let a;
  if (y >= line) {
    a = smoothstep(top - y, -soft, soft);
    lip = mixRgb([206, 118, 132], [190, 104, 120], smoothstep(y - line, 0, 0.004));
  } else {
    a = smoothstep(y - bottom, -soft, soft);
    lip = mixRgb([222, 136, 148], [248, 200, 206], gauss2(x - 0.002, y - (MOUTH_Y - 0.0038), 0.006, 0.0014) * 0.75);
  }
  c = mixRgb(c, lip, a * fade * 0.92);
  c = mixRgb(c, [124, 58, 70], gaussian(y - line, 0.00042) * smoothstep(1.06 - Math.abs(k), 0, 0.1) * 0.85);
  return c;
}
function paintFace(c, x, y, k) {
  const side = Math.abs(x),
    sgn = x < 0 ? -1 : 1;
  c = mixRgb(c, [238, 162, 160], 0.2 * gauss2(side - 0.046, y + 0.009, 0.017, 0.013) * k);
  c = mixRgb(c, [236, 176, 166], 0.12 * gauss2(x, y - L.tip[1], 0.008, 0.008) * k);
  c = mixRgb(c, c.map((value) => value * 0.93), 0.45 * gauss2(side - 0.055, y + 0.033, 0.012, 0.01) * k);
  // A faint dusting of freckles over the nose and the tops of the cheeks.
  const cell = 0.0034;
  const cx = Math.floor(x / cell),
    cy = Math.floor(y / cell);
  if (hash(cx * 1.3 + 0.7, cy * 2.1 + 0.3) > 0.78) {
    const fx = (cx + 0.25 + 0.5 * hash(cx, cy + 9)) * cell,
      fy = (cy + 0.25 + 0.5 * hash(cx + 4, cy)) * cell;
    const dot = smoothstep(0.00065 - Math.hypot(x - fx, y - fy), -0.0002, 0.0002);
    c = mixRgb(c, [218, 166, 146], dot * 0.14 * gauss2(x, y + 0.002, 0.036, 0.011) * k);
  }
  c = mixRgb(c, [176, 120, 112], 0.4 * gauss2(side - 0.0066, y + 0.0188, 0.0021, 0.001) * k);
  
  c = paintBrow(c, y, side);
  c = paintEye(c, x, y, side, sgn);
  c = paintLips(c, x, y);
  return c;
}
function cartoonHeadColor(angle, y, local) {
  let color = [...CARTOON_YELLOW];
  const front = Math.cos(angle),
    x = local.x;
  if (front > 0.5) {
    // A pink, smiling mouth with a fuller lower lip and rosy cheeks.
    const smileY = -0.05 + 0.011 * (x / 0.03) ** 2;
    const lowerLip = smileY - 0.0026 - 0.0055 * Math.max(0, 1 - (x / 0.015) ** 2);
    if (Math.abs(x) < 0.015 && y < smileY && y > lowerLip) color = [236, 118, 140];
    if (Math.abs(x) < 0.027 && Math.abs(y - smileY) < 0.0026) color = [150, 46, 70];
    color = mixRgb(color, [255, 168, 60], 0.35 * gauss2(Math.abs(x) - 0.046, y + 0.02, 0.012, 0.01));
  }
  const line = hairline(angle);
  if (y > line) color = scalpHair(angle, y);
  return color;
}
for (let row = 0; row < HEAD_ROWS; row++) {
  const v = (row + 0.5) / HEAD_ROWS;
  const y = lerp(HEAD_TOP, HEAD_BOTTOM, v);
  for (let col = 0; col < ATLAS_W; col++) {
    const u = (col + 0.5) / ATLAS_W;
    const angle = (u - 0.5) * TAU;
    const local = headLocal(angle, y);
    let color;
    if (CARTOON) color = cartoonHeadColor(angle, y, local);
    else {
      const mottling = (valueNoise(angle * 160, y * 700) - 0.5) * 5 + (valueNoise(angle * 40, y * 160) - 0.5) * 4;
      color = [SKIN[0] + mottling, SKIN[1] + mottling * 0.9, SKIN[2] + mottling * 0.9];
      const front = Math.cos(angle);
      if (front > 0.15) color = paintFace(color, local.x, y, smoothstep(front, 0.15, 0.45));
      const line = hairline(angle) + (valueNoise(angle * 30, 2) - 0.5) * 0.004 + (valueNoise(angle * 140, 7) - 0.5) * 0.0015;
      const cover = smoothstep(y - line, -0.0025, 0.0035);
      if (cover > 0) color = mixRgb(color, scalpHair(angle, y), cover);
    }
    atlas.set([...color.map((c) => clamp(Math.round(c), 0, 255)), 255], (row * ATLAS_W + col) * 4);
  }
}
const atlasPng = encodePng(ATLAS_W, ATLAS_H, atlas);
if (process.env.DEBUG_DIR) await writeFile(`${process.env.DEBUG_DIR}/atlas${CARTOON ? '-cartoon' : ''}.png`, atlasPng);

// ---------------------------------------------------------------- Fabric textures (seamless tiles)
const wrapD = (d, size) => d - size * Math.round(d / size);
/** Crystal sequins on a hexagonal grid with a lattice of larger crystals, in icy blues (RGB). */
const SEQUIN_TILE = 0.05,
  SEQUIN_PX = 256;
const sequinTile = (() => {
  const pixels = new Uint8Array(SEQUIN_PX * SEQUIN_PX * 4);
  const R = 8; // sequin pitch in pixels
  const rowH = R * Math.sqrt(3) * 0.5;
  const rows = Math.round(SEQUIN_PX / rowH);
  const rowStep = SEQUIN_PX / rows;
  for (let py = 0; py < SEQUIN_PX; py++) {
    for (let px = 0; px < SEQUIN_PX; px++) {
      const acc = [0, 0, 0];
      for (let sy = 0; sy < 2; sy++) {
        for (let sx = 0; sx < 2; sx++) {
          const X = px + (sx + 0.5) / 2,
            Y = py + (sy + 0.5) / 2;
          // Nearest sequin centre.
          let best = Infinity,
            id = 0,
            dxBest = 0,
            dyBest = 0;
          const r0 = Math.floor(Y / rowStep);
          for (let rr = r0 - 1; rr <= r0 + 1; rr++) {
            const cy = (rr + 0.5) * rowStep;
            const shift = (((rr % rows) + rows) % rows) % 2 ? R / 2 : 0;
            const c0 = Math.floor((X - shift) / R);
            for (let cc = c0 - 1; cc <= c0 + 1; cc++) {
              const cx = (cc + 0.5) * R + shift;
              const dx = X - cx,
                dy = Y - cy;
              const d = Math.hypot(dx, dy);
              if (d < best) {
                best = d;
                const wr = ((rr % rows) + rows) % rows,
                  wc = ((cc % (SEQUIN_PX / R)) + SEQUIN_PX / R) % (SEQUIN_PX / R);
                id = wr * 97 + wc;
                dxBest = dx;
                dyBest = dy;
              }
            }
          }
          const r = best / (R * 0.5);
          const tone = hash(id, 3);
          let c = mixRgb([70, 150, 196], [150, 214, 240], tone);
          // A bright glint on some sequins, a highlight crescent on all of them.
          const glint = hash(id, 7) > 0.86 ? 1 : 0;
          c = mixRgb(c, [236, 250, 255], glint * 0.85 * (1 - r));
          c = mixRgb(c, [210, 240, 252], 0.5 * smoothstep(-(dxBest + dyBest) / (R * 0.5), 0.1, 0.6) * (1 - r));
          if (r > 0.86) c = mixRgb(c, [36, 84, 124], smoothstep(r, 0.86, 1.05));
          // Diagonal lattice of rhinestones.
          const lu = wrapD(X + Y, 64),
            lv = wrapD(X - Y, 64);
          const onLattice = Math.min(Math.abs(lu), Math.abs(lv));
          if (onLattice < 2.2) c = mixRgb(c, [246, 252, 255], 0.7 * smoothstep(2.2 - onLattice, 0, 1.2));
          const node = Math.hypot(wrapD(X, 64) , wrapD(Y, 64));
          if (node < 6) c = mixRgb(c, [255, 255, 255], smoothstep(6 - node, 0, 2.5));
          for (let k = 0; k < 3; k++) acc[k] += c[k];
        }
      }
      pixels.set([...acc.map((v) => Math.round(v / 4)), 255], (py * SEQUIN_PX + px) * 4);
    }
  }
  return encodePng(SEQUIN_PX, SEQUIN_PX, pixels);
})();
/** Fine glitter on a near-white ground (the skirt colour comes from vertex colours), RGB. */
const GLITTER_TILE = 0.1,
  GLITTER_PX = 256;
const glitterTile = (() => {
  const pixels = new Uint8Array(GLITTER_PX * GLITTER_PX * 4);
  const dots = Array.from({ length: 420 }, (_, i) => [hash(i, 1) * GLITTER_PX, hash(i, 2) * GLITTER_PX, 0.6 + hash(i, 3) * 1.1, hash(i, 4)]);
  const field = new Float32Array(GLITTER_PX * GLITTER_PX);
  for (const [cx, cy, r, b] of dots) {
    for (let dy = -4; dy <= 4; dy++) {
      for (let dx = -4; dx <= 4; dx++) {
        const x = ((Math.round(cx) + dx) % GLITTER_PX + GLITTER_PX) % GLITTER_PX,
          y = ((Math.round(cy) + dy) % GLITTER_PX + GLITTER_PX) % GLITTER_PX;
        const d = Math.hypot(Math.round(cx) + dx - cx, Math.round(cy) + dy - cy);
        // A small four-pointed star for the brightest grains.
        const star = b > 0.8 ? Math.max(gaussian(dx, 0.6) * gaussian(dy, 2.6), gaussian(dy, 0.6) * gaussian(dx, 2.6)) : 0;
        field[y * GLITTER_PX + x] = Math.max(field[y * GLITTER_PX + x], Math.max(gaussian(d, r), star) * (0.5 + 0.5 * b));
      }
    }
  }
  for (let y = 0; y < GLITTER_PX; y++) {
    for (let x = 0; x < GLITTER_PX; x++) {
      const sheen = 0.9 + 0.1 * valueNoise((x / GLITTER_PX) * 6, (y / GLITTER_PX) * 2);
      const f = field[y * GLITTER_PX + x];
      const c = mixRgb([226 * sheen, 236 * sheen, 242 * sheen], [255, 255, 255], f);
      pixels.set([...c.map((v) => Math.round(clamp(v, 0, 255))), 255], (y * GLITTER_PX + x) * 4);
    }
  }
  return encodePng(GLITTER_PX, GLITTER_PX, pixels);
})();
/** Sheer organza: translucent pale blue with scattered crystal dots (RGBA). */
const SHEER_TILE = 0.06,
  SHEER_PX = 128;
const sheerTile = (() => {
  const pixels = new Uint8Array(SHEER_PX * SHEER_PX * 4);
  const dots = Array.from({ length: 34 }, (_, i) => [hash(i, 11) * SHEER_PX, hash(i, 12) * SHEER_PX, 0.9 + hash(i, 13) * 0.9]);
  for (let y = 0; y < SHEER_PX; y++) {
    for (let x = 0; x < SHEER_PX; x++) {
      let f = 0;
      for (const [cx, cy, r] of dots) f = Math.max(f, gaussian(Math.hypot(wrapD(x - cx, SHEER_PX), wrapD(y - cy, SHEER_PX)), r));
      const weave = 0.94 + 0.06 * ((x + y) % 2);
      const c = mixRgb([176 * weave, 214 * weave, 240 * weave], [255, 255, 255], f);
      const alpha = lerp(CARTOON ? 90 : 58, 245, f);
      pixels.set([...c.map((v) => Math.round(v)), Math.round(alpha)], (y * SHEER_PX + x) * 4);
    }
  }
  return encodePng(SHEER_PX, SHEER_PX, pixels);
})();
/** The cape: sheer ice-blue with snowflakes of my own design (six arms with forked side branches, a hexagon
 * centre), large and small, plus fine frost dots (RGBA). */
const CAPE_TILE = 0.34,
  CAPE_PX = 512;
const capeTile = (() => {
  const pixels = new Uint8Array(CAPE_PX * CAPE_PX * 4);
  const flakes = [];
  const grid = 3;
  for (let gy = 0; gy < grid; gy++) {
    for (let gx = 0; gx < grid; gx++) {
      const i = gy * grid + gx;
      flakes.push({
        x: ((gx + 0.5 + (gy % 2) * 0.5 + (hash(i, 21) - 0.5) * 0.25) / grid) * CAPE_PX,
        y: ((gy + 0.5 + (hash(i, 22) - 0.5) * 0.25) / grid) * CAPE_PX,
        r: (hash(i, 23) > 0.5 ? 0.34 : 0.22) * (CAPE_PX / grid) * (0.85 + 0.3 * hash(i, 24)),
        turn: hash(i, 25) * Math.PI,
        style: Math.floor(hash(i, 26) * 3),
      });
      // A small flake between the big ones.
      flakes.push({
        x: ((gx + (gy % 2) * 0.5 + 0.02) / grid) * CAPE_PX,
        y: ((gy + 0.02) / grid) * CAPE_PX,
        r: 0.11 * (CAPE_PX / grid),
        turn: hash(i, 27) * Math.PI,
        style: 3,
      });
    }
  }
  /** Ink of one snowflake at offset (dx, dy) from its centre, 0..1. */
  function flakeInk(f, dx, dy) {
    const d = Math.hypot(dx, dy);
    if (d > f.r * 1.05) return 0;
    let a = Math.atan2(dy, dx) - f.turn;
    // Fold into one 30° wedge (6-fold symmetry with mirror).
    a = ((a % (Math.PI / 3)) + Math.PI / 3) % (Math.PI / 3);
    if (a > Math.PI / 6) a = Math.PI / 3 - a;
    const px = Math.cos(a) * d,
      py = Math.sin(a) * d;
    const w = Math.max(1.1, f.r * 0.045);
    let ink = 0;
    const seg = (ax, ay, bx, by, width) => {
      const dist = segmentDistance(px, py, [ax, ay], [bx, by]);
      ink = Math.max(ink, smoothstep(width - dist, -0.7, 0.7));
    };
    const R = f.r;
    seg(R * 0.08, 0, R, 0, w);
    if (f.style === 0) {
      for (const t of [0.35, 0.62]) {
        const L2 = R * (t < 0.5 ? 0.3 : 0.22);
        seg(R * t, 0, R * t + L2 * 0.6, L2 * 0.8, w * 0.85);
      }
      seg(R * 0.82, 0, R * 0.92, R * 0.1, w * 0.7);
    } else if (f.style === 1) {
      seg(R * 0.45, 0, R * 0.7, R * 0.24, w * 0.85);
      seg(R * 0.7, R * 0.24, R * 0.62, R * 0.32, w * 0.6);
      seg(R * 0.25, 0, R * 0.38, R * 0.12, w * 0.75);
    } else if (f.style === 2) {
      // Hexagon ring with forks.
      seg(R * 0.36, 0, R * 0.31, R * 0.18, w * 0.8);
      seg(R * 0.6, 0, R * 0.78, R * 0.18, w * 0.8);
      seg(R * 0.6, 0, R * 0.72, R * 0.05, w * 0.7);
    } else {
      seg(R * 0.5, 0, R * 0.7, R * 0.2, w);
    }
    // Hexagonal centre plate.
    const hex = d * Math.cos(Math.PI / 6 - a) / Math.cos(Math.PI / 6);
    if (f.style !== 3) ink = Math.max(ink, smoothstep(R * 0.12 - hex, -0.7, 0.7) * 0.85);
    // A crystal dot at each arm tip.
    ink = Math.max(ink, smoothstep(w * 1.9 - Math.hypot(px - R, py), -0.7, 0.7));
    return ink;
  }
  for (let y = 0; y < CAPE_PX; y++) {
    for (let x = 0; x < CAPE_PX; x++) {
      let ink = 0;
      for (const f of flakes) ink = Math.max(ink, flakeInk(f, wrapD(x - f.x, CAPE_PX), wrapD(y - f.y, CAPE_PX)));
      const frost = hash(x * 0.37 + 1, y * 0.71 + 2) > 0.996 ? 0.8 : 0;
      ink = Math.max(ink, frost);
      const c = mixRgb([206, 232, 248], [255, 255, 255], ink);
      const alpha = lerp(CARTOON ? 130 : 105, 245, ink);
      pixels.set([...c.map((v) => Math.round(v)), Math.round(alpha)], (y * CAPE_PX + x) * 4);
    }
  }
  return encodePng(CAPE_PX, CAPE_PX, pixels);
})();
if (process.env.DEBUG_DIR) {
  await writeFile(`${process.env.DEBUG_DIR}/sequins.png`, sequinTile);
  await writeFile(`${process.env.DEBUG_DIR}/glitter.png`, glitterTile);
  await writeFile(`${process.env.DEBUG_DIR}/sheer.png`, sheerTile);
  await writeFile(`${process.env.DEBUG_DIR}/cape.png`, capeTile);
}
const fabricUv = (angle, y, repeats, tile) => [(angle / TAU + 0.5) * repeats, -y / tile];

// ---------------------------------------------------------------- Torso: crystal bodice, sheer yoke
// Sections: height, half-width, front depth, back depth. Above the shoulders a yoke closes in to the neck.
const torsoProfile = [
  [0.895, 0.172, 0.106, 0.11],
  [0.96, 0.16, 0.098, 0.102],
  [1.05, 0.142, 0.088, 0.092],
  [1.12, 0.14, 0.09, 0.09],
  [1.2, 0.15, 0.104, 0.094],
  [1.26, 0.16, 0.122, 0.1],
  [1.31, 0.168, 0.118, 0.102],
  [1.37, 0.178, 0.102, 0.102],
  [1.44, 0.184, 0.09, 0.096],
];
function torsoSection(y) {
  let i = torsoProfile.findIndex((row) => row[0] >= y);
  if (i < 1) i = i === 0 ? 1 : torsoProfile.length - 1;
  const a = torsoProfile[i - 1],
    b = torsoProfile[i];
  const t = smoothstep(y, a[0], b[0]);
  return [lerp(a[1], b[1], t), lerp(a[2], b[2], t), lerp(a[3], b[3], t)];
}
const TORSO_SHAPE = 2.4,
  YOKE_Y = 1.44,
  YOKE_SPLIT = 0.82;
function sectionPoint(angle, y) {
  const [w, f, k] = torsoSection(y);
  const c = superCos(angle, TORSO_SHAPE);
  const x = superSin(angle, TORSO_SHAPE) * w;
  const bust = c > 0 ? 0.012 * gaussian(Math.abs(x) - 0.068, 0.045) * gaussian(y - 1.27, 0.045) * c : 0;
  return new Vector3(x, y, (c >= 0 ? c * f + bust : c * k) - 0.012);
}
const neckline = (angle) => {
  const front = ((1 + Math.cos(angle)) / 2) ** 2;
  return new Vector3(Math.sin(angle) * 0.066, 1.52 - 0.026 * front, -0.02 + Math.cos(angle) * (0.062 + 0.01 * front));
};
/** Torso surface: r in [0, 1] from the hips to the base of the neck. */
function torsoPoint(angle, r) {
  if (r <= YOKE_SPLIT) return sectionPoint(angle, lerp(torsoProfile[0][0], YOKE_Y, r / YOKE_SPLIT));
  const t = (r - YOKE_SPLIT) / (1 - YOKE_SPLIT);
  const from = sectionPoint(angle, YOKE_Y),
    to = neckline(angle);
  const p = from.clone().lerp(to, t);
  p.y = lerp(from.y, to.y, 1 - (1 - t) ** 1.7);
  return p;
}
function torsoNormal(angle, r) {
  const ta = torsoPoint(angle + 0.01, r).sub(torsoPoint(angle - 0.01, r));
  const tr = torsoPoint(angle, Math.min(1, r + 0.006)).sub(torsoPoint(angle, Math.max(0, r - 0.006)));
  return ta.cross(tr).normalize();
}
const torsoR = (y) => ((y - torsoProfile[0][0]) / (YOKE_Y - torsoProfile[0][0])) * YOKE_SPLIT;
/** Top edge of the bodice: a sweetheart neckline over the bust, straight across the back. */
function bodiceTop(angle) {
  const s = Math.sin(angle);
  if (Math.cos(angle) > 0) {
    const ax = Math.abs(s);
    return 1.302 + 0.013 * Math.sin(Math.PI * clamp(ax / 0.52, 0, 1)) - 0.014 * gaussian(s, 0.065) + 0.028 * smoothstep(ax, 0.55, 0.98);
  }
  return 1.33;
}
/** Waist seam: a basque point at the front, at the hips elsewhere. */
const waistLine = (angle) => 0.935 - 0.045 * gaussian(Math.sin(angle), 0.32) * smoothstep(Math.cos(angle), 0.3, 0.9);
function torsoSurface(angle, y, lift = 0) {
  const yy = Math.min(y, YOKE_Y);
  const p = sectionPoint(angle, yy);
  const n = sectionPoint(angle + 0.01, yy).sub(sectionPoint(angle - 0.01, yy)).cross(new Vector3(0, 1, 0)).normalize();
  return p.addScaledVector(n, lift);
}
function torsoWeights(p) {
  const y = p.y;
  let w;
  if (y < 1.0) w = { Hips: 1 };
  else if (y < 1.12) w = mixWeights({ Hips: 1 }, { Spine: 1 }, smoothstep(y, 1.0, 1.12));
  else if (y < 1.27) w = mixWeights({ Spine: 1 }, { Chest: 1 }, smoothstep(y, 1.12, 1.27));
  else w = { Chest: 1 };
  const shoulder = smoothstep(Math.abs(p.x), 0.11, 0.18) * smoothstep(y, 1.33, 1.43) * 0.6;
  if (shoulder > 0) w = mixWeights(w, { [p.x > 0 ? 'LeftShoulder' : 'RightShoulder']: 1 }, shoulder);
  const neck = smoothstep(y, 1.49, 1.52) * 0.3;
  if (neck > 0) w = mixWeights(w, { Neck: 1 }, neck);
  return w;
}
const SHEER_TOP = 0.955;
function makeTorso() {
  // Crystal bodice from the hips up to the sweetheart edge. The vertex colour tints the sequins: lighter frost
  // over the bust, deeper ice towards the waist and at the sides.
  surface(bodiceMaterial, 56, 112, (t, c) => {
    const angle = (c - 0.5) * TAU;
    const p = torsoPoint(angle, t * torsoR(bodiceTop(angle)));
    const front = Math.max(0, Math.cos(angle));
    const tone = mixRgb([214, 226, 236], [255, 255, 255], 0.5 * front + 0.5 * smoothstep(p.y, 1.05, 1.28));
    return { p: p.toArray(), c: srgb(...tone), uv: fabricUv(angle, p.y, 15, SEQUIN_TILE), w: torsoWeights(p) };
  });
  // Bare skin under the sheer yoke, up to the neck.
  surface(skinMaterial, 24, 96, (t, c) => {
    const angle = (c - 0.5) * TAU;
    const r0 = torsoR(bodiceTop(angle));
    const p = torsoPoint(angle, lerp(r0, 1, t));
    return { p: p.toArray(), c: bodyTone, w: torsoWeights(p) };
  });
  // The sheer yoke: from just inside the bodice edge up to a high round neckline.
  surface(sheerMaterial, 24, 96, (t, c) => {
    const angle = (c - 0.5) * TAU;
    const r0 = torsoR(bodiceTop(angle)) - 0.01;
    const r = lerp(r0, SHEER_TOP, t);
    const p = torsoPoint(angle, r).addScaledVector(torsoNormal(angle, r), 0.0022);
    return { p: p.toArray(), c: srgb(232, 244, 252), uv: fabricUv(angle, p.y, 10, SHEER_TILE), w: torsoWeights(p) };
  });
  // Crystal piping: along the sweetheart edge and the neckline.
  tube(
    crystalMaterial,
    Array.from({ length: 97 }, (_, i) => {
      const angle = (i / 96 - 0.5) * TAU;
      const p = torsoSurface(angle, bodiceTop(angle) - 0.001, 0.0015);
      return { p: p.toArray(), rx: 0.0032, rz: 0.0032, w: torsoWeights(p) };
    }),
    { columns: 8, segments: 2, forward: [0, 1, 0], color: (u, v) => srgb(...mixRgb([210, 236, 250], [255, 255, 255], hash(Math.floor(u * 400), 3))) },
  );
  tube(
    crystalMaterial,
    Array.from({ length: 65 }, (_, i) => {
      const angle = (i / 64 - 0.5) * TAU;
      const p = torsoPoint(angle, SHEER_TOP).addScaledVector(torsoNormal(angle, SHEER_TOP), 0.0024);
      return { p: p.toArray(), rx: 0.0018, rz: 0.0018, w: torsoWeights(p) };
    }),
    { columns: 6, segments: 2, forward: [0, 1, 0], color: srgb(226, 244, 252) },
  );
  // The basque waist seam, set with crystals.
  tube(
    crystalMaterial,
    Array.from({ length: 97 }, (_, i) => {
      const angle = (i / 96 - 0.5) * TAU;
      const p = skirtPoint(angle, waistLine(angle)).multiply(new Vector3(1.006, 1, 1.006));
      return { p: p.toArray(), rx: 0.0042, rz: 0.0042, w: skirtWeights(angle, p) };
    }),
    { columns: 8, segments: 2, forward: [0, 1, 0], color: (u) => srgb(...mixRgb([196, 230, 248], [255, 255, 255], hash(Math.floor(u * 300), 5))) },
  );
  // Rhinestone motif at the centre of the bodice: a small snowflake brooch at the sweetheart dip.
  const centre = torsoSurface(0, bodiceTop(0) - 0.016, 0.004);
  blob(crystalMaterial, centre.toArray(), [0.0065, 0.0065, 0.0035], { color: srgb(250, 254, 255), w: torsoWeights(centre), rows: 8, columns: 12 });
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * TAU;
    const p = centre.clone().add(new Vector3(Math.cos(a) * 0.011, Math.sin(a) * 0.011, -0.0006));
    blob(crystalMaterial, p.toArray(), [0.0028, 0.0028, 0.0018], { color: srgb(214, 240, 252), w: torsoWeights(p), rows: 6, columns: 8 });
  }
}

// ---------------------------------------------------------------- Neck, arms (sheer sleeves), hands
function makeNeck() {
  tube(
    skinMaterial,
    [
      { p: [0, 1.42, -0.02], rx: 0.066, rz: 0.06, w: { Chest: 1 } },
      { p: [0, 1.49, -0.02], rx: 0.049, rz: 0.048, w: { Chest: 0.5, Neck: 0.5 } },
      { p: [0, 1.535, -0.016], rx: 0.044, rz: 0.047, w: { Neck: 1 } },
      { p: [0, 1.575, -0.01], rx: 0.043, rz: 0.047, w: { Neck: 0.5, Head: 0.5 } },
      { p: [0, 1.615, -0.004], rx: 0.041, rz: 0.044, w: { Head: 1 } },
    ],
    { columns: 24, segments: 5, color: neckTone },
  );
}
const ARM_NODES = [
  [0.13, 1.44, -0.03, 0.04, 0.045, { Shoulder: 1 }],
  [0.172, 1.432, -0.028, 0.046, 0.051, { Shoulder: 0.45, UpperArm: 0.55 }],
  [0.196, 1.37, -0.03, 0.042, 0.046, { Shoulder: 0.1, UpperArm: 0.9 }],
  [0.208, 1.29, -0.035, 0.037, 0.041, { UpperArm: 1 }],
  [0.224, 1.2, -0.042, 0.032, 0.034, { UpperArm: 1 }],
  [0.236, 1.15, -0.046, 0.031, 0.032, { UpperArm: 0.5, LowerArm: 0.5 }],
  [0.242, 1.1, -0.043, 0.034, 0.036, { LowerArm: 1 }],
  [0.25, 1.0, -0.033, 0.029, 0.032, { LowerArm: 1 }],
  [0.258, 0.92, -0.025, 0.023, 0.027, { LowerArm: 1 }],
  [0.262, 0.886, -0.02, 0.022, 0.026, { LowerArm: 0.5, Hand: 0.5 }],
  [0.264, 0.858, -0.016, 0.019, 0.031, { Hand: 1 }],
];
function makeArm(side, s) {
  const named = (w) => Object.fromEntries(Object.entries(w).map(([k, v]) => [`${side}${k}`, v]));
  tube(
    skinMaterial,
    ARM_NODES.map(([x, y, z, rx, rz, w]) => ({ p: [s * x, y, z], rx, rz, w: named(w) })),
    { columns: 24, segments: 6, color: bodyTone },
  );
  // Sheer sleeve, a little looser than the arm, from the shoulder to the wrist; it flares slightly at the cuff.
  const sleeve = ARM_NODES.slice(0, 10).map(([x, y, z, rx, rz, w], i) => {
    const ease = i >= 8 ? 0.006 : 0.0045;
    return { p: [s * x, y, z], rx: rx + ease, rz: rz + ease, w: named(w) };
  });
  const sleeveRepeats = 4;
  tube(sheerMaterial, sleeve, {
    columns: 24,
    segments: 6,
    color: srgb(236, 246, 252),
    uv: (u, v) => [v * sleeveRepeats, u * (0.6 / SHEER_TILE)],
  });
  // Pointed cuff lying over the back of the hand.
  const hand = { [`${side}Hand`]: 1 };
  surface(
    sheerMaterial,
    6,
    10,
    (t, c) => {
      const halfWidth = 0.029 * (1 - t) + 0.001;
      const zz = -0.016 + (c * 2 - 1) * halfWidth;
      const y = lerp(0.888, 0.83, t);
      const p = [s * (0.266 + 0.0175 - 0.002 * t - 0.012 * (c * 2 - 1) ** 2 * (1 - t)), y, zz];
      return { p, c: srgb(236, 246, 252), uv: [c * 0.6, t * 0.6], w: t < 0.15 ? mixWeights(named({ LowerArm: 1 }), hand, 0.5 + t * 3) : hand };
    },
    { wrap: false },
  );
  blob(crystalMaterial, [s * (0.266 + 0.02 - 0.004 * 0.95), 0.834, -0.016], [0.0022, 0.0035, 0.0035], { color: srgb(250, 254, 255), w: hand, rows: 6, columns: 8 });
  makeHand(side, s);
}
function makeHand(side, s) {
  const hand = { [`${side}Hand`]: 1 };
  const tone = bodyTone;
  blob(skinMaterial, [s * 0.266, 0.838, HAND_Z + 0.002], [0.015, 0.046, 0.037], { color: tone, w: hand });
  const fingers = CARTOON ? FINGERS.filter(([finger]) => finger !== 'Ring').map(([f, z, l]) => [f, z * 1.25, l * 1.05]) : FINGERS;
  for (const [name, z, length] of fingers) {
    const f1 = `${side}${name}1`,
      f2 = `${side}${name}2`;
    const zf = HAND_Z + z * 0.92;
    blob(skinMaterial, [s * 0.2705, KNUCKLE_Y + 0.009, zf], [0.0048, 0.0092, 0.0075], {
      color: tone,
      w: { [`${side}Hand`]: 0.6, [f1]: 0.4 },
    });
    const curl = (t) => s * (0.268 - 0.007 * t * t);
    const nodes = [
      [0.012, 0.0084, { [`${side}Hand`]: 1 }],
      [0, 0.0084, { [`${side}Hand`]: 0.35, [f1]: 0.65 }],
      [0.25, 0.0079, { [f1]: 1 }],
      [0.5, 0.0073, { [f1]: 0.5, [f2]: 0.5 }],
      [0.75, 0.0067, { [f2]: 1 }],
      [0.96, 0.0058, { [f2]: 1 }],
      [1.0, 0.0001, { [f2]: 1 }],
    ].map(([t, r, w], i) => ({
      p: [curl(Math.max(0, t)), KNUCKLE_Y - (i === 0 ? -t : t * length), zf],
      rx: r,
      rz: r * 1.03,
      w,
    }));
    tube(skinMaterial, nodes, { columns: 10, segments: 4, forward: [s, 0, 0], color: tone });
    blob(nailMaterial, [curl(0.92) + s * 0.0053, KNUCKLE_Y - length * 0.92, zf], [0.0018, 0.0105, 0.0055], {
      color: nailTone,
      w: { [f2]: 1 },
      rows: 6,
      columns: 10,
    });
  }
  const t1 = `${side}Thumb1`,
    t2 = `${side}Thumb2`;
  tube(
    skinMaterial,
    [
      { p: [s * 0.259, 0.872, -0.004], rx: 0.013, rz: 0.012, w: { [`${side}Hand`]: 1 } },
      { p: [s * 0.257, 0.862, 0.004], rx: 0.0115, rz: 0.011, w: { [`${side}Hand`]: 0.4, [t1]: 0.6 } },
      { p: [s * 0.253, 0.842, 0.019], rx: 0.01, rz: 0.0098, w: { [t1]: 1 } },
      { p: [s * 0.25, 0.822, 0.03], rx: 0.0091, rz: 0.0088, w: { [t1]: 0.5, [t2]: 0.5 } },
      { p: [s * 0.248, 0.802, 0.037], rx: 0.0082, rz: 0.0079, w: { [t2]: 1 } },
      { p: [s * 0.247, 0.79, 0.04], rx: 0.0067, rz: 0.0065, w: { [t2]: 1 } },
      { p: [s * 0.247, 0.786, 0.041], rx: 0.0001, rz: 0.0001, w: { [t2]: 1 } },
    ],
    { columns: 10, segments: 4, forward: [s, 0, 0], color: tone },
  );
  blob(nailMaterial, [s * 0.2475, 0.793, 0.0438], [0.0048, 0.0086, 0.0018], {
    rotation: [0.35, 0, 0],
    color: nailTone,
    w: { [t2]: 1 },
    rows: 6,
    columns: 10,
  });
}

// ---------------------------------------------------------------- Skirt (floor length, slit), legs, shoes
const HEM_Y = 0.035,
  SLIT_ANGLE = 0.62,
  SLIT_TOP = 0.52;
/** Skirt cross-section below the hips: half-width, front, back. A slim A-line to the floor. */
function skirtSection(y) {
  const t = clamp((0.895 - y) / (0.895 - HEM_Y), 0, 1) ** 1.12;
  const hip = gaussian(y - 0.8, 0.07) * smoothstep(0.895 - y, 0, 0.04);
  return [lerp(0.176, 0.272, t) + 0.01 * hip, lerp(0.11, 0.205, t) + 0.006 * hip, lerp(0.113, 0.262, t) + 0.014 * hip];
}
function skirtPoint(angle, y) {
  if (y >= 0.895) return sectionPoint(angle, y).multiply(new Vector3(1.014, 1, 1.014)).add(new Vector3(0, 0, -0.0002));
  const [w, f, k] = skirtSection(y);
  const depth = smoothstep(0.86 - y, 0, 0.55);
  const folds = 1 + depth * (0.032 * Math.sin(angle * 9 + 0.7) + 0.012 * Math.sin(angle * 17 + 2.1));
  const c = superCos(angle, 2.3);
  return new Vector3(superSin(angle, 2.3) * w * folds, y, (c >= 0 ? c * f : c * k) * folds - 0.012);
}
/** Half-width (radians) of the slit opening at height y. */
const slitGap = (y) => 0.17 * smoothstep(SLIT_TOP - y, 0, 0.4) ** 0.8;
function skirtWeights(angle, p) {
  const body = p.y >= 0.895 ? torsoWeights(p) : { Hips: 1 };
  // Seated, the front of the skirt lies on her lap (it follows the thighs from just below the waist) while the
  // back stays with the hips; lower down every part follows the nearer leg so nothing pokes through.
  const front = smoothstep(Math.cos(angle), -0.3, 0.5);
  const legness = lerp(smoothstep(0.9 - p.y, 0, 0.22), smoothstep(0.95 - p.y, 0, 0.09), front);
  if (legness <= 0) return body;
  const left = smoothstep(Math.sin(angle), -0.45, 0.45);
  const lower = smoothstep(0.6 - p.y, 0, 0.16) * lerp(0.92, 0.72, front);
  const leg = (side) => mixWeights({ [`${side}UpperLeg`]: 1 }, { [`${side}LowerLeg`]: 1 }, lower);
  return mixWeights(body, mixWeights(leg('Right'), leg('Left'), left), legness);
}
const SKIRT_ROWS = 72,
  SKIRT_COLUMNS = 132;
function skirtColor(angle, y, r) {
  const shade = 0.5 + 0.5 * Math.sin(angle * 9 + 0.7 - Math.PI / 2);
  const depth = smoothstep(0.86 - y, 0, 0.55);
  let c = mixRgb(GOWN.ice, GOWN.pale, smoothstep(r, 0.05, 1) ** 1.2);
  c = mixRgb(c, GOWN.deep, 0.32 * depth * (1 - shade));
  c = mixRgb(c, GOWN.frost, 0.25 * smoothstep(r, 0.82, 1));
  return srgb(...c);
}
const pelvisProfile = [
  [1.0, 0.155, 0.096, 0.1],
  [0.94, 0.16, 0.098, 0.106],
  [0.89, 0.158, 0.096, 0.108],
  [0.865, 0.135, 0.085, 0.098],
  [0.85, 0.08, 0.06, 0.068],
  [0.842, 0.03, 0.025, 0.03],
  [0.839, 0.002, 0.002, 0.002],
];
function legNodes(side, s) {
  const up = `${side}UpperLeg`,
    low = `${side}LowerLeg`,
    foot = `${side}Foot`;
  return [
    { p: [s * 0.08, 0.98, -0.006], rx: 0.058, rz: 0.062, w: { Hips: 0.7, [up]: 0.3 } },
    { p: [s * 0.088, 0.87, 0.0], rx: 0.066, rz: 0.068, w: { Hips: 0.15, [up]: 0.85 } },
    { p: [s * 0.094, 0.72, 0.008], rx: 0.06, rz: 0.062, w: { [up]: 1 } },
    { p: [s * 0.097, 0.575, 0.014], rx: 0.049, rz: 0.052, w: { [up]: 1 } },
    { p: [s * 0.097, 0.515, 0.016], rx: 0.045, rz: 0.048, w: { [up]: 0.5, [low]: 0.5 } },
    { p: [s * 0.098, 0.46, 0.01], rx: 0.044, rz: 0.048, w: { [low]: 1 } },
    { p: [s * 0.099, 0.36, -0.004], rx: 0.047, rz: 0.053, w: { [low]: 1 } },
    { p: [s * 0.1, 0.22, -0.01], rx: 0.034, rz: 0.039, w: { [low]: 1 } },
    { p: [s * 0.1, 0.12, -0.014], rx: 0.025, rz: 0.03, w: { [low]: 1 } },
    { p: [s * 0.1, 0.075, -0.014], rx: 0.028, rz: 0.037, w: { [low]: 0.6, [foot]: 0.4 } },
  ];
}
function makeSkirtAndLegs() {
  // Lining over the hips (only seen from below, e.g. on the scooter).
  surface(skirtMaterial, 24, 64, (r, c) => {
    const f = r * (pelvisProfile.length - 1);
    const i = Math.min(pelvisProfile.length - 2, Math.floor(f)),
      t = smoothstep(f - i, 0, 1);
    const [y0, w0, f0, k0] = pelvisProfile[i],
      [y1, w1, f1, k1] = pelvisProfile[i + 1];
    const angle = (c - 0.5) * TAU;
    const cs = superCos(angle, 2.3);
    const p = new Vector3(superSin(angle, 2.3) * lerp(w0, w1, t), lerp(y0, y1, t), (cs >= 0 ? cs * lerp(f0, f1, t) : cs * lerp(k0, k1, t)) - 0.004);
    return { p: p.toArray(), c: srgb(...GOWN.ice), uv: [0.5, 0.5], w: { Hips: 1 } };
  });
  // The skirt, open at the slit on her left. Columns run from one slit edge around the back to the other.
  const skirtAngle = (y, c) => {
    const gap = slitGap(y);
    return SLIT_ANGLE + gap + c * (TAU - 2 * gap);
  };
  surface(
    skirtMaterial,
    SKIRT_ROWS,
    SKIRT_COLUMNS,
    (r, c) => {
      const angle0 = (c - 0.5) * TAU;
      const top = waistLine(angle0);
      const y = lerp(top, HEM_Y, r);
      const angle = skirtAngle(y, c);
      const p = skirtPoint(angle, y);
      return { p: p.toArray(), c: skirtColor(angle, y, r), uv: fabricUv(angle - SLIT_ANGLE - Math.PI, y, 9, GLITTER_TILE), w: skirtWeights(angle, p) };
    },
    { wrap: false },
  );
  // Crystal-edged hem and slit.
  const edge = (points) =>
    tube(
      crystalMaterial,
      points.map(([angle, y]) => {
        const p = skirtPoint(angle, y);
        return { p: p.toArray(), rx: 0.0034, rz: 0.0034, w: skirtWeights(angle, p) };
      }),
      { columns: 6, segments: 2, forward: [0, 1, 0], color: (u) => srgb(...mixRgb([196, 230, 248], [255, 255, 255], hash(Math.floor(u * 500), 9))) },
    );
  edge(Array.from({ length: 133 }, (_, i) => [skirtAngle(HEM_Y + 0.002, i / 132), HEM_Y + 0.002]));
  for (const c of [0, 1]) {
    edge(
      Array.from({ length: 25 }, (_, i) => {
        const y = lerp(SLIT_TOP + 0.01, HEM_Y + 0.002, i / 24);
        return [skirtAngle(y, c), y];
      }),
    );
  }
  for (const [side, s] of [
    ['Left', 1],
    ['Right', -1],
  ]) {
    tube(skinMaterial, legNodes(side, s), {
      columns: 28,
      segments: 6,
      color: (u, v, p) => bodyTone.clone().multiplyScalar(0.97 + valueNoise(p.y * 200, v * 20) * 0.03),
    });
    makeShoe(side, s);
  }
}
function makeShoe(side, s) {
  const foot = `${side}Foot`,
    toes = `${side}Toes`;
  const x = s * 0.1;
  const w = (z) =>
    z < 0.08 ? { [foot]: 1 } : z < 0.14 ? mixWeights({ [foot]: 1 }, { [toes]: 1 }, smoothstep(z, 0.08, 0.14)) : { [toes]: 1 };
  // Pale ice slippers with a pointed toe and a small heel.
  const shoeNodes = [
    [-0.088, 0.05, 0.004, 0.006],
    [-0.08, 0.052, 0.026, 0.033],
    [-0.06, 0.054, 0.036, 0.042],
    [-0.02, 0.052, 0.041, 0.042],
    [0.04, 0.044, 0.044, 0.035],
    [0.1, 0.036, 0.043, 0.027],
    [0.155, 0.03, 0.036, 0.021],
    [0.19, 0.027, 0.024, 0.017],
    [0.21, 0.025, 0.01, 0.011],
    [0.214, 0.025, 0.001, 0.001],
  ];
  tube(
    shoeMaterial,
    shoeNodes.map(([z, y, rx, ry]) => ({ p: [x, y, z], rx, rz: ry, w: w(z) })),
    {
      columns: 26,
      segments: 5,
      forward: [0, 1, 0],
      shape: 2.3,
      color: (u, v, p) => {
        const top = Math.max(0, Math.cos(v * TAU));
        return srgb(196, 224, 240).multiplyScalar(0.9 + 0.2 * top ** 4 + valueNoise(p.x * 500, p.z * 500) * 0.04);
      },
    },
  );
  tube(
    crystalMaterial,
    [
      [-0.088, 0.004],
      [-0.08, 0.032],
      [-0.03, 0.042],
      [0.05, 0.046],
      [0.13, 0.042],
      [0.185, 0.03],
      [0.212, 0.012],
      [0.216, 0.003],
    ].map(([z, rx]) => ({ p: [x, 0.007, z], rx: rx - 0.001, rz: 0.0055, w: w(z) })),
    { columns: 26, segments: 5, forward: [0, 1, 0], shape: 5, color: srgb(220, 238, 248) },
  );
  // Small heel and a crystal on the vamp.
  blob(crystalMaterial, [x, 0.055, 0.085], [0.006, 0.004, 0.006], { color: srgb(255, 255, 255), w: w(0.085), rows: 6, columns: 10 });
}

// ---------------------------------------------------------------- Cape
// A long sheer cape fastened across the shoulder blades, falling to the floor and flaring behind her. The top
// follows the Chest; the rest is weighted to `HeadEnd`, a leaf bone nothing else uses, whose world transform
// every clip keys explicitly: it follows the hips while she stands or walks and sweeps the cape back over the
// pillion seat, fluttering, while she rides (see capeDeform below).
const CAPE_ROWS = 64,
  CAPE_COLUMNS = 56,
  CAPE_TOP_Y = 1.372,
  CAPE_BOTTOM_Y = 0.03;
function capeTop(sv) {
  const angle = Math.PI - sv * 0.64;
  return torsoSurface(angle, CAPE_TOP_Y - 0.014 * sv * sv, 0.012);
}
function capePoint(u, sv) {
  const top = capeTop(sv);
  const fall = 1 - (1 - u) ** 1.6;
  const spread = u ** 0.8;
  const halfWidth = lerp(0.105, 0.52, spread);
  const x = lerp(top.x, sv * halfWidth, smoothstep(u, 0, 0.35) * 0.6 + 0.4 * spread);
  const yBottom = CAPE_BOTTOM_Y + 0.07 * sv * sv;
  const y = lerp(CAPE_TOP_Y - 0.014 * sv * sv, yBottom, u);
  const back = -0.25 * fall - 0.035 * u * u;
  const wrapForward = (0.16 * spread + 0.02) * sv * sv;
  const folds = (0.026 * Math.sin(sv * Math.PI * 3.5 + 0.4) + 0.01 * Math.sin(sv * Math.PI * 7.3 + 1.3)) * smoothstep(u, 0.05, 0.7);
  return new Vector3(x + 0.008 * Math.cos(sv * Math.PI * 3.5 + 0.4) * u, y, top.z + back + wrapForward + folds);
}
const capeWeights = (u) => mixWeights({ Chest: 1 }, { HeadEnd: 1 }, smoothstep(u, 0.03, 0.5));
function makeCape() {
  surface(
    capeMaterial,
    CAPE_ROWS,
    CAPE_COLUMNS,
    (u, c) => {
      const sv = c * 2 - 1;
      const p = capePoint(u, sv);
      const tone = mixRgb([214, 236, 250], [250, 253, 255], u);
      return { p: p.toArray(), c: srgb(...tone), uv: [(sv * lerp(0.11, 0.62, u ** 0.8)) / CAPE_TILE, (u * 1.4) / CAPE_TILE], w: capeWeights(u) };
    },
    { wrap: false },
  );
  // Fine crystal piping round the edge so the sheer outline reads.
  const edgeColor = (u) => srgb(...mixRgb([210, 236, 250], [255, 255, 255], hash(Math.floor(u * 300), 13)));
  for (const sv of [-1, 1]) {
    tube(
      crystalMaterial,
      Array.from({ length: 33 }, (_, i) => {
        const u = i / 32;
        return { p: capePoint(u, sv).toArray(), rx: 0.0022, rz: 0.0022, w: capeWeights(u) };
      }),
      { columns: 6, segments: 3, forward: [0, 0, 1], color: edgeColor },
    );
  }
  tube(
    crystalMaterial,
    Array.from({ length: 57 }, (_, i) => {
      const sv = (i / 56) * 2 - 1;
      return { p: capePoint(1, sv).toArray(), rx: 0.0024, rz: 0.0024, w: capeWeights(1) };
    }),
    { columns: 6, segments: 2, forward: [0, 1, 0], color: edgeColor },
  );
  // Gathered top edge and two snowflake clasps on the shoulder blades.
  tube(
    crystalMaterial,
    Array.from({ length: 25 }, (_, i) => {
      const sv = (i / 24) * 2 - 1;
      return { p: capePoint(0, sv).toArray(), rx: 0.0045, rz: 0.0045, w: { Chest: 1 } };
    }),
    { columns: 8, segments: 2, forward: [0, 1, 0], color: srgb(222, 242, 252) },
  );
  for (const sv of [-1, 1]) {
    const p = capePoint(0, sv * 0.96).add(new Vector3(0, -0.004, -0.006));
    blob(crystalMaterial, p.toArray(), [0.011, 0.011, 0.005], { color: srgb(240, 250, 255), w: { Chest: 1 }, rows: 8, columns: 12 });
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * TAU + 0.26;
      const q = p.clone().add(new Vector3(Math.cos(a) * 0.014, Math.sin(a) * 0.014, -0.002));
      blob(crystalMaterial, q.toArray(), [0.0035, 0.0035, 0.0025], { color: srgb(206, 236, 252), w: { Chest: 1 }, rows: 6, columns: 8 });
    }
  }
}

// ---------------------------------------------------------------- Head geometry, ears and hair
const headToWorld = (local) => local.clone().add(HEAD_ORIGIN);
const headUv = (angle, y) => [angle / TAU + 0.5, ((HEAD_TOP - y) / (HEAD_TOP - HEAD_BOTTOM)) * (HEAD_ROWS / ATLAS_H)];
function makeHead() {
  const headWeights = { Head: 1 };
  if (CARTOON) {
    // Big round eyes: white, an ice-blue iris, a black pupil, a highlight, and three lashes.
    for (const s of [-1, 1]) {
      const y = 0.03;
      const [width, , frontZ] = headSection(y);
      const x = s * 0.029;
      const z = frontZ * Math.max(0, 1 - (x / width) ** 2) ** 0.31 + 0.004;
      const eye = HEAD_ORIGIN.clone().add(new Vector3(x, y, z));
      const r = CARTOON_EYE;
      blob(eyeMaterial, eye.toArray(), [r, r * 1.16, r * 0.82], { color: srgb(255, 255, 255), w: headWeights });
      blob(eyeMaterial, eye.clone().add(new Vector3(-s * 0.003, -0.001, r * 0.74)).toArray(), [0.0105, 0.0118, 0.003], {
        color: srgb(84, 160, 226),
        w: headWeights,
        rows: 8,
        columns: 14,
      });
      blob(eyeMaterial, eye.clone().add(new Vector3(-s * 0.003, -0.001, r * 0.79)).toArray(), [0.0055, 0.0065, 0.003], {
        color: srgb(15, 15, 18),
        w: headWeights,
        rows: 8,
        columns: 12,
      });
      blob(eyeMaterial, eye.clone().add(new Vector3(-s * 0.003 - 0.004, 0.004, r * 0.83)).toArray(), [0.0022, 0.0022, 0.0012], {
        color: srgb(255, 255, 255),
        w: headWeights,
        rows: 6,
        columns: 8,
      });
      for (let k = 0; k < 3; k++) {
        const a = 0.5 + k * 0.32;
        const root = eye.clone().add(new Vector3(s * Math.cos(a) * r * 0.9, Math.sin(a) * r * 1.1, r * 0.35));
        const tip = root.clone().add(new Vector3(s * Math.cos(a) * 0.012, Math.sin(a) * 0.012, 0.002));
        blob(eyeMaterial, root.clone().lerp(tip, 0.5).toArray(), [0.0022, 0.0062, 0.0022], {
          rotation: [0, 0, -s * (Math.PI / 2 - a)],
          color: srgb(20, 18, 20),
          w: headWeights,
          rows: 5,
          columns: 8,
        });
      }
    }
  }
  surface(faceMaterial, 84, 144, (r, c) => {
    const y = lerp(HEAD_BOTTOM, HEAD_TOP, r);
    const angle = (c - 0.5) * TAU;
    return { p: headToWorld(headLocal(angle, y)).toArray(), c: white, uv: headUv(angle, y), w: headWeights };
  });
  // Hair shell over the scalp, with the same texture.
  surface(faceMaterial, 52, 200, (r, c) => {
    const angle = (c - 0.5) * TAU;
    const start = hairline(angle) + 0.001;
    const y = lerp(start, HEAD_TOP, r ** 0.85);
    const p = headLocal(angle, y).addScaledVector(headNormal(angle, y), shellRelief(angle, y));
    return { p: headToWorld(p).toArray(), c: white, uv: headUv(angle, y), w: headWeights };
  });
  // Ears: small, close to the head, the tops tucked under the swept-back hair.
  for (const s of [-1]) {
    const earY = 0.006;
    const [width] = headSection(earY);
    const base = HEAD_ORIGIN.clone().add(new Vector3(s * (width - 0.004), earY, -0.012));
    const q = new Quaternion().setFromEuler(new Euler(-0.12, -s * 0.38, s * 0.06));
    surface(faceMaterial, 20, 32, (t, c) => {
      const theta = c * TAU;
      const front = t < 0.5;
      const r = front ? t * 2 : (1 - t) * 2;
      const lobe = smoothstep(-Math.cos(theta), 0.3, 1);
      const rz = 0.017 * (1 - 0.25 * lobe),
        ry = 0.029;
      const helix = 0.3 + 0.7 * smoothstep(-Math.sin(theta), -0.5, 0.4);
      const rim = smoothstep(r, 0.62, 0.9) * (1 - smoothstep(r, 0.93, 1)) * helix;
      const bowl = gaussian(r, 0.45);
      const thickness = front ? 0.0045 + 0.006 * rim - 0.003 * bowl + 0.002 * (1 - r) : -0.0015;
      const local = new Vector3(s * thickness, -Math.cos(theta) * ry * r, Math.sin(theta) * rz * r * s);
      const color = earTone.clone().lerp(CARTOON ? earTone : srgb(214, 150, 140), front ? 0.5 * bowl * (1 - rim) : 0);
      return { p: local.applyQuaternion(q).add(base).toArray(), c: color, uv: HAIR_UV, w: headWeights };
    });
    // A small crystal stud in each lobe.
    if (!CARTOON) {
      const stud = new Vector3(s * 0.006, -0.026, 0.004).applyQuaternion(q).add(base);
      blob(faceMaterial, stud.toArray(), [0.0022, 0.0022, 0.0022], { color: srgb(240, 250, 255), w: headWeights, rows: 6, columns: 8 });
    }
  }
}
function hairWeights(p) {
  if (p.y > 1.56) return { Head: 1 };
  if (p.y > 1.47) return mixWeights({ Chest: 1 }, { Head: 0.65, Neck: 0.35 }, smoothstep(p.y, 1.47, 1.56));
  return { Chest: 1 };
}
/** A flat hair lock (ribbon) through points lying on a surface with the given normals. */
function lock(material, points, normals, seed, { width = 0.022, thick = 0.0045, taper = 0.55, startTaper = 1, tone = [0.25, 0.85], uv, columns = 10, segments = 3 } = {}) {
  const n = points.length;
  const nodes = points.map((p, i) => {
    const t = i / (n - 1);
    const rx =
      width *
      (0.8 + 0.25 * Math.sin(Math.PI * Math.min(1, t * 1.5))) *
      lerp(1, taper, smoothstep(t, 0.6, 1)) *
      lerp(startTaper, 1, smoothstep(t, 0, 0.22));
    const rz = thick * lerp(startTaper, 1, smoothstep(t, 0, 0.22));
    return { p: p.toArray(), n: normals[i].clone().normalize().toArray(), rx: i === n - 1 ? rx * 0.5 : rx, rz, w: hairWeights(p) };
  });
  const streak = 0.94 + 0.12 * hash(seed, 2);
  tube(material, nodes, {
    columns,
    segments,
    shape: 2.4,
    uv: uv ?? (() => HAIR_UV),
    color: (u, v) => {
      const across = Math.cos(v * TAU);
      const fine = valueNoise(v * 22 + seed * 5, u * 2.5) * 0.65 + valueNoise(v * 60 + seed, u * 6) * 0.35;
      const t = lerp(tone[0], tone[1], fine) * (CARTOON ? 0.5 : 1) + (CARTOON ? 0.38 : 0) + 0.08 * across;
      return srgb(...hairRgb(clamp(t, 0, 1), streak));
    },
  });
}
const headPoint = (angle, y, lift) => {
  const n = headNormal(angle, y);
  return [headToWorld(headLocal(angle, y).addScaledVector(n, lift)), n];
};
/** Swept lock along waypoints (angle, y, extra lift) over the hair shell. */
function sweptLock(waypoints, seed, options) {
  const curve = new CatmullRomCurve3(waypoints.map(([a, y, l]) => new Vector3(a, y * 8, l * 8)), false, 'catmullrom', 0.5);
  const STEPS = 18;
  const points = [],
    normals = [];
  for (let i = 0; i <= STEPS; i++) {
    const q = curve.getPoint(i / STEPS);
    const angle = q.x,
      y = q.y / 8,
      extra = q.z / 8;
    const [p, n] = headPoint(angle, y, shellThickness(angle, y) + extra);
    points.push(p);
    normals.push(n);
  }
  lock(faceMaterial, points, normals, seed, options);
}
function makeSweptHair() {
  // Loose strands: two wisps that escaped at her right temple, falling past the cheek, and a short one on the left.
  const wisps = [
    [-0.6, 0.079, -0.003, 0.0012, 0.13],
    [-0.72, 0.072, 0.002, 0.0006, 0.11],
    [0.78, 0.068, 0.0, 0.0006, 0.08],
  ];
  wisps.forEach(([a0, y0, sway, w, length], i) => {
    const s = Math.sign(a0);
    const points = [],
      normals = [];
    for (let k = 0; k <= 14; k++) {
      const t = k / 14;
      const angle = a0 + s * (0.42 * t + 0.08 * Math.sin(t * Math.PI));
      const y = y0 - t * length;
      const [p, n] = headPoint(angle, y, shellThickness(angle, Math.max(y, hairline(angle))) + 0.003 + 0.016 * t * t);
      p.x += sway * Math.sin(t * 5);
      points.push(p);
      normals.push(n);
    }
    lock(faceMaterial, points, normals, 90 + i, { width: 0.0024 + w, thick: 0.001, taper: 0.25, startTaper: 0.5, tone: [0.45, 1], columns: 6, segments: 3 });
  });
}

// --- The braid: three interleaved strands from the nape over her left shoulder to below the bust.
function braidPath() {
  const [root, rootN] = headPoint(ROOT.angle, ROOT.y, shellThickness(ROOT.angle, ROOT.y) + 0.016);
  const onTorsoR = (angle, r, lift) => {
    const n = torsoNormal(angle, r);
    return [torsoPoint(angle, r).addScaledVector(n, lift), n];
  };
  const pts = [
    [root, rootN],
    [new Vector3(0.074, 1.536, -0.038), new Vector3(0.75, 0.2, -0.62)],
    onTorsoR(1.02, 0.95, 0.03),
    onTorsoR(0.7, 0.86, 0.03),
    onTorsoR(0.52, torsoR(1.35), 0.028),
    onTorsoR(0.46, torsoR(1.26), 0.026),
    onTorsoR(0.44, torsoR(1.17), 0.022),
    onTorsoR(0.43, torsoR(1.1), 0.018),
  ];
  const curve = new CatmullRomCurve3(
    pts.map(([p]) => p),
    false,
    'centripetal',
  );
  const normals = pts.map(([, n]) => n.clone().normalize());
  const length = curve.getLength();
  /** Position, outward normal and lateral axis at arc-length fraction t. */
  const frame = (t) => {
    const p = curve.getPointAt(t);
    const tangent = curve.getTangentAt(t).normalize();
    const f = t * (normals.length - 1);
    const i = Math.min(normals.length - 2, Math.floor(f));
    const n = normals[i].clone().lerp(normals[i + 1], smoothstep(f - i, 0, 1));
    n.sub(tangent.clone().multiplyScalar(n.dot(tangent))).normalize();
    const side = tangent.clone().cross(n).normalize();
    return { p, tangent, n, side };
  };
  return { frame, length };
}
function makeBraid() {
  const { frame, length } = braidPath();
  // Where the swept hair is gathered: a soft knot that the braid grows out of.
  {
    const { p, n, tangent } = frame(0.012);
    const q = new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(tangent.clone().cross(n).normalize(), tangent, n));
    blob(braidMaterial, p.clone().addScaledVector(n, -0.004).toArray(), [0.024, 0.026, 0.016], {
      rotation: new Euler().setFromQuaternion(q).toArray().slice(0, 3),
      color: (pt) => srgb(...hairRgb(0.35 + 0.5 * valueNoise(pt.x * 900 + pt.y * 300, pt.z * 900))),
      w: { Head: 1 },
      rows: 12,
      columns: 18,
    });
  }
  const CYCLES = length / 0.068;
  const halfWidth = (t) => lerp(0.031, 0.017, t ** 0.85) * (1 + 0.15 * gaussian(t, 0.05));
  const STEPS = 110;
  for (let k = 0; k < 3; k++) {
    const nodes = [];
    for (let i = 0; i <= STEPS; i++) {
      const t = i / STEPS;
      const { p, n, side } = frame(t);
      const phase = t * CYCLES * TAU + (k * TAU) / 3;
      const W = halfWidth(t);
      // Gathered at the nape: the strands start bunched together and open into lobes.
      const open = smoothstep(t, 0, 0.07);
      const lat = 0.5 * W * Math.sin(phase) * open;
      const dep = 0.26 * W * Math.sin(2 * phase) * open;
      const q = p.clone().addScaledVector(side, lat).addScaledVector(n, dep);
      // Lobes swell where a strand crosses over the top and pinch where it tucks under.
      const swell = 1 + 0.12 * Math.cos(2 * phase) * open;
      nodes.push({ p: q.toArray(), n: n.toArray(), rx: 0.44 * W * swell * lerp(1.25, 1, open), rz: 0.3 * W * swell, w: hairWeights(q) });
    }
    tube(braidMaterial, nodes, {
      columns: 12,
      segments: 2,
      shape: 2.2,
      color: (u, v) => {
        const phase = u * CYCLES * TAU + (k * TAU) / 3;
        // Strands that dip under the others are shaded; fibre streaks run along each strand.
        const depthShade = 0.5 + 0.5 * Math.sin(2 * phase);
        const fibre = valueNoise(v * 26 + k * 9, u * 18) * 0.6 + valueNoise(v * 70 + k * 3, u * 40) * 0.4;
        const facing = 0.5 + 0.5 * Math.cos(v * TAU);
        const t = (CARTOON ? 0.45 : 0.18) + (CARTOON ? 0.35 : 0.55) * fibre * 0.6 + 0.25 * depthShade + 0.15 * facing;
        return srgb(...hairRgb(clamp(t, 0, 1)));
      },
    });
  }
  // Flyaway hairs looping out of the lobes (not in the cartoon look).
  if (false) {
    for (let i = 0; i < 5; i++) {
      const t0 = 0.16 + 0.15 * i;
      const points = [];
      for (let j = 0; j <= 8; j++) {
        const t = t0 + j * 0.012;
        const { p, n, side } = frame(Math.min(1, t));
        const out = Math.sin((j / 8) * Math.PI) * 0.006;
        const W = halfWidth(t);
        const s = hash(i, 41) > 0.5 ? 1 : -1;
        points.push(p.clone().addScaledVector(side, s * (0.75 * W + out)).addScaledVector(n, 0.2 * W + out * 0.5));
      }
      stroke(braidMaterial, points.map((p) => p.toArray()), 0.00045, srgb(...hairRgb(0.85)), (p) => hairWeights(new Vector3(...p)), 4);
    }
  }
  // Hair tie and the loose tuft at the end.
  const end = frame(1);
  tube(
    braidMaterial,
    Array.from({ length: 13 }, (_, i) => {
      const a = (i / 12) * TAU;
      const r = halfWidth(1) * 0.62;
      const p = end.p.clone().addScaledVector(end.side, Math.cos(a) * r).addScaledVector(end.n, Math.sin(a) * r * 0.65);
      return { p: p.toArray(), rx: 0.0028, rz: 0.0028, w: hairWeights(p) };
    }),
    { columns: 6, segments: 2, forward: end.tangent.toArray(), color: srgb(...HAIR.base.map((x) => x * 0.9)) },
  );
  for (let i = 0; i < 7; i++) {
    const spread = (i / 6 - 0.5) * 2;
    const points = [],
      normals = [];
    for (let j = 0; j <= 6; j++) {
      const t = j / 6;
      const p = end.p
        .clone()
        .addScaledVector(end.tangent, 0.004 + t * (0.055 + 0.012 * hash(i, 51)))
        .addScaledVector(end.side, spread * (0.006 + 0.014 * t))
        .addScaledVector(end.n, 0.004 * Math.sin(t * Math.PI) - 0.003 * t + 0.002 * spread * spread * t);
      points.push(p);
      normals.push(end.n);
    }
    lock(braidMaterial, points, normals, 70 + i, { width: 0.0075, thick: 0.0028, taper: 0.15, tone: [0.3, 0.95] });
  }
}

// ---------------------------------------------------------------- Assemble
makeHead();
makeSweptHair();
makeBraid();
makeNeck();
makeTorso();
makeArm('Left', 1);
makeArm('Right', -1);
makeSkirtAndLegs();
makeCape();

const materials = [];
const merged = [];
for (const [material, geometries] of geometryByMaterial) {
  const geometry = mergeGeometries(geometries);
  if (!geometry) throw new Error(`Could not merge ${material.name}`);
  materials.push(material);
  merged.push(geometry);
}
const bodyGeometry = mergeGeometries(merged, true);
// The figure was designed in driver-2's frame; scale it to her height (bones are scaled to match below).
bodyGeometry.scale(BODY_SCALE, BODY_SCALE, BODY_SCALE);
bodyGeometry.computeBoundingBox();
bodyGeometry.computeBoundingSphere();

// GLTFExporter encodes textures through a canvas. In Node we hand it the PNGs we already encoded.
globalThis.FileReader ??= class FileReader {
  async readAsArrayBuffer(blob) {
    this.result = await blob.arrayBuffer();
    this.onloadend?.();
  }
};
globalThis.OffscreenCanvas = class OffscreenCanvas {
  constructor(width, height) {
    this.width = width;
    this.height = height;
  }
  getContext() {
    return {
      translate() {},
      scale() {},
      drawImage: (image) => (this.png = image.png),
      putImageData() {
        throw new Error('Unexpected raw texture');
      },
    };
  }
  async convertToBlob({ type }) {
    if (type !== 'image/png') throw new Error(`Unexpected ${type}`);
    return new Blob([this.png], { type });
  }
};
function pngTexture(png, width, height, name, repeat) {
  const image = new (class PngImage {})();
  Object.setPrototypeOf(image, OffscreenCanvas.prototype);
  Object.assign(image, { width, height, png });
  const texture = new Texture(image);
  texture.colorSpace = SRGBColorSpace;
  texture.flipY = false;
  texture.name = name;
  if (repeat) texture.wrapS = texture.wrapT = RepeatWrapping;
  return texture;
}
faceMaterial.map = pngTexture(atlasPng, ATLAS_W, ATLAS_H, 'Elza face atlas');
bodiceMaterial.map = pngTexture(sequinTile, SEQUIN_PX, SEQUIN_PX, 'Crystal sequins', true);
skirtMaterial.map = pngTexture(glitterTile, GLITTER_PX, GLITTER_PX, 'Ice glitter', true);
sheerMaterial.map = pngTexture(sheerTile, SHEER_PX, SHEER_PX, 'Sheer organza', true);
capeMaterial.map = pngTexture(capeTile, CAPE_PX, CAPE_PX, 'Snowflake organza', true);

const bones = boneLayout.map(([name]) => {
  const bone = new Bone();
  bone.name = name;
  return bone;
});
boneLayout.forEach(([name, parent, position], i) => {
  const world = new Vector3(...position);
  if (parent) {
    world.sub(boneWorld.get(parent));
    bones[boneIndex.get(parent)].add(bones[i]);
  }
  bones[i].position.copy(world).multiplyScalar(BODY_SCALE);
});
const restPositions = bones.map((bone) => bone.position.clone());
const bone = (name) => bones[boneIndex.get(name)];
const model = new Group();
model.name = 'Driver';
const mesh = new SkinnedMesh(bodyGeometry, materials);
mesh.name = 'Driver body';
model.add(bones[0], mesh);
model.updateMatrixWorld(true);
mesh.bind(new Skeleton(bones));
const bindWorld = new Map(bones.map((b) => [b.name, b.matrixWorld.clone()]));
const bindInverse = new Map(bones.map((b) => [b.name, b.matrixWorld.clone().invert()]));

// ---------------------------------------------------------------- Posing helpers (used for the Ride clip)
function resetPose() {
  bones.forEach((b, i) => {
    b.position.copy(restPositions[i]);
    b.quaternion.identity();
  });
  model.updateMatrixWorld(true);
}
const worldPos = (object) => object.getWorldPosition(new Vector3());
const worldQuat = (object) => object.getWorldQuaternion(new Quaternion());
function setWorldQuat(b, q) {
  b.quaternion.copy(worldQuat(b.parent).invert().multiply(q));
  b.updateMatrixWorld(true);
}
function aimBone(b, from, to) {
  const origin = worldPos(b);
  const delta = new Quaternion().setFromUnitVectors(from.clone().sub(origin).normalize(), to.clone().sub(origin).normalize());
  setWorldQuat(b, delta.multiply(worldQuat(b)));
}
/** Analytic two-bone IK: bends upper/lower so `end` reaches `target`, with the middle joint toward `pole`. */
function twoBoneIK(upper, lower, end, target, pole) {
  model.updateMatrixWorld(true);
  const a = worldPos(upper),
    b = worldPos(lower),
    c = worldPos(end);
  const la = a.distanceTo(b),
    lb = b.distanceTo(c);
  const toTarget = target.clone().sub(a);
  const d = clamp(toTarget.length(), 0.01, (la + lb) * 0.999);
  const dir = toTarget.normalize();
  const cosA = clamp((la * la + d * d - lb * lb) / (2 * la * d), -1, 1);
  const poleDir = pole.clone().sub(a);
  poleDir.sub(dir.clone().multiplyScalar(poleDir.dot(dir))).normalize();
  const joint = a
    .clone()
    .addScaledVector(dir, cosA * la)
    .addScaledVector(poleDir, Math.sqrt(1 - cosA * cosA) * la);
  aimBone(upper, b, joint);
  aimBone(lower, worldPos(end), target);
  return worldPos(end).distanceTo(target);
}
function basisQuat(f, p) {
  const t = f.clone().cross(p);
  return new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(f, p, t));
}
const eulerQ = (x, y, z) => new Quaternion().setFromEuler(new Euler(x, y, z, 'YXZ'));
function fingerCurl(rotate, side, s, amount1, amount2, thumb = 0) {
  for (const [name] of FINGERS) {
    rotate[`${side}${name}1`] = [0, 0, -s * amount1];
    rotate[`${side}${name}2`] = [0, 0, -s * amount2];
  }
  rotate[`${side}Thumb1`] = [thumb * 0.5, 0, -s * thumb * 0.3];
  rotate[`${side}Thumb2`] = [0, 0, -s * thumb * 0.5];
}
// Scooter contact points, matching the riding pose of assets/driver.glb (scooter space, metres).
const RIDE = {
  hips: new Vector3(0, 0.775, -0.205),
  ankle: (s) => new Vector3(s * 0.19, 0.418, 0.088),
  wrist: (s) => new Vector3(s * 0.272, 1.105, 0.345),
};
let rideReach = 0;
function ridePose(phase) {
  resetPose();
  const breath = Math.sin(phase);
  bone('Hips').position.copy(RIDE.hips).add(new Vector3(0, 0.002 * Math.sin(phase * 2), 0));
  bone('Hips').quaternion.copy(eulerQ(-0.04, 0, 0));
  bone('Spine').quaternion.copy(eulerQ(0.15 + 0.006 * breath, 0, 0));
  bone('Chest').quaternion.copy(eulerQ(0.15 - 0.006 * breath, 0, 0));
  bone('Neck').quaternion.copy(eulerQ(-0.09, 0, 0));
  bone('Head').quaternion.copy(eulerQ(-0.12 + 0.01 * Math.sin(phase * 0.5), 0.04 * Math.sin(phase * 0.5), 0));
  model.updateMatrixWorld(true);
  const quats = {};
  for (const [side, s] of [
    ['Left', 1],
    ['Right', -1],
  ]) {
    rideReach = Math.max(
      rideReach,
      twoBoneIK(bone(`${side}UpperLeg`), bone(`${side}LowerLeg`), bone(`${side}Foot`), RIDE.ankle(s), new Vector3(s * 0.45, 0.9, 0.7)),
    );
    setWorldQuat(bone(`${side}Foot`), eulerQ(0, s * 0.1, 0));
    rideReach = Math.max(
      rideReach,
      twoBoneIK(bone(`${side}UpperArm`), bone(`${side}LowerArm`), bone(`${side}Hand`), RIDE.wrist(s), new Vector3(s * 0.7, 0.85, -0.25)),
    );
    // Palm down on the grip, fingers forward, then wrap the fingers around the bar.
    const f = new Vector3(s * 0.1, -0.22, 1).normalize();
    const p = new Vector3(-s * 0.25, -1, 0.15);
    p.sub(f.clone().multiplyScalar(p.dot(f))).normalize();
    const rest = basisQuat(new Vector3(0, -1, 0), new Vector3(-s, 0, 0));
    setWorldQuat(bone(`${side}Hand`), basisQuat(f, p).multiply(rest.invert()));
  }
  for (const b of bones) quats[b.name] = b.quaternion.clone();
  const move = { Hips: bone('Hips').position.clone().sub(restPositions[0]).toArray() };
  const rotate = {};
  fingerCurl(rotate, 'Left', 1, 1.05, 1.1, 0.9);
  fingerCurl(rotate, 'Right', -1, 1.05, 1.1, 0.9);
  for (const [name, e] of Object.entries(rotate)) quats[name] = eulerQ(...e);
  resetPose();
  // The cape streams back over the pillion seat and flutters.
  const cape = {
    base: 'Chest',
    alpha: 0.9 + 0.045 * Math.sin(phase * 2) + 0.02 * Math.sin(phase * 4 + 1),
    roll: 0.035 * Math.sin(phase * 2 + 0.6),
    yaw: 0.04 * Math.sin(phase + 0.3),
  };
  return { quats, move, cape };
}

// ---------------------------------------------------------------- Cape bone
// The pivot is the cape's top edge across the shoulder blades (bind space).
const CAPE_PIVOT = new Vector3(0, CAPE_TOP_Y - 0.03, -0.12).multiplyScalar(BODY_SCALE);
/** Local transform of HeadEnd that makes the cape (weighted to it) follow `base`, swung about the pivot. */
function capeBone({ base, alpha = 0, roll = 0, yaw = 0 }) {
  const D = bone(base).matrixWorld.clone().multiply(bindInverse.get(base));
  D.multiply(new Matrix4().makeTranslation(CAPE_PIVOT.x, CAPE_PIVOT.y, CAPE_PIVOT.z))
    .multiply(new Matrix4().makeRotationFromEuler(new Euler(alpha, yaw, roll, 'YXZ')))
    .multiply(new Matrix4().makeTranslation(-CAPE_PIVOT.x, -CAPE_PIVOT.y, -CAPE_PIVOT.z));
  const target = D.multiply(bindWorld.get('HeadEnd'));
  const local = bone('Head').matrixWorld.clone().invert().multiply(target);
  const position = new Vector3(),
    quaternion = new Quaternion(),
    scale = new Vector3();
  local.decompose(position, quaternion, scale);
  return { quaternion, offset: position.sub(restPositions[boneIndex.get('HeadEnd')]).toArray() };
}

// ---------------------------------------------------------------- Animations
function clip(name, duration, frames, pose) {
  const times = Array.from({ length: frames + 1 }, (_, i) => (i / frames) * duration);
  const rotations = new Map(),
    positions = new Map();
  for (const t of times) {
    const { rotate = {}, quats = {}, move = {}, cape } = pose((t / duration) * TAU);
    const all = { ...quats };
    for (const [b, euler] of Object.entries(rotate)) all[b] = eulerQ(...euler);
    // Pose the skeleton to key the cape's bone in world space.
    resetPose();
    for (const [b, q] of Object.entries(all)) bone(b).quaternion.copy(q);
    for (const [b, offset] of Object.entries(move)) bone(b).position.copy(restPositions[boneIndex.get(b)]).add(new Vector3(...offset));
    model.updateMatrixWorld(true);
    const { quaternion, offset } = capeBone(cape);
    all.HeadEnd = quaternion;
    const moves = { ...move, HeadEnd: offset };
    resetPose();
    for (const [b, q] of Object.entries(all)) {
      if (!rotations.has(b)) rotations.set(b, []);
      rotations.get(b).push(...q.toArray());
    }
    for (const [b, offset] of Object.entries(moves)) {
      const rest = restPositions[boneIndex.get(b)];
      if (!positions.has(b)) positions.set(b, []);
      positions.get(b).push(rest.x + offset[0], rest.y + offset[1], rest.z + offset[2]);
    }
  }
  const tracks = [
    ...[...rotations].map(([b, values]) => new QuaternionKeyframeTrack(`${b}.quaternion`, times, values)),
    ...[...positions].map(([b, values]) => new VectorKeyframeTrack(`${b}.position`, times, values)),
  ];
  return new AnimationClip(name, duration, tracks);
}
const walk = clip('Walk', 1.05, 32, (phase) => {
  const rotate = {},
    sinP = Math.sin(phase);
  for (const [side, s, offset] of [
    ['Left', 1, 0],
    ['Right', -1, Math.PI],
  ]) {
    const p = phase + offset;
    const hip = -0.4 * Math.sin(p);
    const knee = 0.06 + 0.78 * Math.max(0, Math.cos(p + 0.35)) ** 2 + 0.1 * Math.max(0, Math.sin(p - 0.4)) ** 4;
    const ankle = -(hip + knee) * 0.55 + 0.22 * Math.max(0, Math.sin(p + 2.4)) ** 3;
    rotate[`${side}UpperLeg`] = [hip, 0, 0];
    rotate[`${side}LowerLeg`] = [knee, 0, 0];
    rotate[`${side}Foot`] = [ankle, 0, 0];
    rotate[`${side}Toes`] = [-0.25 * Math.max(0, Math.sin(p + 2.0)) ** 2, 0, 0];
    rotate[`${side}UpperArm`] = [0.3 * Math.sin(p), 0, s * 0.07];
    rotate[`${side}LowerArm`] = [-0.2 - 0.2 * Math.max(0, -Math.sin(p)), 0, 0];
    rotate[`${side}Hand`] = [-0.05, 0, 0];
    rotate[`${side}Shoulder`] = [0, 0.04 * Math.sin(p) * s, 0];
    fingerCurl(rotate, side, s, 0.25, 0.3, 0.2);
  }
  rotate.Hips = [0.02, 0.1 * sinP, 0.03 * Math.cos(phase * 2)];
  rotate.Spine = [0.02, -0.055 * sinP, -0.015 * Math.cos(phase * 2)];
  rotate.Chest = [0.02, -0.055 * sinP, 0];
  rotate.Neck = [-0.02, 0.02 * sinP, 0];
  rotate.Head = [-0.02, 0.03 * sinP, 0];
  // The cape lifts behind her a little with each step and sways with the hips.
  const cape = { base: 'Hips', alpha: 0.07 + 0.025 * Math.sin(phase * 2 - 0.8), roll: -0.03 * Math.sin(phase - 0.5), yaw: -0.06 * sinP };
  return { rotate, move: { Hips: [0, 0.024 * Math.cos(phase * 2) - 0.012, 0] }, cape };
});
const idle = clip('Idle', 4, 32, (phase) => {
  const breath = Math.sin(phase * 2);
  const rotate = {
    Hips: [0, 0.015 * Math.sin(phase), 0.008 * Math.sin(phase)],
    Spine: [0.01 * breath, 0, -0.006 * Math.sin(phase)],
    Chest: [-0.012 * breath, 0, 0],
    Neck: [0.01 * breath, 0.05 * Math.sin(phase), 0],
    Head: [0.02 + 0.01 * Math.sin(phase * 3), 0.08 * Math.sin(phase), 0.015 * Math.sin(phase)],
  };
  for (const [side, s] of [
    ['Left', 1],
    ['Right', -1],
  ]) {
    rotate[`${side}Shoulder`] = [0, 0, s * 0.012 * breath];
    rotate[`${side}UpperArm`] = [0.02 * Math.sin(phase + s), 0, s * 0.06];
    rotate[`${side}LowerArm`] = [-0.14 - 0.02 * breath, 0, 0];
    rotate[`${side}Hand`] = [-0.06, 0, 0];
    fingerCurl(rotate, side, s, 0.25 + 0.03 * breath, 0.3, 0.2);
  }
  const cape = { base: 'Hips', alpha: 0.012 + 0.008 * Math.sin(phase), roll: 0.006 * Math.sin(phase + 1) };
  return { rotate, move: { Hips: [0, 0.003 * breath, 0] }, cape };
});
const ride = clip('Ride', 2, 16, ridePose);
console.log(`Ride pose: worst IK reach error ${(rideReach * 1000).toFixed(1)} mm`);

// ---------------------------------------------------------------- Export
const binary = await new GLTFExporter().parseAsync(model, { binary: true, animations: [idle, walk, ride] });
const glb = Buffer.from(binary);
await writeFile(new URL(CARTOON ? '../assets/elza-cartoon.glb' : '../assets/elza.glb', import.meta.url), glb);
const box = bodyGeometry.boundingBox;
console.log(
  `Elza GLB written (${Math.round(glb.length / 1024)} KiB, ${bodyGeometry.getAttribute('position').count} vertices, ` +
    `${bones.length} bones, height ${box.max.y.toFixed(3)} m, clips: Idle, Walk, Ride).`,
);
